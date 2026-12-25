"""How one result uses another, from what readers recorded and what a program found."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import connections  # noqa: E402
import sync_aether as corpus  # noqa: E402

HEAD = "id\tkind\tfrom\tto\tplace\thow\tseen_in\tfile\twords\tread_by\n"


def claim(paper, number, location, **more):
    return dict(id=f"c{number:03d}", paper=paper, location=location, statement=f"Statement {number}.", **more)


class Words(unittest.TestCase):
    def test_the_stated_result_names_a_claim(self):
        named = {"§4.1, Theorem 4.1, eq. (16), PDF p. 5": "Theorem 4.1", "p. 3, eqs. (19)-(20)": "Equation (19)", "Supplement S3.2, text": "Appendix S3.2",
                 "Lemma 3(a), Section 3.2": "Lemma 3", "Sec. 2.3, paragraph 4": "Section 2.3", "PDF p. 33": ""}
        self.assertEqual({k: connections.label(k) for k in named}, named)

    def test_a_passage_reads_as_a_sentence(self):
        read = connections.passage
        self.assertEqual(read(r"This follows from Theorem 2 of \citet{wang}.", r"\citet{wang}", "Wang [2009.02824]"), "This follows from Theorem 2 of Wang [2009.02824].")
        self.assertEqual(read(r"It is valid \citep[Lemma 3]{h} at any time.", r"\citep[Lemma 3]{h}", "Howard [1810.08240]"), "It is valid (Howard [1810.08240], Lemma 3) at any time.")
        self.assertEqual(read(r"By Theorem~\ref{t} and \eqref{e}, \begin{align} x &= 1", r"\ref{t}", "Theorem 4.1"), "By Theorem 4.1 and (ref.), …")
        self.assertEqual(connections.best_name(r"By Theorem \ref{t}", r"\ref{t}", ["Equation (15)", "Theorem 4.1"]), "Theorem 4.1")

    def test_every_citation_of_the_paper_in_question_is_written_out(self):
        words = r"The first follows \cite[Section~3.1]{wsr} and the second is that of \cite{wsr}, known from \cite{other}."
        for command in (r"\cite{wsr}", r"\cite[Section~3.1]{wsr}"):
            self.assertEqual(connections.passage(words, command, "Ways [2010.09686]"), "The first follows Ways [2010.09686], Section 3.1 and the second is that of Ways [2010.09686], known from [reference].")


class Links(unittest.TestCase):
    def project(self, papers, table="", uses=None, own=None):
        with tempfile.TemporaryDirectory() as tmp:
            root, index = Path(tmp).resolve(), {}
            for paper, claims in papers.items():
                index[paper] = {"claims": [], "results": []}
                for r in claims:
                    path = root / "aether2/records" / paper / "claims" / (r["id"] + ".txt")
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text("\n".join(f"{k}: {v}" for k, v in r.items()) + "\n")
                    index[paper]["claims"].append({**r, "file": str(path)})
            if table:
                (root / "aether2/connections.tsv").write_text(HEAD + table)
            (root / "aether2/uses").mkdir()
            for paper, places in (uses or {}).items():
                head = {"paper": paper + "v1", **({"shorthands": own[paper]} if paper in (own or {}) else {})}
                (root / f"aether2/uses/{paper}.jsonl").write_text("\n".join([json.dumps(head), *map(json.dumps, places)]) + "\n")
            git = lambda *args: subprocess.check_output(["git", "-C", tmp, "-c", "user.name=t", "-c", "user.email=t@t", *args], text=True).strip()
            git("init", "-q")
            git("add", "-A")
            git("commit", "-q", "-m", "records")
            objects = {}

            def store(value):
                key = corpus.packed(value)[0]
                objects[key] = value
                return key

            manifest = corpus.project(root, git("rev-parse", "HEAD"), index, store, None)
        self.groups = {g["slug"]: g for g in manifest["groups"]}
        return {g["slug"]: objects[g["links"]] if g.get("links") else [] for g in manifest["groups"]}, objects[manifest["graph"]]

    A, B = "2701.00001", "2702.00002"

    def test_a_read_use_stands_in_both_papers_and_leads_the_map(self):
        words = r"Apply Theorem 2 of \citet{a}."
        table = f"x0001\trequires\t{self.B}v1/claims/c001\t{self.A}v1/claims/c002\tTheorem 2\tThe bound is applied to each step.\t{self.B}v1\tmain.tex\t{words}\treader\n"
        place = {"as": r"\citet{a}", "file": "main.tex", "in": "proof", "from": ["c001"], "paper": self.A, "names": "Theorem 2", "words": words}
        other = {**place, "as": r"\citep{a}", "in": "text", "words": r"Bounds are known \citep{a}."}
        del other["from"], other["names"]
        links, graph = self.project({self.A: [claim(self.A + "v1", 2, "Theorem 2")], self.B: [claim(self.B + "v1", 1, "Lemma 5")]}, table, {self.B: [place, other]})
        self.assertEqual(links[self.A], links[self.B])
        read, found = links[self.A]
        self.assertEqual((read["state"], read["kind"], read["from"], read["to"], read["words"]),
                         ("read", "requires", [self.B, ["claims/c001"]], [self.A, ["claims/c002"]], f"Apply Theorem 2 of [{self.A}]."))
        self.assertEqual((found["state"], found["in"], found["to"]), ("found", "text", [self.A, []]), "the place that was read is not listed twice")
        self.assertEqual([[graph["nodes"][a][2], graph["nodes"][b][2], how] for a, b, how in graph["edges"]], [["Lemma 5", "Theorem 2", 0]])

    def test_a_place_that_nobody_read_has_no_kind_and_follows_replaced_claims(self):
        claims = [claim(self.A + "v1", 1, "Lemma 1", withdrawal=f"superseded by {self.A}/claims/c003"), claim(self.A + "v1", 3, "Lemma 1", supersedes="c001"), claim(self.A + "v1", 2, "Theorem 2"),
                  claim(self.A + "v1", 4, "Theorem 2")]
        place = lambda a, b, where: {"as": r"\ref{l}", "file": "main.tex", "in": where, "from": a, "to": b, "words": r"By Lemma \ref{l} the bound holds."}
        links, graph = self.project({self.A: claims}, uses={self.A: [place(["c002"], ["c001"], "proof"), place(["c002"], ["c004"], "statement")]})
        self.assertEqual(links[self.A], [{"state": "found", "in": "proof", "from": [self.A, ["claims/c002"]], "to": [self.A, ["claims/c003"]], "words": "By Lemma 1 the bound holds.", "source": "main.tex"}],
                         "two claims of one theorem do not refer to each other")
        self.assertEqual(graph["edges"], [[0, 1, "proof"]])

    def test_a_passage_keeps_the_papers_own_commands_and_the_paper_says_what_they_mean(self):
        own = {"\\be": "\\begin{equation}", "\\ee": "\\end{equation}", "\\E": "\\mathbb{E}"}
        place = {"as": r"\cite{a}", "file": "main.tex", "in": "text", "paper": self.A, "words": r"By \cite{a}, \be \E[X] \le 1. \ee"}
        links, _ = self.project({self.A: [claim(self.A + "v1", 2, "Theorem 2")], self.B: [claim(self.B + "v1", 1, "Lemma 5")]}, uses={self.B: [place]}, own={self.B: own})
        self.assertEqual(links[self.B][0]["words"], f"By ([{self.A}]), $$\\E[X] \\le 1.$$")
        self.assertEqual(self.groups[self.B]["shorthands"], own)
        self.assertNotIn("shorthands", self.groups[self.A])

    def test_a_connection_to_a_paper_atlas_does_not_hold_stops_the_projection(self):
        table = f"x0001\tcites\t{self.A}v1\t2703.00003v1\t\t\t{self.A}v1\tmain.tex\tSee it.\treader\n"
        with self.assertRaisesRegex(ValueError, "x0001 names a paper Atlas does not hold"):
            self.project({self.A: [claim(self.A + "v1", 1, "Lemma 1")]}, table)


if __name__ == "__main__":
    unittest.main()
