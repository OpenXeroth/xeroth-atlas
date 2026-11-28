from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import json
import unittest
from unittest.mock import patch
from atlas.prove2me import prepare
from atlas.records import canonical, digest


class OwnerIntent(unittest.TestCase):
    def test_only_one_create_after_lost_response(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            package = {
                "captain": "contributor",
                "backlink": "https://atlas.xeroth.ai/questions/test",
                "handoff": ["Review the draft"],
            }
            (root / "package").write_text(
                json.dumps({**package, "package_sha256": digest(canonical(package))})
            )
            meta = dict(
                name="Bounded gains",
                description="Review the exact finite bound",
                mission_type="OpenProblem",
                field_ids=[],
                env="a" * 40,
                target_name="Atlas.bound",
                steward=None,
            )
            (root / "proposal").write_text(json.dumps(meta))
            args = SimpleNamespace(
                package=root / "package",
                proposal=root / "proposal",
                ledger=root / "private.sqlite",
                write=True,
                reconcile=None,
            )
            creates = []
            pid = "00000000-0000-4000-8000-000000000001"

            def stub(path, token=None, data=None):
                if path == "/agent/refresh":
                    return {"access_token": "local fixture"}
                if path.startswith("/theorems?"):
                    return {"theorems": []}
                if path == "/mission-proposals":
                    creates.append(data)
                    raise TimeoutError()
                if path == "/mission-proposals/" + pid:
                    return {"id": pid, **creates[0]}
                raise AssertionError(path)

            with patch.dict("os.environ", {"PROVE2ME_API_KEY": "fixture"}):
                with self.assertRaises(TimeoutError):
                    prepare(args, stub)
                with self.assertRaisesRegex(ValueError, "Reconcile"):
                    prepare(args, stub)
                args.reconcile = pid
                self.assertEqual(pid, prepare(args, stub)["proposal_id"])
                args.reconcile = None
                self.assertEqual(pid, prepare(args, stub)["proposal_id"])
                self.assertEqual(1, len(creates))
