import argparse
from contextlib import redirect_stderr, redirect_stdout
import gzip
import io
import json
import os
from pathlib import Path
import sqlite3
import stat
import tarfile
import tempfile
import unittest
from unittest import mock

from atlas import archive, rerun
from atlas.records import canonical

# A stand-in for Docker. It answers `run` with what the test put beside it, and keeps every call.
DOCKER = """#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
here = Path(os.environ["DOCKER_STUB"])
with open(here / "calls", "a") as calls:
    calls.write(json.dumps(sys.argv[1:]) + "\\n")
if sys.argv[1] == "image":
    if "--format" in sys.argv:
        print("sha256:" + "5" * 64)
    sys.exit(0 if (here / "built").exists() else 1)
if sys.argv[1] == "build":
    (here / "built").touch()
if sys.argv[1] == "run" and (here / "job").exists() and "sh" not in sys.argv:
    job = next(v for v in sys.argv if v.endswith(":/job.json:ro")).split(":")[0]
    (here / "seen.json").write_text(Path(job).read_text())
if sys.argv[1] == "run":
    if (here / "status").exists() and "sh" not in sys.argv and (here / "stops").read_text() in sys.argv:
        sys.stderr.write("Illegal axiom detected")
        sys.exit(int((here / "status").read_text()))
    sys.stdout.buffer.write((here / "output").read_bytes())
"""


class Rerun(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.stub = self.root / "stub"
        self.stub.mkdir()
        docker = self.stub / "docker"
        docker.write_text(DOCKER)
        docker.chmod(docker.stat().st_mode | stat.S_IXUSR)
        change = mock.patch.dict(os.environ, {"PATH": f"{self.stub}:{os.environ['PATH']}", "DOCKER_STUB": str(self.stub)})
        change.start()
        self.addCleanup(change.stop)
        self.files = archive.Local(self.root / "copy/objects")
        self.db = sqlite3.connect(self.root / "copy/public.sqlite")
        self.db.executescript("CREATE TABLE revisions(id,revision,kind,body,seq); CREATE TABLE heads(id,revision);")

    def store(self, data):
        self.files.put(archive.objectkey(archive.digest(data)), data)
        return archive.digest(data)

    def collection(self, value):
        data = gzip.compress(canonical(value), mtime=0)
        self.files.put("collections/aether/" + archive.digest(data) + ".gz", data)
        return archive.digest(data)

    def record(self, key, kind, content, seq):
        self.db.execute("INSERT INTO revisions VALUES(?,?,?,?,?)", (key, "r" + key, kind, json.dumps({"content": content}), seq))
        self.db.execute("INSERT INTO heads VALUES(?,?)", (key, "r" + key))
        self.db.commit()

    def accepted(self, key, seq, printed, keep=True):
        program = self.store(b"print(1.5)\n#" + key.encode())
        output = self.store(printed) if keep else archive.digest(printed)
        self.record(key, "investigation", {"title": "Result " + key, "artifacts": []}, seq)
        self.record("d" + key, "review_decision", {"target": {"id": key, "revision": "r" + key}, "artifacts": [{"sha256": output}] if keep else [],
                    "referee_round": {"calculation_replay": {"checks": [{"file": program, "stdout_sha256": archive.digest(printed), "stdout_bytes": len(printed)}]}}}, seq)

    def ends(self, what, which=None, part="1/1", source=None):
        """The status that the command ends with."""
        given = argparse.Namespace(copy=self.root / "copy", what=what, which=which, part=part, waiting=False, source=source)
        with redirect_stderr(io.StringIO()), redirect_stdout(io.StringIO()):
            return rerun.main(given)

    def test_a_calculation_is_compared_with_what_atlas_got(self):
        (self.stub / "output").write_bytes(b"gap 0.0344\n")
        cases = [("a", b"gap 0.0344\n", True, "identical, byte for byte"), ("b", b"gap 0.034400001\n", True, "same text, 1 numbers differ, the most by a factor of 1 + 2.9e-08"),
                 ("c", b"bound 0.0344\n", True, "different text"), ("d", b"gap 0.0345\n", False, "different, and the record holds only the fingerprint of what Atlas got")]
        for seq, (key, printed, keep, _) in enumerate(cases):
            self.accepted(key, seq, printed, keep)
        copy = rerun.Copy(self.root / "copy")
        said = io.StringIO()
        with redirect_stderr(said):
            for key, _, _, outcome in cases:
                found = rerun.calculation(copy, key)
                self.assertEqual((found["title"], [p["outcome"] for p in found["programs"]]), ("Result " + key, [outcome]))
                self.assertEqual(rerun.status(found), int(key in "cd"), "a check that comes out differently ends with 1")
            self.assertEqual(rerun.calculation(copy)["result"], "d", "without a name the newest is taken")
        self.assertEqual(said.getvalue().count("Building"), 1, "the container is built once")
        ran = [json.loads(c) for c in (self.stub / "calls").read_text().splitlines()]
        self.assertTrue(all(c[c.index("--network") + 1] == "none" for c in ran if c[0] == "run"))
        with self.assertRaisesRegex(ValueError, "no accepted calculation"):
            rerun.calculation(copy, "z")

    def test_quotations_are_found_in_the_paper_by_their_hash(self):
        def quoted(name, text):
            even = " ".join(text.split()).encode()
            return {"file": name, "bytes": len(even), "sha256": archive.digest(even)}
        rows = [{"key": "claims/c001", "kind": "claim", "suffix": "a", "fields": {}, "quoted": [quoted("tex/main.tex", "Then $r \\le B$ for  every é."), quoted("tex/main.tex", "heorem 2 holds")]},
                {"key": "claims/c002", "kind": "claim", "suffix": "b", "fields": {}, "quoted": [quoted("tex/main.tex", "Then $r < B$."), quoted("paper.txt", "A value in the PDF.")]}]
        manifest = self.collection({"groups": [{"slug": "2601.00001", "paper_version": "2601.00001v2", "parts": [["z", self.collection(rows), 2]]}, {"slug": "zenodo-1", "parts": []}]})
        self.files.put("collections/aether/current.json", json.dumps({"snapshot": manifest}).encode())
        copy = rerun.Copy(self.root / "copy")
        packet = self.root / "source.tar.gz"
        with tarfile.open(packet, "w:gz") as out:
            text = "Theorem 2 holds.\nThen $r \\le B$\n  for every é.".encode()
            member = tarfile.TarInfo("./main.tex")
            member.size = len(text)
            out.addfile(member, io.BytesIO(text))
        found = rerun.quotations(copy, "2601.00001", packet)
        self.assertEqual(found, {"paper": "2601.00001v2", "quotations_in_the_paper": 2, "not_in_the_paper": [{"record": "claims/c002", "file": "main.tex"}],
                                 "from_another_file": [{"record": "claims/c002", "file": "paper.txt"}]})
        # arXiv sends a paper of one file without its name.
        single = self.root / "single.gz"
        single.write_bytes(gzip.compress(b"Then $r < B$."))
        self.assertEqual(rerun.quotations(copy, "2601.00001", single)["quotations_in_the_paper"], 1)
        self.assertEqual([self.ends("quotations", "2601.00001", source=s) for s in (packet, single)], [1, 1], "a quotation that is missing is a failure")
        rows[1]["quoted"].pop(0)
        head = self.root / "copy/objects/collections/aether/current.json"
        whole = self.collection({"groups": [{"slug": "2601.00001", "paper_version": "2601.00001v2", "parts": [["z", self.collection(rows), 2]]}]})
        head.write_text(json.dumps({"snapshot": whole}))
        self.assertEqual(self.ends("quotations", "2601.00001", source=packet), 0)
        # A record from before 25 December 2026 holds no fingerprints, so nothing can be looked for.
        for row in rows:
            row.pop("quoted")
        bare = self.collection({"groups": [{"slug": "2601.00001", "paper_version": "2601.00001v2", "parts": [["z", self.collection(rows), 2]]}]})
        head.write_text(json.dumps({"snapshot": bare}))
        with self.assertRaisesRegex(ValueError, "fingerprint of no quotation"):
            rerun.quotations(copy, "2601.00001", packet)
        self.assertEqual(self.ends("quotations", "2601.00001", source=packet), 2)
        head.write_text(json.dumps({"snapshot": manifest}))
        single.write_bytes(b"%PDF-1.5")
        for paper, source, reason in (("2601.00001", single, "only as a PDF"), ("zenodo-1", None, "arXiv does not hold"), ("2601.00002", None, "Name a paper"), (None, None, "Name a paper")):
            with self.assertRaisesRegex(ValueError, reason):
                rerun.quotations(copy, paper, source)

    def test_a_recorded_proof_is_put_together_from_the_published_files(self):
        earlier, later = "theorem solution : A.x := rfl", "import Theorems.Thm_A_b\nimport Definitions.Def_A\ntheorem solution : 1 = 1 := A.b"
        texts = {"replay/p001/u/Solution.lean": earlier, "replay/p002/v/Solution.lean": later, "lean/Def_A.lean": "import Mathlib\ndef x := 1"}
        held = self.collection(texts)
        rows = [{"key": k, "kind": "paper artifact", "suffix": k, "fields": {}, "file": {"object": held, "sha256": archive.digest(t.encode()), "bytes": len(t)}} for k, t in texts.items()]
        for number, theorem, folder in (("p001", "A.b", "replay/p001/u"), ("p002", "A.c", "replay/p002/v")):
            rows += [{"key": "results/" + number, "kind": "proof", "suffix": number, "fields": {"theorem": theorem, "replay_bundle": folder}},
                     {"key": folder + "/receipt.json", "kind": "proof receipt", "suffix": folder, "fields": {"theorem": theorem, "preamble": "import Mathlib\nimport Definitions.Def_A",
                      "statement": f"theorem {theorem[2:]} : 1 = 1 := by sorry"}}]
        rows += [{"key": "results/p003", "kind": "proof", "suffix": "p003", "fields": {"theorem": "A.d", "replay_bundle": "replay/p003/w", "withdrawal": "The statement was wrong."}},
                 {"key": "replay/p002/v/checkers.json", "kind": "proof checkers", "suffix": "c", "fields": {"statement_export_sha256": "1" * 64, "proof_export_sha256": "2" * 64}}]
        manifest = self.collection({"groups": [{"slug": "2601.00001", "parts": [["z", self.collection(rows), len(rows)]]}]})
        self.files.put("collections/aether/current.json", json.dumps({"snapshot": manifest}).encode())
        copy = rerun.Copy(self.root / "copy")
        self.assertEqual([p["result"] for p in rerun.listed(copy)["proofs"]], ["2601.00001/p001", "2601.00001/p002"], "a withdrawn proof is left out")
        (self.stub / "job").touch()
        (self.stub / "output").write_text(json.dumps({"theorem": "A.c", "challenge_export_sha256": "1" * 64, "solution_export_sha256": "2" * 64}))
        with redirect_stderr(io.StringIO()):
            found = rerun.proof(copy, "2601.00001/p002")
        self.assertEqual((found["outcome"], rerun.status(found)), ("accepted by Lean and Nanoda", 0))
        # The statement, the proof and the judge run apart. Only the judge sees the exports, and it can't write them.
        steps = [c for c in map(json.loads, (self.stub / "calls").read_text().splitlines()) if c[0] == "run" and "sh" not in c]
        self.assertEqual([c[c.index("/job.json") - 1:] for c in steps], [["statement", "/job.json"], ["proof", "/job.json"], ["judge", "/job.json", "/statement.ndjson", "/proof.ndjson"]])
        mounts = [[v.split(":", 1)[1] for v in c if ":/" in v] for c in steps]
        self.assertEqual(mounts, [["/job.json:ro", "/tmp"], ["/job.json:ro", "/tmp"], ["/job.json:ro", "/statement.ndjson:ro", "/proof.ndjson:ro", "/tmp"]])
        self.assertEqual(len({v for c in steps for v in c if v.endswith(":/tmp")}), 3, "each has a folder of its own")
        job = json.loads((self.stub / "seen.json").read_text())
        self.assertEqual((job["theorem"], job["submitted"], list(job["modules"])), ("A.c", later, ["Definitions.Def_A", "Theorems.Thm_A_b"]), "what is imported stands first")
        self.assertIn("theorem _root_.A.b : A.x := rfl", job["modules"]["Theorems.Thm_A_b"])
        self.assertIn("namespace AetherPremise_p001", job["modules"]["Theorems.Thm_A_b"])
        # All of them, a part of them, or those that one checker alone has accepted.
        run = lambda *args: [(f["result"], f["outcome"]) for f in rerun.proofs(copy, *args)]
        self.assertEqual(run(), [("2601.00001/p001", "accepted by Lean and Nanoda"), ("2601.00001/p002", "accepted by Lean and Nanoda")])
        self.assertEqual([p["checkers"] for p in rerun.listed(copy)["proofs"]], [1, 2])
        self.assertEqual([r for r, _ in run("1/2")] + [r for r, _ in run("2/2")], ["2601.00001/p001", "2601.00001/p002"])
        self.assertEqual([r for r, _ in run("1/1", True)], ["2601.00001/p001"])
        for stops, code, said, end in (("proof", "22", "refused: ", 1), ("judge", "22", "refused: ", 1), ("statement", "20", "no answer (status 20): ", 3), ("judge", "137", "no answer (status 137): ", 3)):
            (self.stub / "stops").write_text(stops)
            (self.stub / "status").write_text(code)
            self.assertEqual(run("1/2"), [("2601.00001/p001", said + "Illegal axiom detected")])
            self.assertEqual(self.ends("proofs", part="1/2"), end)
        (self.stub / "status").unlink()
        self.assertEqual((self.ends("proofs"), self.ends("proof", "2601.00001/p002"), self.ends("proof", "2601.00001/p009")), (0, 0, 2))
        # A statement that reads differently than when the proof was recorded is no confirmation.
        (self.stub / "output").write_text(json.dumps({"theorem": "A.c", "challenge_export_sha256": "3" * 64, "solution_export_sha256": "2" * 64}))
        self.assertEqual(self.ends("proof", "2601.00001/p002"), 1)
        with self.assertRaisesRegex(ValueError, "Give a part"):
            run("3/2")
        # A file that is not the published one stops the run.
        rows[1]["file"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "has changed"):
            rerun.job(copy, {r["key"]: r for r in rows}, next(r for r in rows if r["key"] == "results/p002"))

    def test_a_proof_whose_earlier_check_cannot_be_repeated_goes_to_the_checkers_too(self):
        texts = {"replay/p004/x/Solution.lean": "import Definitions.Def_B\ntheorem solution : B.y := rfl", "lean/Def_B.lean": "import Mathlib\ndef y := 1"}
        held = self.collection(texts)
        file = lambda key: {"key": key, "kind": "paper artifact", "suffix": key, "fields": {}, "file": {"object": held, "sha256": archive.digest(texts[key].encode()), "bytes": len(texts[key])}}
        rows = [file("replay/p004/x/Solution.lean"),
                {"key": "results/p004", "kind": "proof", "suffix": "p", "fields": {"theorem": "A.e", "replay_bundle": "replay/p004/x", "withdrawal": "invalid replay evidence: unresolved definition imports"}},
                {"key": "replay/p004/x/receipt.json", "kind": "proof receipt", "suffix": "r", "fields": {"theorem": "A.e", "preamble": "import Mathlib", "statement": "theorem e.{u} : B.y := by sorry"}}]
        # The definition stands with the paper that made it.
        groups = [{"slug": slug, "parts": [["z", self.collection(part), len(part)]]} for slug, part in (("2601.00001", rows), ("2601.00002", [file("lean/Def_B.lean")]))]
        self.files.put("collections/aether/current.json", json.dumps({"snapshot": self.collection({"groups": groups})}).encode())
        copy = rerun.Copy(self.root / "copy")
        self.assertEqual([p["result"] for p in rerun.listed(copy)["proofs"]], ["2601.00001/p004"])
        job = rerun.job(copy, {r["key"]: r for r in rows}, rows[1])
        self.assertEqual(job["modules"], {"Definitions.Def_B": texts["lean/Def_B.lean"]})
        self.assertIn("theorem aetherExpected.{u} : B.y", rerun.script("paper-proofs/judge.py").sides(job)[0])
        # The statement is read without the modules that only the proof needs.
        judge = rerun.script("paper-proofs/judge.py")
        held = {"modules": {"Definitions.Def_A": "import Mathlib", "Definitions.Def_B": "import Definitions.Def_A", "Theorems.Thm_x": "import Definitions.Def_B"}}
        names = lambda *imports: [name for name, _ in judge.needed(held, imports)]
        self.assertEqual((names("Mathlib"), names("Definitions.Def_B"), names("Theorems.Thm_x")), ([], ["Definitions.Def_A", "Definitions.Def_B"], list(held["modules"])))
        job["statement"] = "theorem e' : B.y := by sorry"
        with self.assertRaisesRegex(ValueError, "unsupported target"):
            rerun.script("paper-proofs/judge.py").sides(job)
