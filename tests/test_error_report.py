import copy
import json
import sqlite3
import unittest
from pathlib import Path

from atlas.error_report import verify_error_report
from atlas.records import canonical, digest, validate

ROOT = Path(__file__).parents[1]


class LeanCounterexample(unittest.TestCase):
    """A report that the site accepted with a counterexample checked in Lean (site/connector-oauth.test.mjs)."""

    def setUp(self):
        self.case = json.loads((ROOT / "tests/fixtures/lean-counterexample.json").read_text())
        self.found = next(r for r in self.case["records"] if r["kind"] == "investigation")
        self.decision = next(r for r in self.case["records"] if r["kind"] == "review_decision")

    def check(self, change=lambda result, round_, evidence: None):
        result, round_, evidence = copy.deepcopy((self.found["content"], self.decision["content"]["referee_round"], self.case["evidence"]))
        change(result, round_, evidence)
        report = result["error_report"]
        report["sha256"] = evidence["error_report_sha256"] = digest(canonical({k: v for k, v in report.items() if k != "sha256"}))
        for review in round_["error_reviews"]:
            review["sha256"] = report["sha256"]
        round_["kernel_replay"]["error_report"] = report["sha256"]
        verify_error_report(sqlite3.connect(":memory:"), result, round_, evidence, [self.case["target"]], {})

    def test_the_archive_accepts_the_report_with_its_checked_proof(self):
        validate(self.found)
        validate(self.decision)
        self.check()

    def test_the_proof_must_be_of_the_reported_statement_and_both_reviewers_must_compare_it(self):
        def other_statement(result, round_, evidence):
            fixed = result["error_report"]["counterexample"]
            fixed["source"] = fixed["source"].replace("n = 1", "n = 2")
            fixed["sha256"] = digest(fixed["source"].encode())

        def unread(result, round_, evidence):
            del round_["error_reviews"][0]["lean"]

        def one_checker(result, round_, evidence):
            round_["kernel_replay"]["checks"][0]["kernels"] = ["Lean"]

        def relabelled(result, round_, evidence):
            result["error_report"]["kind"] = "reasoned_argument"

        for change in (other_statement, unread, one_checker):
            with self.subTest(change.__name__), self.assertRaisesRegex(ValueError, "Lean has not checked"):
                self.check(change)
        with self.assertRaisesRegex(ValueError, "needs its statement"):
            self.check(relabelled)

    def test_a_report_made_under_the_first_instructions_still_reads(self):
        first = json.loads((ROOT / "schemas/error-report-pack-v1.json").read_text())

        def older(result, round_, evidence):
            report = result["error_report"]
            del report["counterexample"]
            report.update(kind="reasoned_argument", pack_sha256=digest(canonical(first)))

        self.check(older)

        def too_new(result, round_, evidence):
            result["error_report"]["pack_sha256"] = digest(canonical(first))

        with self.assertRaisesRegex(ValueError, "Missing quoted scientific field"):
            self.check(too_new)


if __name__ == "__main__":
    unittest.main()
