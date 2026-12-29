"""An accepted answer stands beside the results it concerns, and the list of open work follows from what is still missing."""

import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import accepted_work  # noqa: E402
import gaps  # noqa: E402
import open_work  # noqa: E402
import sync_aether as corpus  # noqa: E402

A, B, C = "2701.00001", "2702.00002", "2703.00003"
TABLES = {"queue": "paper\tstate\tfield\tadded\tby\tnote\n", "wanted": "paper\tcited_by\tcategory\ttitle\n"}


def index(records):
    """The files of a small record, read as the research repository's own reader reads them."""
    papers = {}
    for folder in sorted(records.iterdir()):
        papers[folder.name] = {"claims": [], "results": []}
        for kind, found in papers[folder.name].items():
            for path in sorted((folder / kind).glob("*.txt")):
                head = re.sub(r"^--- quote.*?^--- end quote$", "", path.read_text(), flags=re.S | re.M)
                found.append({**dict(re.findall(r"^([a-z_]+):[ \t]*(.*)$", head, re.M)), "file": str(path)})
    return papers


def claim(n, location, statement="It holds.", **more):
    return dict(id=f"c{n:03d}", location=location, statement=statement, **more)


def answer(kind, paper, *, revision, result=None, inputs=None, given=None, gap=None, own=False, other=None, **more):
    job = dict(kind=kind, id=f"{kind}:{paper}", paper=paper, inputs={"paper": paper, **(inputs or {})}, answer=given or {}, **more)
    if result:
        job["result"] = job["inputs"]["result"] = result
    if other:
        job["other"] = job["inputs"]["other"] = other
    return dict(id="urn:xeroth-atlas:investigation:" + revision, revision=revision * 64, day="2026-12-26", job=job, **({"gap": gap} if gap else {}), **({"own": True} if own else {}))


def named(*ids):
    return [dict(record=i) for i in ids]


def error(n, paper, result, severity="main result", **more):
    return dict(id=f"M-{n}", kind="error", paper=paper + "v1", result=result, severity=severity, headline="It fails.", checks=[], records=[], **more)


class IdealConditions(unittest.TestCase):
    """Conditions as the records of held papers state them."""

    def test_a_question_starts_from_what_a_condition_asks_of_data_noise_or_a_medium(self):
        for kind, said in dict(
                gaussian=("Gaussian i.i.d. data with known sigma;", "Assumption 1 (Jointly Gaussian behavior distribution: z_t ~ N(0,I_d));", "Assumption 5 (zero-mean Gaussian white noise; independent across receivers);"),
                uniform=("D_+ above Gamma filled with a homogeneous medium;", "Finite communicating stationary controlled Markov decision process.", "a single stationary target at v_X with prior p_i = Pr(X = i);"),
                exact=("noise-free observation.", "real wave numbers k_+, k_- > 0 (lossless media).", "Population objective (exact expectations, exact minimizers), no finite-sample or optimization effects."),
                independent=("X_n i.i.d. from P; X_n in [0,1].", "The learner receives only n iid labeled ID examples.", "observations conditionally independent over time given the actions;", "Section 9 setting: independent streams X~P, Y~Q with sizes a,b;"),
                infinite=("infinitely many points x spread evenly on a manifold M;",), linear=("Linear model y = Z beta + eps with E[eps]=0;",)).items():
            for condition in said:
                self.assertTrue(open_work.asked(kind, condition), (kind, condition))
        self.assertEqual(open_work.asked("independent", "X_n i.i.d. from P; X_n in [0,1]."), ["X_n i.i.d. from P;"], "the abbreviation does not cut the condition")

    def test_the_same_words_elsewhere_raise_no_question(self):
        for condition in ("both sub-Gaussian with variance process V_t;", "Sub-Gaussian case;", "Borel probability distribution on the unit sphere, t>0, Gaussian kernel exp(-t|u-v|^2).", "Gaussian correlation inequality (Royen 2014);",
                          "no independence or identical distribution assumed", "Homogeneous Simes-like local tests of level alpha;", "the generator obeys the homogeneous product identity (57) for every input.", "Homogeneous independence permits a constant linear combination.",
                          "the formation of a stationary shock wave at x_0 = 0", "Even fc>=128 and stationary interpolating coefficients for the squared Fejer kernel.", "B = 1 without loss of generality;", "Classical C^k exact solution, C^k initial data;", "Both reconstructions have zero bias.",
                          "the noise-free data follow P_M with a smooth positive density on M;", "ties broken by independent uniforms;", "Independent Bernoulli mask with p=m/M<1 as printed.", "Landmarks Z_i are iid marginal draws independent of the test triple.", "any linearly independent y_1,...,y_d;"):
            for kind in open_work.IDEAL:
                self.assertEqual(open_work.asked(kind, condition), [], (kind, condition))
        self.assertEqual(open_work.asked("gaussian", "1-sub-Gaussian i.i.d. rewards;"), [])


class AcceptedWork(unittest.TestCase):
    PAPERS = {
        A: [claim(1, "Theorem 1"), claim(2, "Theorem 2", depends_on=f"{A}/claims/c001"), claim(3, "Lemma 3", depends_on=f"{A}/claims/c002")],
        B: [claim(1, "Theorem 7"), claim(2, "Corollary 8", depends_on=f"{B}/claims/c001")],
    }

    def project(self, answers=(), refuted=(), errors=(), papers=None, uses=None, table="", tables=TABLES, results=None, checks=None, disputed=(), letters=None, reports=()):
        accepted = dict(reports=list(reports), answers=list(answers), refuted=list(refuted), disputed=list(disputed), letters=letters or {})
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            records = root / "aether2/records"
            for paper, claims in (papers or self.PAPERS).items():
                for r in claims:
                    path = records / paper / "claims" / (r["id"] + ".txt")
                    path.parent.mkdir(parents=True, exist_ok=True)
                    fields = {"paper": paper + "v1", "quote": "It holds.", **r}
                    quote = fields.pop("quote")
                    path.write_text("\n".join(f"{k}: {v}" for k, v in fields.items()) + f"\n--- quote a.tex\n{quote}\n--- end quote\n")
            for paper, found in (results or {}).items():
                for r in found:
                    path = records / paper / "results" / (r["id"] + ".txt")
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text("\n".join(f"{k}: {v}" for k, v in r.items()) + "\n")
                    if (checks or {}).get(paper, {}).get(r["id"]):
                        path.with_suffix(".check").write_text(checks[paper][r["id"]])
            (root / "aether2/uses").mkdir()
            for paper, places in (uses or {}).items():
                (root / f"aether2/uses/{paper}.jsonl").write_text("\n".join([json.dumps({"paper": paper + "v1"}), *map(json.dumps, places)]) + "\n")
            (root / "aether2/papers.tsv").write_text(tables["queue"])
            (root / "aether2/wanted.tsv").write_text(tables["wanted"])
            if table:
                (root / "aether2/connections.tsv").write_text("id\tkind\tfrom\tto\thow\tplace\tseen_in\tfile\twords\tread_by\n" + table)
            # The records are older than everything that is said of them, on whatever day the test runs.
            day = dict(os.environ, GIT_AUTHOR_DATE="2026-12-01T00:00:00Z", GIT_COMMITTER_DATE="2026-12-01T00:00:00Z")
            git = lambda *args: subprocess.check_output(["git", "-C", tmp, "-c", "user.name=t", "-c", "user.email=t@t", *args], text=True, stderr=subprocess.DEVNULL, env=day).strip()
            git("init", "-q")
            git("add", "-A")
            git("commit", "-q", "-m", "records")
            objects = {}

            def store(value):
                key = corpus.packed(value)[0]
                objects[key] = value
                return key

            written = accepted_work.write_records(records, accepted["answers"])
            manifest = corpus.project(root, git("rev-parse", "HEAD"), index(records), store, None, errors=errors, accepted=accepted, written=written)
        groups = {g["slug"]: g for g in manifest["groups"]}
        rows = {slug: {r["key"]: r for part in g["parts"] for r in objects[part[1]]} for slug, g in groups.items()}
        links = {slug: objects[g["links"]] if g.get("links") else [] for slug, g in groups.items()}
        return rows, links, objects[manifest["jobs"]], {e["id"]: e for e in objects[manifest["findings"]]}, manifest, objects

    def test_a_failed_argument_becomes_an_error_that_its_results_know_of(self):
        wrong = answer("argument", A + "v1", revision="a", result="Theorem 1", inputs=dict(claims=named("c001")), given=dict(
            verdict="fails", steps=[dict(says="First step.", check="I repeated it.")], corrected="It holds for n > 1.",
            failure=dict(quote="Hence n > 0.", why="The case n = 0 is left out.", case="n = 0", result="false", because="n = 0 breaks it.")))
        rows, _, jobs, findings, _, _ = self.project([wrong])
        e = findings["J-aaaaaaaaaa"]
        self.assertEqual((e["paper"], e["severity"], e["review"], e["record"]["revision"], [c["kind"] for c in e["checks"]]), (A + "v1", "result", "confirmed", "a" * 64, ["two_reviewers"]))
        row = rows[A]["errors/J-aaaaaaaaaa"]
        self.assertEqual((row["claims"], row["detail"]["corrected_statement"]), ([dict(key="claims/c001", basis="reviewed")], "It holds for n > 1."))
        self.assertEqual(rows[A]["checks/aaaaaaaaaa"]["status"], ["error", "A step of the printed argument fails"])
        self.assertEqual([h["event"] for h in rows[A]["claims/c001"]["history"]].count("checked"), 1)
        self.assertEqual(jobs["still"], [[A + "v1", "Theorem 2", "J-aaaaaaaaaa", 2, 1]], "what rested on it is open work, and comes from a confirmed error")
        self.assertEqual((jobs["repair"], [a[1] for a in jobs["argument"]]), ([], ["Theorem 2", "Theorem 7"]), "a corrected statement was given")
        own = self.project([{**wrong, "own": True}])
        self.assertEqual((own[3]["J-aaaaaaaaaa"]["review"], own[2]["still"][0][4:], own[3]["J-aaaaaaaaaa"]["checks"][0]["kind"]), ("own", [], "own_assistants"), "the author's own assistants do not confirm an error")

    def test_what_follows_from_an_error_is_asked_once_and_the_answer_goes_on(self):
        reported = [error(1, A, "Theorem 1")]
        still = lambda verdict, **more: answer("still", A + "v1", revision="b", result="Theorem 2", inputs=dict(claims=named("c002"), error=dict(id="M-1", paper=A + "v1", result="Theorem 1")),
                                               given=dict(verdict=verdict, quote="By Theorem 1.", because="I followed it.", **more))
        self.assertEqual(self.project(errors=reported)[2]["still"], [], "an error matched by its number alone is not followed yet")
        reported[0]["records"] = ["claims/c001"]
        self.assertEqual(self.project(errors=reported)[2]["still"], [[A + "v1", "Theorem 2", "M-1", 2]])
        rows, _, jobs, findings, _, _ = self.project([still("stands")], errors=reported)
        self.assertEqual((jobs["still"], list(findings), rows[A]["claims/c002"]["survives"][0]["verdict"], rows[A]["checks/bbbbbbbbbb"]["kind"]), ([], ["M-1"], "stands", "survival"))
        rows, _, jobs, findings, _, _ = self.project([still("falls", case="n = 0")], errors=reported)
        self.assertEqual((findings["J-bbbbbbbbbb"]["severity"], jobs["still"]), ("result", [[A + "v1", "Lemma 3", "J-bbbbbbbbbb", 1, 1]]), "a result that falls is followed in its turn")
        self.assertEqual(self.project([still("falls")], errors=reported)[3]["J-bbbbbbbbbb"]["severity"], "proof gap only", "without a case only the proof is lost")
        # A result without a name in the paper goes by its record, and the finding quotes what the record says the paper claims.
        fell = still("falls", case="n = 0")
        fell["job"].update(result="c002", inputs=dict(claims=[dict(record="c002", says="The bound holds.")], error=dict(id="M-1", paper=A + "v1", result="Theorem 1")))
        found = self.project([fell], errors=reported)[3]["J-bbbbbbbbbb"]
        self.assertEqual((found["result"], found["headline"], found["paper_says"]), ("claim c002", "Claim c002 is false as printed. It rests on Theorem 1, in which an error is reported.", "The bound holds."))
        self.assertEqual(found["truth"], "I followed it. It uses Theorem 1 at these words: “By Theorem 1.”")

    def test_reviews_confirm_refute_and_repair_a_reported_error(self):
        reported = [error(1, A, "Theorem 1"), error(2, B, "Theorem 7", "misprint")]
        confirmed = answer("error", A + "v1", revision="c", result="Theorem 1", inputs=dict(claims=named("c001"), error=dict(id="M-1", paper=A + "v1", result="Theorem 1")))
        repair = answer("repair", A + "v1", revision="d", result="Theorem 1", inputs=dict(claims=named("c001"), errors=[dict(id="M-1")]),
                        given=dict(statement="It holds for n > 1.", changed="n > 1", argument="Because.", cases="n = 0", quality="No smaller bound works."))
        refuted = dict(job="error:M-2", record=dict(id="urn:xeroth-atlas:fault:1", revision="f" * 64), day="2026-12-27", reasons=["The paper corrects it."])
        rows, _, jobs, findings, manifest, objects = self.project([confirmed, repair], [refuted], reported)
        self.assertEqual(([i for i, e in findings.items() if not e.get("withdrawal")], findings["M-1"]["review"], rows[A]["errors/M-1"]["claims"][0]["basis"]), (["M-1"], "confirmed", "reviewed"))
        self.assertEqual((findings["M-2"]["review"], findings["M-2"]["withdrawal"]), ("refuted", "Two reviewers found that this report is wrong. The paper corrects it."), "a refuted report stays with its reason")
        self.assertEqual((rows[A]["errors/M-1"]["detail"]["corrected_statement"], jobs["repair"], jobs["error"]), ("It holds for n > 1.", [], []))
        self.assertEqual([h["event"] for h in rows[A]["claims/c001"]["history"] if h["event"].startswith("corrected")], ["corrected statement accepted"])
        self.assertIn("The paper corrects it.", rows[B]["errors/M-2"]["fields"]["withdrawal"])
        self.assertEqual((rows[B]["claims/c001"].get("errors"), [h["event"] for h in rows[B]["claims/c001"]["history"]][-2:]), (None, ["error reported", "report refuted"]))
        self.assertEqual(len(objects[manifest["errors"]]), 2, "the reports as they came in are kept")
        self.assertEqual(self.project(errors=reported)[2]["error"], [["M-1", 0], ["M-2", 0]], "the most serious report waits first")
        split = self.project(errors=reported, disputed=[["error:M-1", 1]])
        self.assertEqual((split[3]["M-1"]["review"], split[2]["error"]), ("disputed", [["M-2", 0]]))

    def test_a_result_that_needs_only_a_condition_or_a_symbol_comes_after_one_that_fails(self):
        def one(outcome, severity="main result", **more):
            return dict(error(1, A, "Theorem 1", severity), records=["claims/c001"], outcome=outcome, note="n is at least 2.", **more)

        fails = dict(error(2, B, "Theorem 7"), records=["claims/c001"], outcome="fails", note="It is false for n = 1.")
        jobs = self.project(errors=[one("slip"), fails])[2]
        self.assertEqual(jobs["still"], [[B + "v1", "Corollary 8", "M-2", 1], [A + "v1", "Theorem 2", "M-1", 2, 0, 1]])
        self.assertEqual(jobs["repair"], [[B + "v1", "Theorem 7", 1], [A + "v1", "Theorem 1", 2, 0, 1]])
        self.assertEqual([(q["paper"], q["result"]) for q in jobs["questions"]["strongest"]], [(B + "v1", "Theorem 7")], "a slip leaves no strongest version to look for")
        confirm = answer("error", A + "v1", revision="c", result="Theorem 1", inputs=dict(claims=named("c001"), error=dict(id="M-1", paper=A + "v1", result="Theorem 1")))
        self.assertEqual(self.project([confirm], errors=[one("condition")])[2]["still"], [[A + "v1", "Theorem 2", "M-1", 2, 1, 1]])
        jobs = self.project(errors=[one("proof")])[2]
        self.assertEqual((jobs["still"], jobs["repair"], "Theorem 1" in [a[1] for a in jobs["argument"]]), ([], [], False), "a failed proof leaves the result standing, and its argument needs no second check")
        # Two results rest on Theorem 1. A corrected symbol does not put them in doubt. A missing condition can.
        papers = {**self.PAPERS, A: [*self.PAPERS[A][:2], claim(3, "Lemma 3", depends_on=f"{A}/claims/c001")]}
        self.assertEqual([len(self.project(errors=[one(o)], papers=papers)[2]["questions"]["stands"]) for o in ("slip", "condition", "fails")], [0, 1, 1])
        row = self.project(errors=[one("condition")])[0][A]["errors/M-1"]["fields"]
        self.assertEqual((row["outcome"], row["note"]), ("condition", "n is at least 2."))

    def test_two_errors_in_one_result_always_come_in_the_same_order(self):
        errors = [error(n, A, "Theorem 1") for n in (1, 2)]
        rests = [[A + "v1", result, e["id"], 1] for e in errors for result in ("Theorem 2", "Lemma 3")]
        for still in (rests, rests[::-1]):
            found = open_work.raised({A: {}}, {A: A + "v1"}, {}, {}, [], still, errors)
            self.assertEqual([q["error"] for q in found["stands"]], ["M-1", "M-2"])

    def test_a_report_that_atlas_withdrew_keeps_its_reason_and_opens_no_work(self):
        taken_back = dict(error(1, A, "Theorem 1"), records=["claims/c001"], withdrawal="The paper’s own definition excludes the example.", corrections=[dict(date="2026-12-25", why="Atlas used another definition.")])
        rows, _, jobs, findings, _, _ = self.project(errors=[taken_back])
        self.assertEqual((findings["M-1"]["withdrawal"], rows[A]["errors/M-1"]["fields"]["corrections"][0]["date"]), ("The paper’s own definition excludes the example.", "2026-12-25"))
        self.assertEqual([jobs[k] for k in ("still", "repair", "reach", "error")], [[], [], [], []])
        self.assertIn("Theorem 1", [a[1] for a in jobs["argument"]], "its argument can be checked like any other")
        self.assertNotIn("errors", rows[A]["claims/c001"])
        self.assertEqual([(h["event"], h.get("date")) for h in rows[A]["claims/c001"]["history"]][-2:], [("error reported", None), ("report withdrawn", "2026-12-25")])

    def test_a_question_that_the_authors_leave_open_is_raised_until_a_later_work_answers_it(self):
        asks = dict(id="q001", type="open question", location="Section 4", statement="Is the constant sharp?", quote="We do not know whether this constant is sharp.")
        rows, _, jobs, *_ = self.project(papers={**self.PAPERS, A: [*self.PAPERS[A], asks]})
        self.assertEqual((rows[A]["claims/q001"]["kind"], jobs["questions"]["open"]), ("open question", [dict(paper=A + "v1", record="q001", asks="Is the constant sharp?", place="Section 4", weight=0, confirmed=0)]))
        self.assertEqual(rows[A]["claims/q001"]["words"]["text"], "We do not know whether this constant is sharp.", "it keeps the authors' own words")
        self.assertEqual(jobs["argument"], self.project()[2]["argument"], "a question is no claim")
        for more in (dict(answer="No: arXiv:2704.00004v1 gives a smaller one."), dict(withdrawal="The paper answers it in Section 6.")):
            self.assertEqual(self.project(papers={**self.PAPERS, A: [*self.PAPERS[A], {**asks, **more}]})[2]["questions"]["open"], [])

    def test_a_letter_to_the_authors_and_their_reply_stand_beside_the_error(self):
        letters = {"M-1": dict(told="Yes, on 3 January 2027. They replied on 5 January 2027 and disagree.", reply="Section 2 states it."), "J-bbbbbbbbbb": dict(told="Yes, on 4 January 2027. They have not replied.")}
        reported = [dict(error(1, A, "Theorem 1"), records=["claims/c001"])]
        fell = answer("still", A + "v1", revision="b", result="Theorem 2", inputs=dict(claims=named("c002"), error=dict(id="M-1", paper=A + "v1", result="Theorem 1")),
                      given=dict(verdict="falls", quote="By Theorem 1.", because="I followed it.", case="n = 0"))
        rows, _, _, findings, manifest, objects = self.project([fell], errors=reported, letters=letters)
        self.assertEqual([(findings[i]["told"], findings[i].get("authors_reply")) for i in letters], [(v["told"], v.get("reply")) for v in letters.values()])
        self.assertEqual(rows[A]["errors/M-1"]["fields"]["authors_reply"], "Section 2 states it.")
        self.assertEqual(objects[manifest["accepted"][-1]]["letters"], letters)

    def test_what_a_reader_of_atlas_recorded_carries_the_reviewers_ruling(self):
        words = "By Theorem 1 of~\\cite{a} it holds."
        uses = {B: [{"in": "proof", "from": ["c001"], "paper": A, "names": "Theorem 1", "file": "b.tex", "as": "\\cite{a}", "words": words}]}
        table = "\t".join(["x0001", "requires", f"{B}v1/claims/c001", f"{A}v1/claims/c001", "It applies the bound.", "", B + "v1", "b.tex", words, "x"]) + "\n"
        self.assertEqual(self.project(uses=uses, table=table)[2]["link"], [[B + "v1", "x0001", 1001]])
        right = {**answer("link", B + "v1", revision="a", other=A + "v1"), "own": True}
        right["job"]["id"] = f"link:{B}v1:x0001"
        _, links, jobs, *_ = self.project([right], uses=uses, table=table)
        self.assertEqual([(l["state"], l["kind"], l["own"], l["record"]["revision"]) for l in links[B] if l.get("id")], [("reviewed", "requires", True, "a" * 64)])
        self.assertEqual(jobs["link"], [])
        wrong = lambda job: dict(job=job, record=dict(id="urn:xeroth-atlas:fault:1", revision="f" * 64), day="2026-12-27", reasons=["The paper says n > 1."])
        _, links, jobs, *_ = self.project(refuted=[wrong(f"link:{B}v1:x0001")], uses=uses, table=table)
        self.assertEqual(([l["state"] for l in links[B] if l["to"][0] == A], jobs["link"], len(jobs["connection"])), (["found"], [], 1), "the passage waits for a reader again")
        kept = answer("claim", A + "v1", revision="b")
        kept["job"]["id"] = f"claim:{A}v1:c002"
        rows = self.project([kept], refuted=[wrong(f"claim:{A}v1:c001")])[0][A]
        self.assertEqual((rows["claims/c001"]["misread"]["reasons"], rows["claims/c002"]["examined"]["record"]["revision"], "misread" in rows["claims/c002"]), (["The paper says n > 1."], "b" * 64, False))

    def sent(self, letter="a", **more):
        """An accepted report on the first claim of A, as the site hands it over."""
        return dict(paper=A, key="claims/c001", about="paper", effect="condition", place="Theorem 1", title="Theorem 1 needs n > 1", finding="For n = 1 it fails.", quote="statement: It holds.", argument="Put n = 1.",
                    day="2026-12-30", record=dict(id="urn:xeroth-atlas:investigation:" + letter, revision=letter * 64)) | more

    def dispute(self, target, quote, **more):
        return dict(job=target, record=dict(id="urn:xeroth-atlas:investigation:d", revision="d" * 64), day="2026-12-31", quote=quote, reasons=["Section 2 states the condition."]) | more

    def test_an_error_that_a_researcher_reported_joins_its_paper_and_replaces_the_report_it_corrects(self):
        old, a, new = [dict(error(1, A, "Theorem 1"), records=["claims/c001"])], "J-" + "a" * 10, self.sent(replaces="M-1")
        rows, _, jobs, findings, *_ = self.project(errors=old, reports=[new])
        made = findings[a]
        self.assertEqual((made["result"], made["review"], made["outcome"], made["truth"], made["record"]), ("Theorem 1", "confirmed", "condition", "For n = 1 it fails.", new["record"]))
        self.assertEqual([x["key"] for x in rows[A]["claims/c001"]["errors"]], ["errors/" + a])
        self.assertIn(a, findings["M-1"]["withdrawal"])
        self.assertNotIn("M-1", str(jobs["error"]))
        # When reviewers later find the new report wrong, the one it replaced stands again.
        findings = self.project(errors=old, reports=[new], refuted=[self.dispute("error:" + a, "For n = 1 it fails.")])[3]
        self.assertIn("Section 2 states the condition.", findings[a]["withdrawal"])
        self.assertNotIn("withdrawal", findings["M-1"])
        proof = self.sent(effect="proof", own=True)
        made = self.project(errors=old, reports=[proof])[3][a]
        self.assertEqual((made["severity"], made["outcome"], made["review"]), ("proof gap only", "", "own"))

    def test_a_report_that_replaced_a_fallen_one_keeps_the_first_report_withdrawn(self):
        old = [dict(error(1, A, "Theorem 1"), records=["claims/c001"])]
        first, second = self.sent("a", replaces="M-1"), self.sent("b", replaces="J-" + "a" * 10)
        for reports, refuted in (([{**first, "fallen": True}, second], []), ([first, second], [self.dispute("error:J-" + "a" * 10, "For n = 1 it fails.")]), ([first, second], [])):
            findings = self.project(errors=old, reports=reports, refuted=refuted)[3]
            self.assertIn("J-" + "b" * 10, findings["M-1"]["withdrawal"])
            self.assertNotIn("withdrawal", findings["J-" + "b" * 10])
            self.assertTrue(reports[0].get("fallen") and "J-" + "a" * 10 not in findings or findings["J-" + "a" * 10]["withdrawal"])

    def test_a_report_is_tied_only_to_the_words_that_its_reviewers_judged(self):
        a = "J-" + "a" * 10
        read_again = {**self.PAPERS, A: [claim(1, "Lemma 9", "Something else."), *self.PAPERS[A][1:]]}
        rows, _, _, findings, *_ = self.project(papers=read_again, reports=[self.sent()])
        self.assertEqual((findings[a]["result"], rows[A]["errors/" + a]["claims"]), ("Theorem 1", []))
        replaced = {**self.PAPERS, A: [claim(1, "Theorem 1", withdrawal=f"superseded by {A}/claims/c004"), *self.PAPERS[A][1:], claim(4, "Theorem 1", "It holds for large n.")]}
        self.assertEqual([c["key"] for c in self.project(papers=replaced, reports=[self.sent()])[0][A]["errors/" + a]["claims"]], ["claims/c004"])
        self.assertNotIn(a, self.project(reports=[self.sent(paper="2999.00001")])[3], "a paper that Atlas does not hold")

    def test_a_dispute_counts_after_a_confirmation_and_only_against_the_words_it_disputes(self):
        reported = [dict(error(1, A, "Theorem 1", truth="It needs n > 1."), records=["claims/c001"])]
        confirm = answer("error", A + "v1", revision="c", result="Theorem 1", inputs=dict(claims=named("c001"), error=dict(id="M-1", paper=A + "v1", result="Theorem 1")))
        after = lambda refuted, answers=(confirm,), errors=reported, **more: self.project(answers, errors=errors, refuted=[refuted], **more)[3]["M-1"]
        found = after(self.dispute("error:M-1", "It needs n > 1."))
        self.assertEqual((found["review"], found["withdrawal"]), ("refuted", "Two reviewers found that this report is wrong. Section 2 states the condition."))
        corrected = [{**reported[0], "truth": "It needs n > 2."}]
        self.assertEqual(after(self.dispute("error:M-1", "It needs n > 1."), errors=corrected)["review"], "confirmed", "the wording it disputes is gone")
        # The assistants of one person do not take back what two independent reviewers confirmed.
        self.assertEqual(after(self.dispute("error:M-1", "It needs n > 1.", own=True))["review"], "confirmed")
        self.assertIn("nobody else has reviewed the dispute", after(self.dispute("error:M-1", "It needs n > 1.", own=True), answers=())["withdrawal"])
        self.assertNotIn("withdrawal", self.project([confirm], errors=reported, reports=[self.sent(own=True, replaces="M-1")])[3]["M-1"])
        found = after({k: v for k, v in self.dispute("error:M-1", "").items() if k != "quote"})
        self.assertEqual(found["review"], "confirmed", "a fault found in an offered copy does not undo a later confirmation")
        # An independent dispute counts although a later one from one person's own assistants does not.
        later = self.dispute("error:M-1", "It needs n > 1.", own=True, day="2027-01-02")
        self.assertEqual(self.project([confirm], errors=reported, refuted=[self.dispute("error:M-1", "It needs n > 1."), later])[3]["M-1"]["review"], "refuted")
        # A newer dispute of words that are gone does not hide one that counts.
        gone = self.dispute("error:M-1", "It needs n > 0.", day="2027-01-02")
        self.assertEqual(self.project([confirm], errors=reported, refuted=[self.dispute("error:M-1", "It needs n > 1."), gone])[3]["M-1"]["review"], "refuted")
        wrong = lambda quote, papers=None, **more: self.project(papers=papers, refuted=[self.dispute(f"claim:{A}:c001", quote, **more)])[0][A]["claims/c001"].get("misread")
        self.assertEqual((wrong("It holds.")["reasons"], wrong("It held."), wrong("It held.", version="0" * 40)), (["Section 2 states the condition."], None, None))
        noted = {**self.PAPERS, A: [claim(1, "Theorem 1", "It holds. (Atlas note: checked for n = 2.)"), *self.PAPERS[A][1:]]}
        row = self.project(papers=noted)[0][A]["claims/c001"]
        self.assertTrue(wrong("It held.", noted, version=row["blob"]), "the file is the same, however its page sets it out")
        self.assertTrue(wrong("statement: It holds. (Atlas note: checked for n = 2.)", noted), "the statement as an older page showed it")

    def test_a_dispute_can_quote_a_page_across_its_fields(self):
        reported = [dict(error(1, A, "Theorem 1", truth="It needs n > 1.", how_shown="Put n = 1.\nIt fails."), records=["claims/c001"])]
        shown = self.project(errors=reported)[0][A]
        page = lambda row: "\n\n".join(f"{k.replace('_', ' ')}: {row['fields'][k]}" for k in sorted(row["fields"]) if isinstance(row["fields"][k], str))
        after = lambda quote: self.project(errors=reported, refuted=[self.dispute("error:M-1", quote)])[3]["M-1"].get("review")
        for quote in ("headline: It fails.\n\nhow shown: Put n = 1.\nIt fails.", "fails.\n\nhow shown: Put n", page(shown["errors/M-1"])):
            self.assertEqual(after(quote), "refuted", quote)
        self.assertNotEqual(after("headline: It fails.\n\nhow shown: Put n = 7."), "refuted")
        across = self.project(refuted=[self.dispute(f"claim:{A}:c001", "location: Theorem 1\n\npaper: " + A + "v1")])[0][A]["claims/c001"]
        self.assertIn("misread", across)
        a = "J-" + "a" * 10
        self.assertEqual([c["key"] for c in self.project(reports=[self.sent(quote="location: Theorem 1\n\npaper: " + A + "v1")])[0][A]["errors/" + a]["claims"]], ["claims/c001"])

    def test_a_dispute_counts_only_in_its_own_field_and_against_whole_words(self):
        def review(truth, paper_says, quote="truth: The sample size was 10.", **more):
            reported = [dict(error(1, A, "Theorem 1"), records=["claims/c001"], paper_says=paper_says, **({"truth": truth} if truth else {}))]
            return self.project(errors=reported, refuted=[self.dispute("error:M-1", quote, **more)])[3]["M-1"].get("review") == "refuted"
        size = "The sample size was {}.".format
        self.assertEqual([review(size(t), size(p)) for t, p in ((10, 5), (20, 5), (20, 10))], [True, False, False])
        short = "truth: The sample size was 10"
        self.assertEqual([review(size(t), size(5), short) for t in (10, 100, "10.5", "10%", "10 000", "10 % of them")], [True, False, False, False, False, False])
        self.assertEqual([review(t, size(5), "truth: 10 cases") for t in ("It took 10 cases.", "It took -10 cases.", "It took 210 cases.")], [True, False, False])
        # The quotation begins inside the field. A word before a colon in the text is no field.
        inside = dict(quote="The sample size was 10.", within=["paper says", "truth", "proof"])
        self.assertEqual([review(size(t), size(p), **inside) for t, p in ((10, 5), (20, 10), (None, 10))], [True, False, False])

    def test_a_dispute_of_a_field_that_is_gone_is_not_looked_for_in_another(self):
        wrong = lambda papers, quote, **more: self.project(papers=papers, refuted=[self.dispute(f"claim:{A}:c001", quote, **more)])[0][A]["claims/c001"].get("misread")
        inside = dict(within=["paper", "location", "statement", "premises"])
        now = {**self.PAPERS, A: [claim(1, "Theorem 1", "For smooth kernels the bound holds only for D > 0."), *self.PAPERS[A][1:]]}
        for quote, more in (("holds only for D > 0.", inside), ("premises: It holds only for D > 0.", {})):
            self.assertIsNone(wrong(now, quote, **more), quote)
        self.assertTrue(wrong(now, "holds only for D > 0.", within=["paper", "location", "statement"]))

    def test_a_line_of_the_text_can_look_like_a_field(self):
        reported = [dict(error(1, A, "Theorem 1", truth="It is 0.7.", how_shown="It printed\nresult: 0.5\nand no more.\n\nnote: n = 1 is allowed."), records=["claims/c001"])]
        review = lambda quote, **more: self.project(errors=reported, refuted=[self.dispute("error:M-1", quote, **more)])[3]["M-1"].get("review")
        for quote in ("how shown: It printed\nresult: 0.5\nand no more.", "how shown: It printed\nresult: 0.5\nand no more.\n\nnote: n = 1 is allowed.", "truth: It is 0.7.\n\nhow shown:", "truth: It is 0.7.\n\n"):
            self.assertEqual(review(quote), "refuted", quote)
        self.assertEqual(review("It printed\nresult: 0.5", within=["truth", "how shown"]), "refuted")
        self.assertNotEqual(review("It printed\nresult: 0.6", within=["truth", "how shown"]), "refuted")

    def test_a_paragraph_that_begins_like_a_field_belongs_to_the_field_it_stands_in(self):
        for shown, within, quote in ((dict(paper_says="Atlas’s record: “statement: The bound holds for every kernel.\n\npremises: The kernel is bounded by D.”"), ["result", "severity", "headline", "paper says", "premises"], "kernel is bounded by D.”"),
                                     (dict(how_shown="I ran the program.\n\nresult: The value is 0.7 and not 0.5."), ["result", "truth", "how shown", "result"], "value is 0.7 and not 0.5.")):
            reported = [dict(error(1, A, "Theorem 1"), records=["claims/c001"], **shown)]
            self.assertEqual(self.project(errors=reported, refuted=[self.dispute("error:M-1", quote, within=within)])[3]["M-1"].get("review"), "refuted", quote)

    def test_a_confirmed_error_is_followed_outside_atlas(self):
        reported = [error(1, A, "Theorem 1"), error(2, B, "Theorem 7", "misprint")]
        confirm = [answer("error", p + "v1", revision=r, result=n, inputs=dict(claims=named("c001"), error=dict(id=i, paper=p + "v1", result=n))) for p, r, n, i in ((A, "c", "Theorem 1", "M-1"), (B, "d", "Theorem 7", "M-2"))]
        self.assertEqual(self.project(confirm, errors=reported)[2]["reach"], [["M-1", A + "v1", "Theorem 1", 2]], "a misprint reaches nobody")
        work = lambda number, affected: dict(source=f"https://arxiv.org/abs/{number}v2", title="A later work", place="Theorem 5", quote="By Theorem 1", uses="in a proof", affected=affected, why="Its bound needs it.")
        found = answer("reach", A + "v1", revision="e", result="Theorem 1", inputs=dict(error=dict(id="M-1")), given=dict(works=[work("2605.00001", "yes"), work("2605.00002", "no")], searches=[]))
        wanted = {**TABLES, "wanted": TABLES["wanted"] + "2604.00009\t7\tmath.ST\tA work that many cite\n"}
        rows, _, jobs, *_ = self.project([*confirm, found], errors=reported, tables=wanted)
        self.assertEqual((jobs["reach"], jobs["reading"]), ([], [["2605.00001", "", 0, "A later work", 1], ["2604.00009", "math.ST", 7, "A work that many cite"]]), "the affected work is read before the others")
        self.assertEqual([w["affected"] for w in rows[A]["errors/M-1"]["detail"]["reach"]], ["yes", "no"])

    def test_a_reviewed_connection_replaces_what_was_found_and_read(self):
        words = "By Theorem 1 of~\\cite{a} it holds."
        uses = {B: [{"in": "proof", "from": ["c001"], "paper": A, "names": "Theorem 1", "file": "b.tex", "as": "\\cite{a}", "words": words}]}
        self.assertEqual(self.project(uses=uses)[2]["connection"], [[B + "v1", A + "v1", 121]])
        found = [l for l in self.project(uses=uses)[1][B] if l["to"][0] == A]
        settled = answer("connection", B + "v1", other=A + "v1", revision="e", inputs=dict(passages=[dict(n=1, words=found[0]["words"])]), given=dict(uses=[
            dict(passages=[1], kind="requires", **{"from": ["claims/c001"]}, to=["claims/c001"], how="It applies the bound.", mismatch="It needs n > 1.")]))
        rows, links, jobs, _, _, objects = self.project([settled], uses=uses, table="\t".join(["U-1", "cites", f"{B}v1/claims/c001", f"{A}v1/claims/c001", "It names it.", "", B + "v1", "b.tex", words, "x"]) + "\n")
        between = [l for l in links[B] if l["to"][0] == A]
        self.assertEqual([(l["state"], l["kind"], l["from"], l["mismatch"], l["record"]["revision"]) for l in between], [("reviewed", "requires", [B, ["claims/c001"]], "It needs n > 1.", "e" * 64)])
        self.assertEqual(jobs["connection"], [])
        self.assertIn([A + "v1", "Theorem 1", 4], jobs["argument"], "two more claims now rest on it from the other paper")

    def test_a_paper_appears_when_every_part_was_accepted(self):
        def part(n, claims, revision, gaps=(), **own):
            return answer("reading", C + "v2", revision=revision, inputs=dict(part=n, parts=2, archive_sha256="1" * 64, **own), given=dict(claims=claims, gaps=list(gaps)),
                          found_in={f"answer.claims[{i}].quote": "main file.tex" for i in range(1, len(claims) + 1)})

        first = part(1, [dict(location="Lemma 1", kind="theorem", statement="P falls\nwith range.", quote="$P$ falls.", premises="Free space.")], "2", [dict(location="Figure 2", reason="No numbers.")], shorthands={"\\E": "\\mathbb{E}"})
        second = part(2, [dict(location="Theorem 2", kind="theorem", statement="R is bounded.", quote="$R$ is bounded.", premises="None stated", rests_on="Lemma 1; Theorem 2; Lemma 9")], "3", shorthands={"\\R": "\\mathbb{R}"})
        self.assertNotIn(C, self.project([first])[0])
        rows, links, jobs, _, manifest, _ = self.project([second, first])
        self.assertEqual([g.get("shorthands") for g in manifest["groups"]], [None, None, {"\\E": "\\mathbb{E}", "\\R": "\\mathbb{R}"}])
        self.assertEqual(sorted(rows[C]), ["claims/c101", "claims/c201", "results/g101"])
        made = rows[C]["claims/c201"]
        self.assertEqual((made["fields"]["depends_on"], made["record"]["revision"], made["blob"], "path" in made, made["words"]["source"]), (C + "v2/claims/c101", "3" * 64, "3" * 64, False, "main_file.tex"))
        self.assertEqual((made["fields"]["rests_on_unrecorded"], "rests_on_unrecorded" in rows[C]["claims/c101"]["fields"]), ("Lemma 9", False))
        self.assertEqual((rows[C]["claims/c101"]["fields"]["statement"], rows[C]["claims/c101"]["history"][0]["date"]), ("P falls with range.", "2026-12-26"))
        self.assertEqual([a[1] for a in jobs["argument"] if a[0] == C + "v2"], ["Lemma 1"])

    def test_a_result_without_a_number_is_found_by_its_name(self):
        at = {}
        for cid, place in (("c101", "Section 1, The core theorem"), ("c102", "Lemma 2"), ("c103", "Section 1")):
            for name in accepted_work.called(place):
                at.setdefault(name, []).append(cid)
        self.assertEqual(accepted_work.rests_on("Core theorem; Lemma 2", at), (["c101", "c102"], []))
        self.assertEqual(accepted_work.rests_on("Lemmas 2 and 3; Bang's  lemma; Section 1", at), (["c102"], ["Lemma 3", "Bang's lemma", "Section 1"]))

    def test_an_obstacle_is_shown_and_leaves_the_question_open(self):
        stopped = answer("argument", A + "v1", revision="4", result="Theorem 1", inputs=dict(claims=named("c001")), gap=dict(why="missing_material", reason="Data is missing", evidence=dict(missing="The table."), follow_up="Find the table"))
        rows, _, jobs, _, _, _ = self.project([stopped])
        row = rows[A]["checks/4444444444"]
        self.assertEqual((row["kind"], row["why"], row["fields"]["reason"]), ("gap", "missing_material", "Data is missing. The table."))
        self.assertIn("Theorem 1", [a[1] for a in jobs["argument"]])

    RESULTS = {A: [dict(id="g001", claim="c001", type="calculation", reason="Table 1 gives no run-level scores."), dict(id="g002", claim="c002", type="calculation", reason="The seeds are unavailable."),
                   dict(id="g003", claim="c002", type="proof", reason="The width is not defined."), dict(id="g004", claim="c003", type="proof", reason="The Prove2Me mission for this paper was written before Aether recorded the paper's claims."),
                   dict(id="g005", claim="c009", type="proof", reason="Mathlib has no such integral.")]}

    def test_reasons_are_sorted_and_what_is_missing_becomes_one_task(self):
        rows, _, jobs, _, manifest, objects = self.project(results=self.RESULTS)
        self.assertEqual([rows[A][f"results/g00{n}"].get("why") for n in range(1, 5)], ["missing_material", "missing_material", "missing_premise", "open"])
        self.assertEqual(rows[A]["results/g005"]["fields"]["withdrawal"], "every claim it was about has been replaced")
        needs = objects[manifest["groups"][0]["needs"]]
        self.assertEqual([(i["place"], i["why"], i["results"], i["gaps"]) for i in needs],
                         [("Theorem 1", "missing_material", 1, ["results/g001"]), ("Theorem 2", "missing_material", 1, ["results/g002"]), ("Theorem 2", "missing_premise", 1, ["results/g003"])])
        self.assertEqual(jobs["missing"], [[A + "v1", 3]])
        search = answer("missing", A + "v1", revision="7", inputs=dict(items=[dict(n=n, place=i["place"], why=i["why"]) for n, i in enumerate(needs, 1)]), given=dict(entries=[
            dict(items=[1], verdict="found", address="https://example.org/scores.csv", holds="All scores.", searched="The authors' page."), dict(items=[2, 3], verdict="not public", searched="Zenodo and GitHub.")]))
        rows, _, jobs, _, manifest, _ = self.project([search], results=self.RESULTS)
        self.assertEqual((rows[A]["results/g001"]["why"], rows[A]["results/g001"]["found"]["address"], rows[A]["results/g002"]["searched"]), ("open", "https://example.org/scores.csv", "not public"))
        self.assertEqual((jobs["missing"], jobs["number"], manifest["groups"][0].get("needs")), ([], [[A + "v1", "c001", 0, 1, "Theorem 1"]], None), "what was found can now be computed")

    def test_a_value_in_a_figure_is_not_called_missing_and_a_withdrawn_result_is_no_task(self):
        results = {A: [dict(id="g001", claim="c001", type="calculation", reason="The coefficient is printed inside a figure only."), dict(id="g002", claim="c002", type="calculation", reason="No uncertainty is reported for this value.")]}
        rows, _, jobs, _, manifest, objects = self.project(results=results)
        self.assertEqual([i["why"] for i in objects[manifest["groups"][0]["needs"]]], ["figure_only", "missing_material"])
        for why, said in dict(missing_material=("Section 6.2, Table 1, Ridge, PDF p. 10. The v1 source supplies no numerical uncertainty for this coverage.", "The missing inputs for recalculating the correlation are the matched activations.",
                                                "The text gives no numerical uncertainty for the claimed comparison."),
                              nothing_printed=("Eq. (5) is a formula; the paper prints no numerical radius for it.",),
                              figure_only=("The values exist only in Fig. 5.", "The KL curves are only in Fig. 2.", "Qualitative claim supported only by Figs. 5-6.")).items():
            self.assertEqual([gaps.reason(t, "calculation") for t in said], [why] * len(said))
        self.assertEqual(gaps.reason("The paper prints no uncertainty. The bands are drawn only in figures.", "calculation", tabled=True), "missing_material")
        # The value is printed. Only what lies behind it stands in a figure.
        for said in ("Measurement part: the CNR values 18.9 dB (before) and 23.5 dB (after) are printed without uncertainty. The values of each mouse are only in Fig. 6e.",
                     "The 1.2% increase is printed with only a p-value; the values before and after are only in Fig. 11d.", "Improvements are printed as rough ('roughly 5%'); underlying values only in Figure 4.",
                     "The 'up to 50%' ratio has no printed uncertainty and its value for each point is only in Figure 2. There is nothing to compare it with."):
            self.assertEqual(gaps.reason(said, "calculation"), "missing_material", said)
        for said in ("The paper prints no number for these quantities: they appear only as plotted markers in Fig. 9. The value 0.05 is printed without a unit.", "The recovery is shown only in Fig. 3, with no printed error."):
            self.assertEqual(gaps.reason(said, "calculation"), "figure_only", said)
        self.assertIn("Theorem 1", [a[1] for a in jobs["argument"]])
        papers = {**self.PAPERS, A: [dict(self.PAPERS[A][0], withdrawal="the reader cannot support it"), *self.PAPERS[A][1:]]}
        self.assertNotIn("Theorem 1", [a[1] for a in self.project(papers=papers)[2]["argument"]])

    def test_a_number_that_misses_is_recomputed_and_the_answer_says_why(self):
        check = "n: NOT REPRODUCED computed 14 printed 13 difference 1 tolerance 0.5\nacc: NOT REPRODUCED computed 0.952 printed 0.914 difference 0.038 tolerance 0.0005\nf1: NOT REPRODUCED computed 0.9155 printed 0.915 difference 0.0005 tolerance 0.0005\nk: REPRODUCED computed 5 printed 5 tolerance 0.5"
        results = {A: [dict(id="o001", claim="c002", type="calculation", title="Accuracy")]}
        rows, _, jobs, _, _, _ = self.project(results=results, checks={A: {"o001": check}})
        self.assertEqual(rows[A]["claims/c002"]["misses"], [dict(name="n", computed="14", printed="13", program="results/o001"), dict(name="acc", computed="0.952", printed="0.914", program="results/o001")],
                         "one unit in the last digit is rounding, and a count is not rounded")
        self.assertEqual(jobs["number"], [[A + "v1", "c002", n, 1, name + " in Theorem 2"] for n, name in ((1, "n"), (2, "acc"))])
        given = dict(verdict="does not follow", quantity="accuracy", unit="1", printed="0.914", quote="0.914", computed="0.952", inputs="Table 1", conditions="Set A", control="Half the data", cause="an input was rounded or changed", because="Table 1 rounds.")
        recomputed = answer("number", A + "v1", revision="8", result="Theorem 2", inputs=dict(claims=named("c002")), given=given)
        recomputed["job"]["id"] = f"number:{A}v1:c002:2"
        rows, _, jobs, findings, _, _ = self.project([recomputed], results=results, checks={A: {"o001": check}})
        self.assertEqual((jobs["number"], rows[A]["checks/8888888888"]["kind"], rows[A]["checks/8888888888"]["status"][0]), ([[A + "v1", "c002", 1, 1, "n in Theorem 2"]], "recomputed", "error"))
        self.assertEqual((findings["J-8888888888"]["severity"], findings["J-8888888888"]["headline"]), ("number", "The paper prints 0.914 for accuracy. Its own inputs give 0.952."))

    def test_an_answer_about_a_result_of_atlas_leaves_the_papers_as_they_are(self):
        search = answer("earlier", A, revision="e", given=dict(verdict="not found", works=[], searches=[]))
        del search["job"]["paper"], search["job"]["inputs"]["paper"]
        self.assertEqual([self.project([search])[0][A]["claims/c001"].get(k) for k in ("history", "errors")], [self.project()[0][A]["claims/c001"].get(k) for k in ("history", "errors")])

    def test_the_reading_list_follows_what_held_papers_cite(self):
        tables = dict(queue=TABLES["queue"] + f"2501.00001\tqueued\tMaths\t\t\t\n{A}\tread\tMaths\t\t\t\nzenodo-12\tqueued\tMaths\t\t\t\n2501.00003\trerun\tMaths\t\t\t\n",
                      wanted=TABLES["wanted"] + f"2501.00002\t9\tcs.LG\tThe most cited\n2501.00001\t2\tmath.PR\tA waiting paper\n{B}\t5\tmath.ST\tA held paper\n")
        self.assertEqual(self.project(tables=tables)[2]["reading"], [["2501.00002", "cs.LG", 9, "The most cited"], ["2501.00001", "math.PR", 2, "A waiting paper"], ["2501.00003", "", 0, ""]])


if __name__ == "__main__":
    unittest.main()
