import copy
import json
import sqlite3
import unittest
from pathlib import Path

from atlas import lean_statement as lean
from atlas.formal_statement import verify_statement
from atlas.records import canonical, digest, validate
from atlas.statement_checks import accepted_by_both, verify_proof, verify_proof_opening
from atlas.target_disproof import verify_disproof

ROOT = Path(__file__).parents[1]
RAN = json.loads((ROOT / "tests/fixtures/lean-statement.json").read_text())["statements"]


class StatementTexts(unittest.TestCase):
    """Statements that the pinned Lean and both checkers have run."""

    def test_the_archive_makes_the_same_texts_as_the_site_and_the_checker(self):
        for key, s in RAN.items():
            with self.subTest(key):
                fixed, check = s["formal_challenge"], s["check"]
                self.assertEqual(lean.read_statement(fixed["source"])[0], fixed["theorem"])
                self.assertEqual(digest(lean.automatic_proof(fixed["source"], fixed["profile"]).encode()), check["candidate_sha256"])
                if "blind" in s:
                    self.assertEqual(lean.blind_text(fixed["source"]), s["blind"])
                    texts = lean.example_files(fixed["source"], fixed["example"])
                    self.assertEqual([digest(t.encode()) for t in texts], [check["worked_instance"][k] for k in ("challenge_sha256", "solution_sha256")])
                if "disproof" in s:
                    texts = lean.disproof_files(fixed["source"], s["disproof"])
                    self.assertEqual([digest(t.encode()) for t in texts], [s["disproof_receipt"][k] for k in ("challenge_sha256", "solution_sha256")])
                if "proof" in s:
                    self.assertTrue(accepted_by_both(s["proof_receipt"], fixed["theorem"], fixed["sha256"], fixed["toolchain_image"]))

    def test_a_statement_that_could_change_its_own_meaning_is_refused(self):
        ok = "theorem T (n : Nat) (h : 2 < n) : 0 < n * n := by sorry\n"
        self.assertEqual(lean.read_statement(ok)[0], "T")
        for bad, why in (("axiom cheat : False\n" + ok, "axiom"), ("#eval 1\n" + ok, "commands"), ("set_option debug.skipKernelTC true\n" + ok, "autoImplicit"),
                         (ok.replace("sorry", "omega"), "exactly one sorry"), (ok + "def after : Nat := 1\n", "end with the theorem"),
                         ("/- open\n" + ok, "does not end"), ("end X\n" + ok, "did not open"), ('notation "x" => 0\n' + ok, "quotation marks")):
            with self.subTest(bad), self.assertRaisesRegex(ValueError, why):
                lean.read_statement(bad)


class AcceptedStatement(unittest.TestCase):
    """What the site published for a step that was stated, reviewed and proved, and for a false statement that fell (site/connector-oauth.test.mjs)."""

    def setUp(self):
        case = json.loads((ROOT / "tests/fixtures/accepted-statement.json").read_text())
        self.db = sqlite3.connect(":memory:")
        self.db.execute("CREATE TABLE revisions(id,revision,kind,seq,body)")
        self.mission = case["mission"]
        self.keep([self.mission], 1)
        self.statement, self.proof, self.false, self.disproof = case["releases"]

    def keep(self, records, seq):
        for r in records:
            self.db.execute("INSERT INTO revisions VALUES(?,?,?,?,?)", (r["id"], r["revision"], r["kind"], seq, canonical(r).decode()))

    def read(self, release, change=lambda result, decision, evidence: None):
        result, decision, evidence = copy.deepcopy((release["records"][0]["content"], release["records"][1]["content"], release["event"]["uncertified_review"]))
        change(result, decision, evidence)
        round_ = decision["referee_round"]
        if "formal_statement" in result:
            verify_proof_opening(round_["proof_opening"], [result["formal_statement"]["target"]])
            verify_statement(self.db, result, round_, evidence)
        elif "target_disproof" in result:
            verify_disproof(self.db, result, round_, evidence)
        else:
            verify_proof(self.db, result, decision)

    def test_the_archive_follows_a_step_from_its_statement_to_its_proof(self):
        for seq, release in enumerate((self.statement, self.proof, self.false, self.disproof), 2):
            for r in release["records"]:
                validate(r)
            self.read(release)
            self.keep(release["records"], seq)
        with self.assertRaisesRegex(ValueError, "still stands"):
            self.read(self.disproof)

    def test_a_statement_needs_its_own_tests_its_reviews_and_the_words_of_the_step(self):
        def other_example(result, decision, evidence):
            result["formal_statement"]["target"]["formal_challenge"]["example"] = "fun h => h 2 (by decide)"

        def one_checker(result, decision, evidence):
            opening = decision["referee_round"]["proof_opening"]
            opening["checks"][0]["worked_instance"]["receipt"]["kernels"] = ["Lean"]
            opening["sha256"] = digest(canonical(opening["checks"]))

        def another_reading(result, decision, evidence):
            opening = decision["referee_round"]["proof_opening"]
            opening["checks"][0]["blind_readback"]["declaration"] += "-- more"
            opening["sha256"] = digest(canonical(opening["checks"]))

        def nobody_compared(result, decision, evidence):
            decision["referee_round"]["fidelity_confirmed"] = False

        def other_words(result, decision, evidence):
            result["formal_statement"]["claim_sha256"] = "0" * 64
            evidence["formal_statement_sha256"] = digest(canonical(result["formal_statement"]))

        for change, why in ((other_example, "worked example"), (one_checker, "both checkers"), (another_reading, "blind reading"), (nobody_compared, "not accepted"), (other_words, "mission step")):
            with self.subTest(change.__name__), self.assertRaisesRegex(ValueError, why):
                self.read(self.statement, change)
        self.read(self.statement)
        with self.assertRaisesRegex(ValueError, "already had an accepted statement"):
            self.read(self.statement)

    def test_only_a_proof_of_the_accepted_statement_is_settled_without_a_reviewer(self):
        with self.assertRaisesRegex(ValueError, "Missing the one earlier decision"):
            self.read(self.proof)
        self.read(self.statement)
        self.keep(self.statement["records"], 2)

        def one_checker(result, decision, evidence):
            decision["referee_round"]["kernel_replay"]["checks"][0]["kernels"] = ["Lean"]

        def other_file(result, decision, evidence):
            result["artifacts"][0]["sha256"] = "0" * 64

        def reviewed(result, decision, evidence):
            decision["basis"] = "second_model"

        def other_text(result, decision, evidence):
            result["milestone"]["pack"]["body"]["fixed_theorem"]["source"] += " "

        for change in (one_checker, other_file, reviewed, other_text):
            with self.subTest(change.__name__), self.assertRaisesRegex(ValueError, "fixed statement"):
                self.read(self.proof, change)
        self.read(self.proof)
        self.db.execute("UPDATE restored_statements SET standing=0")
        with self.assertRaisesRegex(ValueError, "another statement"):
            self.read(self.proof)

    def test_a_disproof_is_of_the_exact_statement_and_two_reviewers_say_what_it_means(self):
        self.read(self.statement)
        self.read(self.false)
        self.keep(self.false["records"], 2)

        def another_statement(result, decision, evidence):
            result["target_disproof"]["counterexample"]["source"] = result["target_disproof"]["counterexample"]["source"].replace("2 * n", "3 * n")

        def one_checker(result, decision, evidence):
            decision["referee_round"]["kernel_replay"]["checks"][0]["kernels"] = ["Lean"]

        def one_meaning(result, decision, evidence):
            del decision["referee_round"]["disproof_reviews"][0]["meaning"]

        for change, why in ((another_statement, "another statement"), (one_checker, "Both checkers"), (one_meaning, "comparison by its reviewers")):
            with self.subTest(change.__name__), self.assertRaisesRegex(ValueError, why):
                self.read(self.disproof, change)
        self.read(self.disproof)


if __name__ == "__main__":
    unittest.main()
