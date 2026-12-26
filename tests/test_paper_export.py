"""The paper collections publish the programs, proofs and outputs behind each result."""

import contextlib
import gzip
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import sync_aether as corpus  # noqa: E402

PROOF = "theorem t : 1 + 1 = 2 := rfl\n"
SUBMISSION = "b58ea9a9-be66-476d-bfb4-bd4e6a752043"


class PaperExport(unittest.TestCase):
    def project(self, files, checked={"id": "o001", "claim": "c001", "code": "o001.py"}):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            base = root / "aether2/records/cond-mat_0408414"
            claim, result = base / "claims/c001.txt", base / f"results/{checked['id']}.txt"
            files = {
                claim: "A claim",
                result: "A result",
                **{base / name: text for name, text in files.items()},
            }
            for path, text in files.items():
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text)

            def git(*args):
                return subprocess.check_output(
                    ["git", "-C", tmp, "-c", "user.name=t", "-c", "user.email=t@t"]
                    + list(args),
                    text=True,
                ).strip()

            git("init", "-q")
            git("add", "-A")
            git("commit", "-q", "-m", "records")
            objects = {}

            def store(value):
                data = gzip.compress(corpus.encode(value), mtime=0)
                objects[corpus.digest(data)] = value
                return corpus.digest(data)

            index = {
                "cond-mat_0408414": {
                    "claims": [
                        {"id": "c001", "file": claim, "paper": "cond-mat_0408414v2"}
                    ],
                    "results": [{"file": result, **checked}],
                }
            }
            manifest = corpus.project(root, git("rev-parse", "HEAD"), index, store)
        group = manifest["groups"][0]
        rows = {r["key"]: r for _, part, _ in group["parts"] for r in objects[part]}

        def text(key):
            held = rows[key]["file"]
            self.assertIn(held["object"], group["files"])
            return objects[held["object"]][key]

        return group, rows, text

    def test_programs_proofs_and_outputs_are_readable(self):
        receipt = {
            "submission_id": SUBMISSION,
            "contributor": "Secousses",
            "solution_sha256": corpus.digest(PROOF.encode()),
        }
        program = "import csv, pathlib\n# ballistic light, 'attack' on a test\nprint(open('t.csv').read())\n"
        group, rows, text = self.project(
            {
                "results/o001.py": program,
                "results/o001.check": "ratio 1.02\nr: NOT REPRODUCED",
                "lean/Def_Basic.lean": "def a := 1\n",
                "replay/p001/x/Solution.lean": PROOF,
                "replay/p001/x/receipt.json": json.dumps(receipt),
            }
        )
        self.assertEqual(group["paper_version"], "cond-mat/0408414v2")
        self.assertEqual(text("results/o001.py"), program)
        self.assertEqual(rows["results/o001.py"]["results"], ["results/o001"])
        self.assertEqual(
            rows["results/o001.check"]["check_output"], "ratio 1.02\nr: NOT REPRODUCED"
        )
        self.assertEqual(text("lean/Def_Basic.lean"), "def a := 1\n")
        self.assertNotIn("author", rows["lean/Def_Basic.lean"]["file"])
        proof = rows["replay/p001/x/Solution.lean"]
        self.assertEqual(text("replay/p001/x/Solution.lean"), PROOF)
        self.assertEqual(proof["file"]["author"], "Secousses")
        self.assertEqual(
            proof["upstream"]["url"], "https://prove2.me/submissions/" + SUBMISSION
        )

    def test_a_proof_says_which_checkers_accepted_it(self):
        receipt = {"theorem": "A.b", "solution_sha256": corpus.digest(PROOF.encode())}
        report = {
            "schema": "aether.proof-checkers/2",
            "theorem": "A.b",
            "solution_sha256": receipt["solution_sha256"],
            "kernels": ["Lean", "Nanoda"],
            "judge": "Lean (version 4.35.0)",
            "challenge_export_sha256": "1" * 64,
            "solution_export_sha256": "2" * 64,
            "checked_at": "2026-12-25",
        }
        proved = {"id": "p001", "claim": "c001", "type": "proof", "theorem": "A.b", "replay_bundle": "replay/p001/x"}

        def bundle(report, result=proved):
            return self.project(
                {
                    "replay/p001/x/Solution.lean": PROOF,
                    "replay/p001/x/receipt.json": json.dumps(receipt),
                    "replay/p001/x/checkers.json": json.dumps(report),
                },
                result,
            )[1]

        rows = bundle(report)
        self.assertEqual(rows["results/p001"]["checked_by"], {"kernels": ["Lean", "Nanoda"], "checked_at": "2026-12-25"})
        self.assertIn({"label": "proof replay", "key": "replay/p001/x/checkers.json"}, rows["results/p001"]["evidence"])
        page = rows["replay/p001/x/checkers.json"]
        self.assertEqual((page["kind"], page["title"], page["fields"]["kernels"]), ("proof checkers", "A.b", "Lean and Nanoda"))
        self.assertNotIn("checked_by", bundle(report, {**proved, "withdrawal": "The statement was wrong."})["results/p001"])
        for change in ({"solution_sha256": "0" * 64}, {"theorem": "A.c"}, {"kernels": ["Lean"]}, {"challenge_export_sha256": "0"}, {"schema": "aether.proof-checkers/1"}):
            with self.assertRaises(ValueError):
                bundle({**report, **change})

    def test_folders_of_the_machine_are_left_out(self):
        program = "T = open('/mnt/data/work/aether/aether2/queue/1/main.tex').read()\n"
        _, rows, text = self.project(
            {
                "results/o001.py": program,
                "results/o001.check": "read /mnt/data/work/aether-b2/harness/aether/queue/1: found",
                "lean/Def_Basic.lean": "-- /mnt/data/work/lean\ndef a := 1\n",
            }
        )
        self.assertEqual(
            text("results/o001.py"), "T = open('aether2/queue/1/main.tex').read()\n"
        )
        held = rows["results/o001.py"]["file"]
        self.assertEqual(held["original_sha256"], corpus.digest(program.encode()))
        self.assertEqual(
            held["sha256"], corpus.digest(text("results/o001.py").encode())
        )
        self.assertEqual(
            rows["results/o001.check"]["check_output"], "read aether/queue/1: found"
        )
        self.assertIn("/mnt/data/work/lean", text("lean/Def_Basic.lean"))
        self.assertNotIn("original_sha256", rows["lean/Def_Basic.lean"]["file"])

    def test_what_is_not_published_says_why(self):
        _, rows, _ = self.project(
            {
                "results/sources/paper.tex": "The authors' text",
                "results/inputs/table.py": "third_party = 1",
                "results/a.py": "name = 'pathogen culture'",
                "results/b.check": "",
            }
        )
        for key, reason in {
            "results/sources/paper.tex": "paper's own source",
            "results/inputs/table.py": "paper's own source",
            "results/a.py": "keeps private",
            "results/b.check": "empty",
        }.items():
            self.assertIn(reason, rows[key]["withheld"])
            self.assertFalse({"file", "check_output"} & rows[key].keys(), key)

    def test_papers_that_arxiv_does_not_send_never_hold_up_the_others(self):
        papers = {f"2601.0000{i}v1": {"latest": f"2601.0000{i}v2"} for i in range(6)}
        clock, asked = [0], []

        def arxiv(path):
            asked.append(path)
            clock[0] += 60
            raise OSError("no answer")

        with (
            mock.patch.object(corpus, "arxiv", arxiv),
            mock.patch("time.monotonic", lambda: clock[0]),
            contextlib.redirect_stdout(io.StringIO()),
        ):
            for run in range(6):
                before = len(asked)
                with mock.patch("time.time", lambda: 1800 * run):
                    corpus.compare_versions(papers, dict.fromkeys(papers, []), 100)
                self.assertEqual(len(asked) - before, 2, "the time allowed is up")
        self.assertEqual(set(asked), {"e-print/" + v["latest"] for v in papers.values()})

    def test_a_published_object_is_asked_for_again(self):
        answers = [OSError("reset"), OSError("reset"), io.BytesIO(gzip.compress(b'{"a": 1}'))]
        with mock.patch.object(corpus, "urlopen", side_effect=answers), mock.patch("time.sleep"):
            self.assertEqual(corpus.published("0" * 64), {"a": 1})


if __name__ == "__main__":
    unittest.main()
