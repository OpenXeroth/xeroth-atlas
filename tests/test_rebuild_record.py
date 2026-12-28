import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "scripts/rebuild_record.sh"


class RebuildRecord(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)
        stub = self.path / "uv"
        stub.write_text("""#!/bin/sh
echo "$*"
case "$*" in *" $FAIL "*) exit 3;; esac
""")
        stub.chmod(0o755)

    def invoke(self, *args, fail="nothing"):
        return subprocess.run([SCRIPT, "new copy", *args], cwd=self.path, capture_output=True,
                              text=True, env=dict(os.environ, PATH=f"{self.path}:{os.environ['PATH']}", FAIL=fail))

    def test_only_waiting_by_default_and_never_overwrite(self):
        run = self.invoke()
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn("rerun proofs --waiting --copy", run.stdout)
        self.assertNotEqual(self.invoke().returncode, 0)

    def test_all_includes_previously_checked_proofs(self):
        self.assertEqual(self.invoke("--typo").returncode, 2)
        run = self.invoke("--every-proof")
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn("rerun proofs --copy", run.stdout)
        self.assertNotIn("--waiting", run.stdout)

    def test_failed_reconstruction_stops_before_any_replay(self):
        run = self.invoke(fail="scripts/verify_archive.py")
        self.assertNotEqual(run.returncode, 0)
        self.assertNotIn("rerun", run.stdout)

    def test_check_failure_survives_tee_and_later_success(self):
        run = self.invoke(fail="calculation")
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("rerun quotations 2009.02824", run.stdout)
        self.assertIn("rerun proof --copy", run.stdout)
        self.assertIn("rerun proofs --waiting", (self.path / "new copy/proofs.jsonl").read_text())
