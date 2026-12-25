"""Run Python calculations with no network access.

usage: run.py FILE.py [FILE.py ...]   -> JSON list on stdout, one entry per file

Each file is run as `python FILE` in the container that the Dockerfile beside this file builds (Python 3.12 with numpy,
scipy, sympy, mpmath and networkx, and GNU Octave), alongside the other files, with no network, a
read-only filesystem, 4 GB of memory, two processors at low priority and ten minutes of wall
time. A file that is not valid Python is reported and not run.

ATLAS_CALC_IMAGE names the image. OpenXeroth/xeroth-atlas publishes this file as scripts/calculation/run.py, and the
milestone checker of the research repository holds the same bytes as missions/calcrun.py.
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid
from pathlib import Path

IMAGE = os.environ.get("ATLAS_CALC_IMAGE", "atlas-calculation")
SCRATCH = os.environ.get("ATLAS_CALC_SCRATCH") or tempfile.gettempdir()
# Output up to this size is returned whole, so that it can be published beside the result. Of more, only the end is.
WHOLE = 1_000_000


def tails(cmd, container):
    """Drain both streams without keeping an unbounded log in memory."""
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        result = {}

        def copy(stream, key, limit):
            tail = bytearray()
            digest = hashlib.sha256()
            size = 0
            for chunk in iter(lambda: stream.read(65536), b""):
                digest.update(chunk)
                size += len(chunk)
                tail.extend(chunk)
                del tail[: -(WHOLE if key == "stdout" else 4 * limit + 4)]
            if key == "stdout" and size <= WHOLE:
                try:
                    result["output"] = tail.decode("utf-8")
                except UnicodeDecodeError:
                    pass
            text = tail[-(4 * limit + 4) :].decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
            result.update(
                {key: text[-limit:], key + "_sha256": digest.hexdigest(), key + "_bytes": size}
            )

        readers = [
            threading.Thread(target=copy, args=(s, k, n))
            for s, k, n in [(process.stdout, "stdout", 6000), (process.stderr, "stderr", 2000)]
        ]
        for reader in readers:
            reader.start()
        try:
            result["exit"] = process.wait(timeout=700)
        except subprocess.TimeoutExpired:
            subprocess.run(["docker", "rm", "-f", container], capture_output=True, timeout=30)
            process.kill()
            process.wait()
            result["exit"] = "timeout"
        finally:
            for reader in readers:
                reader.join()
        return result


def run(paths):
    os.makedirs(SCRATCH, exist_ok=True)
    out = []
    with tempfile.TemporaryDirectory(dir=SCRATCH) as private:
        # The container can traverse its bind mount. Other host users cannot traverse private.
        d = Path(private) / "work"
        d.mkdir()
        for p in paths:
            staged = d / Path(p).name
            shutil.copyfile(p, staged)
            staged.chmod(0o444)
        d.chmod(0o755)
        for p in paths:
            name = os.path.basename(p)
            data = Path(p).read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            try:
                compile(data.decode("utf8"), name, "exec")
            except (SyntaxError, UnicodeDecodeError, ValueError) as e:
                out.append(
                    {
                        "file": name,
                        "input_sha256": digest,
                        "ran": False,
                        "detail": "not Python: " + str(e)[:200],
                    }
                )
                continue
            container = "atlas-calc-" + uuid.uuid4().hex
            cmd = [
                "docker",
                "run",
                "--rm",
                "--name",
                container,
                "--user",
                "10001:10001",
                "--network",
                "none",
                "--read-only",
                "--tmpfs",
                "/tmp:size=512m",
                "--memory",
                "4g",
                "--cpus",
                "2",
                "--cpu-shares",
                "128",
                "--pids-limit",
                "128",
                "--security-opt",
                "no-new-privileges",
                "--cap-drop",
                "ALL",
                "-e",
                "HOME=/tmp",
                "-e",
                "MPLCONFIGDIR=/tmp",
                "-v",
                f"{d}:/work:ro",
                IMAGE,
                "timeout",
                "600",
                "python",
                "-I",
                "/work/" + name,
            ]
            out.append({"file": name, "input_sha256": digest, "ran": True, **tails(cmd, container)})
    return out


if __name__ == "__main__":
    print(json.dumps(run(sys.argv[1:])))
