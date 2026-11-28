"""Standalone, standard-library kernel runner on a contributor's allocated Linux host."""

import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import uuid
from datetime import datetime, timezone


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check_plan(root, profile):
    cfg = json.loads(profile.read_bytes())
    p = json.loads((root / "plan.json").read_bytes())
    lib = Path(cfg["mathlib"]).resolve()
    tool = Path(cfg["lean"]).resolve()
    actual = subprocess.check_output(
        ["git", "-c", "safe.directory=" + str(lib), "-C", lib, "rev-parse", "HEAD"],
        text=True,
    ).strip()
    env = p["environment"]
    if (
        actual != env["mathlib"]
        or (lib / "lean-toolchain").read_text().strip() != env["toolchain"]
    ):
        raise ValueError("Unsupported environment")
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", cfg["image"]):
        raise ValueError("Pin the container image digest")
    if int(cfg["uid"]) <= 0:
        raise ValueError("Run Lean unprivileged")
    allowed = {"propext", "Quot.sound", "Classical.choice"}
    receipt = {
        k: p[k]
        for k in (
            "evidence",
            "theorem_id",
            "submission_id",
            "solution_sha256",
            "formal_target",
            "exact_target_type",
            "environment",
            "inputs",
            "consumed",
        )
    }
    receipt.update(
        checker="xeroth-atlas-kernel/1",
        image=cfg["image"],
        allowed_axioms=sorted(allowed),
        observed_at=datetime.now(timezone.utc).isoformat(),
        state="failed",
        commands=[],
    )

    def checked(container, command):
        with tempfile.TemporaryFile() as output:
            try:
                result = subprocess.run(
                    ["docker", "exec", container, *command],
                    stdout=output,
                    stderr=subprocess.STDOUT,
                    timeout=240,
                )
            except subprocess.TimeoutExpired:
                raise ValueError("Kernel check exceeded 240 seconds")
            length = output.tell()
            output.seek(max(0, length - 8192))
            data = output.read().decode("utf8", "replace")
            receipt["commands"].append(
                dict(
                    command=command,
                    exit=result.returncode,
                    diagnostics=data,
                    truncated=length > 8192,
                )
            )
            if result.returncode:
                raise ValueError("Lean check failed: " + data[-1200:])
            return data

    name = "atlas-replay-" + uuid.uuid4().hex
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        stage.chmod(0o755)
        for unit in p["units"]:
            if not re.fullmatch(r"[\w/]+\.lean", unit) or unit.startswith("/"):
                raise ValueError("Invalid unit")
            data = (root / unit).read_bytes()
            if sha(data) != p["inputs"][unit]:
                raise ValueError("Replay input changed")
            dest = stage / unit
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
        libs = [
            lib / ".lake/build/lib/lean",
            *[Path(x).resolve() for x in cfg["libraries"]],
        ]
        flags = [
            "docker",
            "run",
            "--detach",
            "--rm",
            "--name",
            name,
            "--network",
            "none",
            "--user",
            str(cfg["uid"]) + ":" + str(cfg["gid"]),
            "--read-only",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges",
            "--pids-limit",
            "80",
            "--memory",
            "2g",
            "--cpus",
            "1",
            "--log-driver",
            "none",
            "--tmpfs",
            "/work:rw,size=128m,mode=1777",
            "-w",
            "/work",
            "-v",
            str(tool) + ":/lean:ro",
            "-v",
            str(stage) + ":/inputs:ro",
        ]
        for i, path in enumerate(libs):
            flags += ["-v", str(path) + f":/libs/{i}:ro"]
        flags += [
            "-e",
            "LEAN_PATH=/work:" + ":".join(f"/libs/{i}" for i in range(len(libs))),
            cfg["image"],
            "sleep",
            "600",
        ]
        subprocess.run(flags, check=True, stdout=subprocess.DEVNULL)
        try:
            version = checked(name, ["/lean/bin/lean", "--version"])
            if "version " + env["toolchain"].split(":v")[-1] + "," not in version:
                raise ValueError("Lean binary version mismatch")
            for unit in p["units"]:
                checked(name, ["mkdir", "-p", str(Path(unit).parent)])
                checked(name, ["cp", "/inputs/" + unit, unit])
                output = checked(
                    name,
                    [
                        "/lean/bin/lean",
                        "-Dpp.fullNames=true",
                        "-o",
                        unit[:-5] + ".olean",
                        unit,
                    ],
                )
            target = re.escape(p["theorem"])
            hits = re.findall(
                "^'" + target + r"' depends on axioms: \[([^\]]*)\]$", output, re.M
            )
            free = (
                "'" + p["theorem"] + "' does not depend on any axioms"
                in output.splitlines()
            )
            if not (free or (len(hits) == 1 and set(hits[0].split(", ")) <= allowed)):
                raise ValueError("Unresolved axioms in selected proof")
            receipt.update(state="replayed", axioms=[] if free else hits[0].split(", "))
        finally:
            subprocess.run(
                ["docker", "rm", "-f", name],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            data = json.dumps(
                receipt, ensure_ascii=False, sort_keys=True, indent=2
            ).encode()
            (root / ("receipt-" + sha(data) + ".json")).write_bytes(data)
    return receipt


if __name__ == "__main__":
    import sys

    print(json.dumps(check_plan(Path(sys.argv[1]), Path(sys.argv[2])), indent=2))
