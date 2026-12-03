import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from uuid import UUID, uuid4

from scripts import sync_proof_returns as reader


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
            receipts, proposals, _ = reader.historical_targets(root, None)
            self.assertEqual(proposals, [(proposal_id, {
                "group": "captain-m1", "record": "lean-agent/captain/missions/m1/description.md",
            })])
            self.assertEqual(receipts, [("example1", theorem_id, "example", {
                "group": "captain-m1", "record": "lean-agent/captain/missions/m1/proofs/example/receipt.json",
            })])

    def test_frozen_registry_recovers_returns_without_captain_state(self):
        registry = reader.legacy_missions()
        self.assertEqual(len(registry), 140)
        self.assertEqual(len(set(registry.values())), 140)
        self.assertTrue(all(str(UUID(v)) == v for v in [*registry, *registry.values()]))
        proposal, mission = next(iter(registry.items()))
        theorem = str(uuid4())
        upstream = {"visibility": "public", "id": proposal, "mission_id": mission, "env": "env",
                    "items": [{"id": str(uuid4()), "kind": "reference", "theorem_id": theorem,
                               "theorem_name": "example1"}]}
        routes = {
            "/mission-proposals/" + proposal: upstream,
            "/theorems/" + theorem: {"visibility": "public", "theorem_id": theorem, "theorem_name": "example1",
                                      "mathlib_rev": "env", "status": "Open"},
            "/theorems/" + theorem + "/submissions?status=ACCEPTED,SKETCH_ACCEPTED&limit=100&offset=0":
                {"submissions": [], "total": 0},
        }
        p2m = Mock()
        p2m.call.side_effect = lambda path: (200, routes[path])
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "lean-agent/captain/missions").mkdir(parents=True)
            with patch.dict("sys.modules", {"p2m": p2m, "dependencies": Mock(index=lambda root: {})}), \
                 patch.object(reader, "legacy_missions", return_value={proposal: mission}), patch("sys.path", []):
                feed = reader.collect(root, "source-revision", {}, captain=None)
                self.assertEqual([(r["id"], r["missions"]) for r in feed["rows"]], [(theorem, [mission])])
                upstream["mission_id"] = str(uuid4())
                with self.assertRaisesRegex(ValueError, "identity changed"):
                    reader.collect(root, "source-revision", {}, captain=None)
