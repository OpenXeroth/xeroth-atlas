"""Exercise the bundled examples and optionally rehearse a Worker rollback."""

import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def local_roles(state, act, request):
    """Only identity and field qualification are fixtures. The Worker draws the pair."""

    def register(label):
        key = act("register", {"credit": label})["personal_key"]
        return key, request("/api/v1/account", key=key)["id"]

    editor, account = register("Local exercise editor")
    referees = [register(f"Local exercise referee {i}") for i in range(3)]
    # Wrangler's pinned Miniflare version has one local D1 binding plus metadata.
    (database,) = [p for p in (state / "v3/d1").glob("*/*.sqlite") if p.name != "metadata.sqlite"]
    with closing(sqlite3.connect(database)) as db, db:
        changed = db.execute("UPDATE desk_accounts SET role='editor' WHERE id=?", (account,)).rowcount
        assert changed == 1
    request("/api/v1/desk/queue", key=editor)  # Worker creates its review tables
    with closing(sqlite3.connect(database)) as db, db:
        for _, reviewer in referees:
            db.execute(
                "INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES(?,'test',?,datetime('now'))",
                (reviewer, reviewer),
            )
            db.execute(
                "INSERT INTO reviewer_fields(reviewer,field,mode,standing,appointed_at) "
                "VALUES(?,'Signals, optics and imaging','test','local fixture',datetime('now'))",
                (reviewer,),
            )
    return editor, [key for key, _ in referees]


def assigned_pair(request, referees, draft):
    pair = [
        key
        for key in referees
        if any(item["id"] == draft for item in request("/api/v1/desk/queue", key=key)["results"])
    ]
    assert len(pair) == 2, f"Expected two assigned referees, found {len(pair)}"
    return pair


def exercise(seed, test):
    with tempfile.TemporaryDirectory() as tmp:
        state = shutil.copytree(seed, Path(tmp) / "state")
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        base = f"http://127.0.0.1:{port}"
        key = secrets.token_hex(32)
        publisher = secrets.token_hex(32)
        cmd = [
            "node_modules/.bin/wrangler",
            "dev",
            "--local",
            "--ip",
            "127.0.0.1",
            "--port",
            str(port),
            "--persist-to",
            str(state),
            "--var",
            f"PUBLISHER_KEY:{publisher}",
            "--var",
            f"PREVIEW_KEY:{key}",
            "--var",
            "STRIPE_IDENTITY_MODE:test",
        ]
        worker = subprocess.Popen(
            cmd, cwd=ROOT / "site", start_new_session=True, stdout=subprocess.DEVNULL
        )
        try:
            for _ in range(90):
                if worker.poll() is not None:
                    raise RuntimeError(f"Wrangler exited with {worker.returncode}")
                try:
                    with urlopen(
                        Request(base + "/api/v1/questions", headers={"x-atlas-preview": key}), timeout=2
                    ):
                        break
                except (URLError, TimeoutError):
                    time.sleep(1)
            else:
                raise RuntimeError("Local Worker failed to become ready")
            test(base, state, key, publisher)
        finally:
            if worker.poll() is None:
                os.killpg(worker.pid, signal.SIGTERM)
                worker.wait(timeout=15)


def build(root, output):
    site = root / "site"
    subprocess.run(["git", "diff", "--quiet", "HEAD"], cwd=root, check=True)
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
    config = json.loads((site / "wrangler.json").read_text())
    subprocess.run(
        ["node_modules/.bin/wrangler", "deploy", "--dry-run", "--outdir", str(output)],
        cwd=site, check=True,
    )
    shutil.copytree(site / "assets", output / "assets")
    metadata = {
        "revision": revision,
        "compatibility_date": config["compatibility_date"],
        "npm_lock": hashlib.sha256((site / "package-lock.json").read_bytes()).hexdigest(),
    }
    (output / "release.json").write_text(json.dumps(metadata, sort_keys=True))


def rehearse_release(seed, previous):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp).resolve()
        shutil.copytree(seed, work / "state")
        build(previous, work / "baseline")
        build(ROOT, work / "candidate")
        subprocess.run(
            ["node", "rehearse-release.mjs", str(work), sys.executable],
            cwd=ROOT / "site", check=True,
        )


if __name__ == "__main__":
    import exercise_site
    import exercise_missions

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--previous", type=Path, help="Clean local checkout of the approved rollback revision")
    args = parser.parse_args()
    if not __debug__:
        sys.exit("Assertions must be enabled")
    for repo in [ROOT, args.previous]:
        if repo and any((repo / "site" / name).exists() for name in (".dev.vars", ".env")):
            sys.exit("Use a clean checkout without site/.dev.vars or site/.env")
    os.environ["WRANGLER_SEND_METRICS"] = "false"
    with tempfile.TemporaryDirectory() as tmp:
        seed = Path(tmp) / "seed"
        subprocess.run(
            [sys.executable, "scripts/install_example.py", "--persist-to", str(seed)],
            cwd=ROOT,
            check=True,
        )
        exercise(seed, exercise_site.run)
        exercise(seed, exercise_missions.run)
        if args.previous:
            rehearse_release(seed, args.previous.resolve())
