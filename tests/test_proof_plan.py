import copy
import json
import sqlite3
import unittest
from pathlib import Path

from atlas.proof_plan import outstanding_plans, verify_plan_completion
from atlas.records import canonical

ROOT = Path(__file__).parents[1]


class DividedProof(unittest.TestCase):
    """The releases that the site wrote for a divided proof, without any certificate (site/proof-plan.test.mjs)."""

    def setUp(self):
        self.releases = json.loads((ROOT / "tests/fixtures/divided-proof.json").read_text())
        self.db = sqlite3.connect(":memory:")
        self.db.executescript((ROOT / "migrations/public.sql").read_text())
        for r in self.releases[:-1]:
            self.db.execute("INSERT INTO publications(id,payload,archived) VALUES(?,?,1)", (r["release_id"], json.dumps(r["event"])))
            seq = self.db.execute("SELECT max(seq) FROM publications").fetchone()[0]
            for x in r["records"]:
                self.db.execute("INSERT INTO revisions VALUES(?,?,?,?,?,'{}',?)", (x["id"], x["revision"], x["kind"], "", canonical(x).decode(), seq))
        self.last = self.releases[-1]
        self.store = {f"releases/{r['release_id']}/manifest.json": canonical(r) for r in self.releases}
        self.completed = [r for r in self.last["records"] if "completed_proof_plan" in r["content"]]

    def check(self, record, release=None):
        release = release or self.last
        verify_plan_completion(self.db, record, None, release, release["records"], self.store)

    def test_the_archive_reads_a_completed_division_from_the_evidence_of_each_acceptance(self):
        self.assertEqual(len(self.completed), 2)
        for record in self.completed:
            self.check(record)
        task = self.last["records"][0]["content"]["milestone"]["pack"]["body"]
        self.assertEqual(outstanding_plans(self.db, task), {(r["content"]["completed_proof_plan"]["plan"]["id"], r["content"]["completed_proof_plan"]["plan"]["revision"]) for r in self.completed})

    def test_a_changed_lemma_or_an_unreviewed_proof_is_refused(self):
        record = copy.deepcopy(self.completed[0])
        record["content"]["completed_proof_plan"]["lemmas"][0]["revision"] = "f" * 64
        with self.assertRaisesRegex(ValueError, "lacks an earlier accepted lemma"):
            self.check(record)
        release = copy.deepcopy(self.last)
        release["event"].pop("uncertified_review")
        with self.assertRaisesRegex(ValueError, "separate acceptances"):
            self.check(self.completed[0], release)
        lemma = copy.deepcopy(self.releases[3])
        lemma["event"]["uncertified_review"]["result"]["revision"] = "f" * 64
        self.store[f"releases/{lemma['release_id']}/manifest.json"] = canonical(lemma)
        with self.assertRaisesRegex(ValueError, "earlier lemma"):
            self.check(self.completed[0])


if __name__ == "__main__":
    unittest.main()
