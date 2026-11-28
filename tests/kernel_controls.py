"""Run separately on the allocated checker with the optics replay inputs."""

import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from atlas.kernel import check_plan  # noqa: E402


def probe(root, profile, control):
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / "case"
        shutil.copytree(root, dst)
        p = json.loads((dst / "plan.json").read_bytes())
        file = (
            p["units"][-1]
            if control == "target"
            else next(n for n in p["units"] if n.startswith("AtlasProof"))
        )
        f = dst / file
        s = f.read_text()
        if control == "target":
            head, tail = s.split("theorem reference_amplitude_from_tmAtlasExpected", 1)
            before = "t ≠ 0"
            after = "t = 0"
            assert before in tail
            s = (
                head
                + "theorem reference_amplitude_from_tmAtlasExpected"
                + tail.replace(before, after, 1)
            )
            required = "selected proof type differs from target"
        else:
            prefix, rest = s.split("theorem solution ", 1)
            signature = rest.split(" := by\n", 1)[0]
            namespace = Path(file).stem
            s = (
                prefix
                + "theorem solution "
                + signature
                + " := by sorry\nend "
                + namespace
                + "\n"
            )
            after = ":= by sorry"
            required = "Unresolved axioms"
        print(
            "Mutation:",
            next(line for line in s.splitlines() if after in line),
            flush=True,
        )
        f.write_text(s)
        p["inputs"][file] = hashlib.sha256(f.read_bytes()).hexdigest()
        (dst / "plan.json").write_text(json.dumps(p))
        try:
            check_plan(dst, profile)
        except ValueError as e:
            if required not in str(e):
                raise
            print("Refused:", required, flush=True)
            return
        raise AssertionError("Mutated input passed")


if __name__ == "__main__":
    for fault in ["target", "axiom"]:
        probe(Path(sys.argv[1]), Path(sys.argv[2]), fault)
