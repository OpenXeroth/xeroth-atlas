"""One record for each claim: its own words, its comment, its table, its errors and its history."""

import gzip
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import claim_record as record  # noqa: E402
import sync_aether as corpus  # noqa: E402

BY = "http://creativecommons.org/licenses/by/4.0/"
THEOREM = "\\begin{theorem}[Bound]\\label{t}\n  Let $x>0$. Then \\emph{regret} is at most $2x$.\n\\end{theorem}\nA later remark."


def claim(number, statement, **more):
    return dict(id=f"c{number:03d}", paper="2606.27014v2", statement=statement, quote=THEOREM, **more)


class Text(unittest.TestCase):
    def test_a_remark_leaves_the_claim(self):
        said, remark = record.split_comment("The bound is 2x (eq. (3)). The paper gives no proof. It holds for x > 0. Reader's note: x is undefined. So is y.")
        self.assertEqual(said, "The bound is 2x (eq. (3)). It holds for x > 0.")
        self.assertEqual(remark, "The paper gives no proof. Reader's note: x is undefined. So is y.")
        said, remark = record.split_comment("The MAE is 0.46. (Reader's recomputation: 0.4604.) It falls to 0.41 with more views. No spread is printed. The number of runs is not stated. A reader's check: 0.46/2 = 0.23. That agrees.")
        self.assertEqual(said, "The MAE is 0.46. It falls to 0.41 with more views.")
        self.assertEqual(remark, "(Reader's recomputation: 0.4604.) No spread is printed. The number of runs is not stated. A reader's check: 0.46/2 = 0.23. That agrees.")
        said, remark = record.split_comment("CROMA beats I-JEPA in every cell. Checked against the table: true in all 12 cells. The smallest margin is 0.02.")
        self.assertEqual((said, remark), ("CROMA beats I-JEPA in every cell.", "Checked against the table: true in all 12 cells. The smallest margin is 0.02."))
        kept = "The method converges. If the step size is not specified by the user, it converges at rate 1/t."
        self.assertEqual(record.split_comment(kept), (kept, ""))
        only = "As printed the bound is false."
        self.assertEqual(record.split_comment(only), (only, ""))

    def test_a_remark_takes_no_part_of_the_claim_with_it(self):
        parts = "(i) The bound holds for fixed k (as printed; Reader's note: also as k grows). (ii) A large variance breaks the recovery."
        self.assertEqual(record.split_comment("The method has two limits. " + parts), ("The method has two limits. (i) The bound holds for fixed k (as printed). (ii) A large variance breaks the recovery.", "(Reader's note: also as k grows)"))
        self.assertIn("(ii) A large variance breaks the recovery.", record.split_comment(parts)[0])
        aside = "Most pits are small. The spectra are anisotropic below 200 per metre (read from Fig. 4, no uncertainty)."
        self.assertEqual(record.split_comment(aside), ("Most pits are small. The spectra are anisotropic below 200 per metre.", "(read from Fig. 4, no uncertainty)"))
        half = "The depth grows with time. The edge lies higher than in the scalar model; the scalar value is not printed in this paper."
        shifted = "--- quote tex/a.tex\nThe edge is shifted higher than its value in the scalar version of the model.\n--- end quote"
        self.assertEqual(record.split_comment(half, shifted), ("The depth grows with time. The edge lies higher than in the scalar model.", "The scalar value is not printed in this paper."))
        settings = "Set b wins. (a) The full model is highest, e.g. 96.5 at 1%. Ambiguous: which average is meant is not stated. (b) Without the class loss the radar scores are highest: 82.7 at 1%. The roles of the losses are interpretation."
        said, remark = record.split_comment(settings)
        self.assertEqual((said.count("(b) Without the class loss the radar scores are highest: 82.7 at 1%."), remark), (1, "Ambiguous: which average is meant is not stated."))
        noted = "The bound holds. Reader's notes: (i) x is not defined. (ii) y is missing."
        self.assertEqual(record.split_comment(noted), ("The bound holds.", "Reader's notes: (i) x is not defined. (ii) y is missing."))
        # After a remark, a sentence that the quoted passage bears out is the paper's.
        checked = "The critical angles are 77 and 63 deg. Reader check: arccos(1456/6393) gives 76.8 deg. The calibration rock data show no dramatic minima or maxima in the angular domain."
        passage = "--- quote tex/a.tex\nThe data from the calibration rock show neither dramatic minima nor maxima in the measured angular domain.\n--- end quote"
        self.assertIn("The calibration rock data show no dramatic minima or maxima", record.split_comment(checked, passage)[0])
        self.assertEqual(record.split_comment(checked)[0], "The critical angles are 77 and 63 deg.")

    def test_the_reader_is_heard_wherever_it_begins_to_speak(self):
        # "K." ends a sentence, and the round bracket of (0, 1] is closed.
        for text, said, remark in (
            ("The bound depends on K. Reader's note: the printed numerator of (39) is wrong.", "The bound depends on K.", "Reader's note: the printed numerator of (39) is wrong."),
            ("It is largest for every phi in (-pi, pi]. The 'computations' are not shown.", "It is largest for every phi in (-pi, pi].", "The 'computations' are not shown."),
            ("The gain is below 1 (for fixed kappa; Reader's note: also as kappa grows).", "The gain is below 1 (for fixed kappa).", "(Reader's note: also as kappa grows)"),
            ("The cost grows as n log n. Arithmetic check (mine): 3 x 16384 = 49152. That is the printed number.", "The cost grows as n log n.", "Arithmetic check (mine): 3 x 16384 = 49152. That is the printed number."),
            ("The regret is at most 2/c. Defects in the printed proof: (1) it ends with 1/c. (2) The factor 4 is lost.", "The regret is at most 2/c.", "Defects in the printed proof: (1) it ends with 1/c. (2) The factor 4 is lost."),
            ("The claims stand in Table 2. The printed claims are: (a) |k| = 1; (b) the maximum is not circular.", "The claims stand in Table 2. The printed claims are: (a) |k| = 1; (b) the maximum is not circular.", ""),
        ):
            self.assertEqual(record.split_comment(text), (said, remark))

    def test_what_the_paper_says_of_itself_stays_in_the_claim(self):
        for text, said, remark in (
            ("The model beats every baseline. Caveats reported: a fourth seed reaches only .121.", "The model beats every baseline. Caveats reported: a fourth seed reaches only .121.", ""),
            ("The bar labels give 0.32 and 0.24. The caption's reading: the skewness gives similar results.", "The bar labels give 0.32 and 0.24. The caption's reading: the skewness gives similar results.", ""),
            ("The mean is 9.01 on F4. This is said to agree with the values of ref. [3]; those values are not printed.", "The mean is 9.01 on F4. This is said to agree with the values of ref. [3].", "Those values are not printed."),
            ("The policy never fixates the centre. The paper says the l2 and l3 maps are rotations of it, while the other maps are not shown.", "The policy never fixates the centre. The paper says the l2 and l3 maps are rotations of it.", "The other maps are not shown."),
            ("The power is 30.9%. Averages over 100 repetitions; no standard errors.", "The power is 30.9%. Averages over 100 repetitions.", "No standard errors."),
            ("The peaks appear in C. It is thus a measure of the statistics of S. Curve values only in the figure.", "The peaks appear in C. It is thus a measure of the statistics of S.", "Curve values only in the figure."),
            # After a remark the paper speaks for one sentence, and the reader goes on.
            ("The SNR is 0.9. The mapping to Fig. 8 is ambiguous: seven lines are drawn. The paper also states that the total time does not depend on the number of frames. The arithmetic is odd.",
             "The SNR is 0.9. The paper also states that the total time does not depend on the number of frames.", "The mapping to Fig. 8 is ambiguous: seven lines are drawn. The arithmetic is odd."),
            # A discrepancy stays whole, and what the reader says about the wording is the reader's.
            ("It beats the oracle. The text says the panels have p = 0.99 while the caption prints 0.75 for them (typo in one of the two).", "It beats the oracle.",
             "The text says the panels have p = 0.99 while the caption prints 0.75 for them (typo in one of the two)."),
            ("It beats the oracle. The paper states this without proof; the constant is not given.", "It beats the oracle.", "The paper states this without proof. The constant is not given."),
        ):
            self.assertEqual(record.split_comment(text), (said, remark))

    def test_a_judgement_of_the_reader_is_no_claim_of_the_paper(self):
        printed = "The paper prints S = 2x. The stated scrambling does not preserve the second moment."
        self.assertEqual(record.split_comment(printed), ("The paper prints S = 2x.", "The stated scrambling does not preserve the second moment."))
        asserted = "Asserted without proof. If the margin grows, the bound becomes a rate."
        self.assertEqual(record.split_comment(asserted), ("If the margin grows, the bound becomes a rate.", "Asserted without proof."))
        copied = "The row prints 0.876 as the mean. Either its entries were copied from the row above or the mean is wrong; the paper does not say which."
        self.assertEqual(record.split_comment(copied), ("The row prints 0.876 as the mean.", "Either its entries were copied from the row above or the mean is wrong. The paper does not say which."))
        beyond = "The model falls behind the baseline. The paper concludes that it is 'not competitive' - a conclusion beyond the exclusion times (no uncertainty on the order)."
        self.assertEqual(record.split_comment(beyond), ("The model falls behind the baseline. The paper concludes that it is 'not competitive'.", "A conclusion beyond the exclusion times. (no uncertainty on the order)"))
        mine = "The table prints both errors. The first exceeds the second in every row, by 7.9 to 16.8 (my arithmetic)."
        self.assertEqual(record.split_comment(mine), ("The table prints both errors.", "The first exceeds the second in every row, by 7.9 to 16.8 (my arithmetic)."))
        reported = "Model G is less accurate. The paper attributes this to the attention module; this explanation is not tested."
        self.assertEqual(record.split_comment(reported), ("Model G is less accurate. The paper attributes this to the attention module.", "This explanation is not tested."))

    def test_the_licence_decides_how_much_is_quoted(self):
        source = f"--- quote tex/a.tex\n{THEOREM}\n--- end quote"
        whole = record.own_words(source, "Regret is at most 2x", record.reuse(BY))
        self.assertTrue(whole["whole"])
        self.assertEqual(whole["text"], "Bound. \nLet $x>0$. Then regret is at most $2x$.\nA later remark.".replace(". \n", ".\n"))
        one = record.own_words(source, "Regret is at most 2x", record.reuse("http://arxiv.org/licenses/nonexclusive-distrib/1.0/"))
        self.assertEqual((one["text"], one["whole"], one["licence"]), ("Then regret is at most $2x$.", False, None))
        # A record can quote the condition first, or a sentence that only leads to the claim.
        said = lambda *quotes: record.own_words("".join(f"--- quote a.tex\n{q}\n--- end quote\n" for q in quotes), "The supremum of the ratio equals its limit when psi is convex", record.reuse(BY))["text"]
        self.assertEqual(said("Suppose $psi$ is convex.", "The supremum of the ratio equals its limit."), "Suppose $psi$ is convex.\nThe supremum of the ratio equals its limit.")
        self.assertEqual(said("Refer to Figure 3 for details.", "The supremum of the ratio equals its limit."), "The supremum of the ratio equals its limit.")
        self.assertEqual(said("The supremum equals its limit.", "The ratio of the two is studied by others."), "The supremum equals its limit.")
        # The length and the hash say which words were quoted, whatever the licence lets Atlas print.
        even = " ".join(THEOREM.split()).encode()
        self.assertEqual(record.quoted(source + "\n--- quote tex/b.tex\n\n--- end quote"), [{"file": "tex/a.tex", "bytes": len(even), "sha256": hashlib.sha256(even).hexdigest()}])

    def test_a_newer_version_is_searched_for_each_recorded_passage(self):
        import io
        import tarfile

        with tempfile.TemporaryDirectory() as tmp:
            held = []
            for n, quote in ((1, THEOREM), (2, "A sentence the authors removed.")):
                path = Path(tmp) / f"c{n:03d}.txt"
                path.write_text(f"id: c{n:03d}\n--- quote tex/a.tex\n{quote}\n--- end quote\n")
                held.append(dict(id=f"c{n:03d}", file=str(path)))
            packed = io.BytesIO()
            with tarfile.open(fileobj=packed, mode="w:gz") as archive:
                data = ("New text.\n" + THEOREM.replace("  Let", "\tLet").replace("$2x$.", "$2x$. % checked")).encode()
                info = tarfile.TarInfo("main.tex")
                info.size = len(data)
                archive.addfile(info, io.BytesIO(data))
            text = record.source_text(packed.getvalue())
            self.assertEqual(record.unchanged_passages(held, text), ["c001"])
        self.assertIsNone(record.source_text(b"%PDF-1.7 only a PDF"))

    def test_numbered_results(self):
        self.assertEqual(record.numbered("Theorems 4.1 and 4.2, eqs. (3.8)–(3.10), Table II"),
                         {("theorem", "4.1"), ("theorem", "4.2"), ("equation", "3.8"), ("equation", "3.9"), ("equation", "3.10"), ("table", "II")})


class Projection(unittest.TestCase):
    def project(self, claims, results=(), errors=(), extra=None, titles=None, refresh=None):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            base = root / "aether2/records/2606.27014"
            index = {"claims": [], "results": []}
            for kind, rows in (("claims", claims), ("results", results)):
                for r in rows:
                    r = dict(r)
                    quote = r.pop("quote", None)
                    path = base / kind / (r["id"] + ".txt")
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text("\n".join(f"{k}: {v}" for k, v in r.items()) + (f"\n--- quote tex/a.tex\n{quote}\n--- end quote\n" if quote else "\n"))
                    index[kind].append({**r, "file": str(path)})
            for name, text in (extra or {}).items():
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                (root / name).write_text(text)

            def git(*args):
                return subprocess.check_output(["git", "-C", tmp, "-c", "user.name=t", "-c", "user.email=t@t", *args], text=True).strip()

            git("init", "-q")
            git("add", "-A")
            git("commit", "-q", "-m", "records")
            objects = {}

            def store(value):
                key = corpus.packed(value)[0]
                objects[key] = value
                return key

            manifest = corpus.project(root, git("rev-parse", "HEAD"), {"2606.27014": index}, store, titles, errors=errors, refresh=refresh)
        group = manifest["groups"][0]
        return manifest, group, {r["key"]: r for _, part, _ in group["parts"] for r in objects[part]}, objects

    def test_a_publishing_run_has_the_paper_details_before_it_compares_versions(self):
        now = corpus.today()
        known = dict(title="T", authors=["A"], latest="2606.27014v3", source_checked=now, compared="2606.27014v3", unchanged=[])
        _, group, _, _ = self.project([claim(1, "Bound A.")], titles={"2606.27014v2": known}, refresh=(now, 0))
        self.assertEqual(group["latest"], "2606.27014v3")
        self.assertEqual(group["unchanged"], [], "that no passage stands in the newer version is itself a finding")

    def test_the_look_at_newer_versions_ends_when_its_time_is_up(self):
        asked, found = [], {f"2606.2701{n}v1": dict(latest=f"2606.2701{n}v2") for n in range(3)}
        with mock.patch.object(corpus, "arxiv", lambda path: asked.append(path) or b""):
            after = corpus.compare_versions(dict(found), dict.fromkeys(found, []), -1)
        self.assertEqual((asked, after), ([], found), "they are looked at in the next run")

    def test_a_claim_outlives_a_replaced_premise_and_its_old_checks_do_not(self):
        claims = [claim(1, "Premise.", withdrawal="superseded by 2606.27014/claims/c002"), claim(2, "A different premise.", supersedes="c001"),
                  claim(3, "Theorem.", depends_on="2606.27014v2/claims/c001", withdrawal="requires 2606.27014/claims/c001 (superseded by 2606.27014/claims/c002)")]
        checks = [dict(id="p001", paper="2606.27014v2", claim="c003", type="proof",
                       withdrawal="requires 2606.27014/claims/c003 (requires 2606.27014/claims/c001 (superseded by 2606.27014/claims/c002))")]
        _, group, rows, objects = self.project(claims, checks)
        self.assertNotIn("withdrawal", rows["claims/c003"]["fields"])
        self.assertEqual(objects[group["links"]], [{"state": "recorded", "kind": "requires", "from": ["2606.27014", ["claims/c003"]],
                                                    "to": ["2606.27014", ["claims/c002"]], "replaces": {"claims/c002": "claims/c001"}}])
        self.assertIn("withdrawal", rows["claims/c001"]["fields"])
        self.assertEqual(group["withdrawn_claims"], 1)
        self.assertNotIn("withdrawal", rows["results/p001"]["fields"], "the claim's own text did not change")
        checks[0]["depends_on"] = "2606.27014v2/claims/c001"
        self.assertIn("withdrawal", self.project(claims, checks)[2]["results/p001"]["fields"], "this check used the replaced premise itself")

    def test_three_values_of_one_table_become_one_claim(self):
        cells = [claim(n, f"Accuracy is 0.9{n}.", location=f"Table 2, row {n}", quantity="accuracy") for n in (1, 2, 3)]
        _, group, rows, _ = self.project([*cells, claim(4, "The authors conclude that 3 rows suffice.", location="Table 2", quantity="accuracy")])
        self.assertEqual(rows["claims/table-2"]["cells"], ["claims/c001", "claims/c002", "claims/c003"])
        self.assertEqual(rows["claims/c001"]["part_of"], "claims/table-2")
        self.assertNotIn("part_of", rows["claims/c004"])
        self.assertEqual((group["values"], group["counts"]["claim"]), (3, 5))

    def test_every_error_says_how_it_was_tied_to_its_claims(self):
        claims = [claim(1, "Bound A.", location="Theorem 4.1"), claim(2, "Bound B.", location="Theorem 4.1"), claim(3, "Old.", withdrawal="superseded by 2606.27014/claims/c004"),
                  claim(4, "New.", supersedes="c003")]
        error = lambda n, **more: dict(id=f"M-{n:010x}", kind="error", paper="2606.27014v2", headline="Wrong", severity="main result", result="Theorem 4.1", checks=[], **more)
        extra = {"aether2/error_claims.tsv": f"error\tpaper\tclaims\nM-{1:010x}\t2606.27014\tc003\nM-{2:010x}\t2606.27014\t-\n",
                 f"aether2/error_details/M-{1:010x}.txt": f"id: M-{1:010x}\nfails_at: Equation (2).\ncorrected_by: claims/c001\n"}
        manifest, _, rows, objects = self.project(claims, [dict(id="g001", paper="2606.27014v2", claim="c002", type="proof", reason="No proof.")],
            [error(1), error(2), error(3), error(4, records=["results/g001"]), dict(id="M-d", kind="discovery", paper="2606.27014v2", headline="New")], extra)
        tied = {k[-1]: [(c["key"], c["basis"]) for c in r["claims"]] for k, r in rows.items() if k.startswith("errors/")}
        self.assertEqual(tied, {"1": [("claims/c004", "read")], "2": [], "3": [("claims/c001", "number"), ("claims/c002", "number")], "4": [("claims/c002", "named")]})
        self.assertEqual(rows["errors/M-" + f"{1:010x}"]["detail"]["fails_at"], "Equation (2).")
        self.assertIn(("corrected statement recorded", "claims/c001"), [(e["event"], e.get("key")) for e in rows["claims/c004"]["history"]])
        self.assertEqual(len(objects[manifest["errors"]]), 5)
        find = objects[manifest["find"]]
        shard = objects[find["shards"][corpus.digest(b"4.1")[:2]]]
        self.assertEqual(shard["4.1"][0], 0, "errors come first in the search")
        with self.assertRaisesRegex(ValueError, "names claims/c099"):
            self.project(claims, errors=[error(1)], extra={f"aether2/error_details/M-{1:010x}.txt": f"id: M-{1:010x}\ncorrected_by: claims/c099\n"})
        with self.assertRaisesRegex(ValueError, "verdict"):
            self.project(claims, errors=[error(1)], extra={f"aether2/error_details/M-{1:010x}.txt": f"id: M-{1:010x}\nverdict: false\n"})

    def test_the_readers_instructions_are_published_with_the_version_each_paper_was_read_under(self):
        import json

        older, commit = "a" * 64, "b" * 40
        said = corpus.digest(b"Read the whole paper.\nQuote exactly.")
        sets = {"paper-reading": dict(title="Read a whole paper", stage="reader", parts=["aether/READER_PROMPT.md", "skill.md"],
                                      versions=[dict(version=1, date="2026-12-02", sha256=older, changed="First version.", commits=[commit]), dict(version=2, date="2026-12-24", sha256=said, changed="Asks for exact words.")])}
        run = dict(set="paper-reading", sha256=said, model="m-1", effort="high", date="2026-12-27", faults=8, found=7, sound=4, passed=4, missed=["r3"], file="raw.jsonl")
        extra = {"referee/instructions.json": json.dumps(sets), "referee/instruction_runs.json": json.dumps([run]), "aether/READER_PROMPT.md": "Read the whole paper.\n\n", "skill.md": "Quote exactly.\n",
                 "aether2/records/2606.27014/harness.txt": f"reader {commit}\nreferee {commit}\n"}
        manifest, group, _, objects = self.project([claim(1, "Bound A.")], extra=extra)
        [text] = objects[manifest["instructions"]]
        self.assertEqual((text["id"], text["title"], text["text"], text["versions"][-1]["sha256"]), ("paper-reading", "Read a whole paper", "Read the whole paper.\nQuote exactly.", said))
        self.assertEqual(objects[manifest["measured"]], [{k: v for k, v in run.items() if k not in ("missed", "file")}], "which case was missed stays private")
        self.assertEqual(group["read_under"], {"reader": dict(set="paper-reading", sha256=older)})
        extra["aether2/records/2606.27014/harness.txt"] = f"reader {'c' * 40} claude claude-opus-5-6 {said}\n"
        self.assertEqual(self.project([claim(1, "Bound A.")], extra=extra)[1]["read_under"], {"reader": dict(set="paper-reading", sha256=said, model="claude-opus-5-6")})
        plain = self.project([claim(1, "Bound A.")])
        self.assertEqual([plain[3][plain[0][k]] for k in ("instructions", "measured")] + [plain[1].get("read_under")], [[], [], None])

    def test_a_new_error_or_an_old_look_at_the_paper_publishes_again(self):
        errors, now = [dict(id="M-1")], corpus.today()
        none, one = corpus.NOTHING_ACCEPTED, dict(answers=[dict(revision="a")], refuted=[], disputed=[], letters={})
        head = dict(commit="c", exporter="e", errors=corpus.packed(errors)[0], accepted=corpus.accepted_pages(none, lambda o: corpus.packed(o)[0]))
        seen = {"2606.27014v2": dict(source_checked=now)}
        self.assertTrue(corpus.unchanged(head, "c", "e", errors, seen, none))
        self.assertFalse(corpus.unchanged(head, "c", "e", [*errors, dict(id="M-2")], seen, none))
        self.assertFalse(corpus.unchanged(head, "c", "e", errors, seen, one), "a newly accepted answer is published")
        self.assertFalse(corpus.unchanged(head, "c", "e", errors, {"2606.27014v2": dict(source_checked="2026-01-01")}, none))
        self.assertEqual(gzip.decompress(corpus.packed(errors)[1]), b'[{"id":"M-1"}]')


if __name__ == "__main__":
    unittest.main()
