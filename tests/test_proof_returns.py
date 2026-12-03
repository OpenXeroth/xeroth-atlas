import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from uuid import uuid4

from scripts.sync_proof_returns import historical_targets


class CaptainReturns(unittest.TestCase):
    def test_mission_without_paper_register_uses_its_published_collection(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            directory = root / "lean-agent/captain/missions/m1"
            proof = directory / "proofs/example"
            proof.mkdir(parents=True)
            proposal_id, theorem_id = str(uuid4()), str(uuid4())
            (directory / "description.md").write_text("Mission description.")
            (directory / "proposal.json").write_text(json.dumps({"proposal": proposal_id}))
            solution = b"theorem example1 : True := trivial"
            (proof / "Solution.lean").write_bytes(solution)
            receipt = {"theorem": "example1", "theorem_id": theorem_id, "mathlib": "example",
                       "solution_sha256": hashlib.sha256(solution).hexdigest()}
            (proof / "receipt.json").write_text(json.dumps(receipt))
            receipts, proposals, _ = historical_targets(root, None)
            self.assertEqual(proposals, [(proposal_id, {
                "group": "captain-m1", "record": "lean-agent/captain/missions/m1/description.md",
            })])
            self.assertEqual(receipts, [("example1", theorem_id, "example", {
                "group": "captain-m1", "record": "lean-agent/captain/missions/m1/proofs/example/receipt.json",
            })])
