"""Preserve accepted public science on an independent machine without a Cloudflare account."""

import argparse
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import os

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas import archive, library_archive  # noqa: E402
from atlas.__main__ import PublicArchive  # noqa: E402
from atlas.formalpedia import fetch, HEX  # noqa: E402


def verify(directory, origin, remote):
    dest = Path(directory)
    dest.mkdir(parents=True, exist_ok=True)
    upstream = PublicArchive(remote)
    disk = archive.Local(dest / "objects")

    class Mirror:
        def get(self, key):
            if key == "channels/stable.json":
                return upstream.get(key)
            try:
                return disk.get(key)
            except FileNotFoundError:
                pass
            data = upstream.get(key)
            disk.put(key, data)
            return data

    mirror = Mirror()
    stable = json.loads(mirror.get("channels/stable.json"))
    release = stable["release"]
    if not archive.HEX.fullmatch(release):
        raise ValueError("Invalid public checkpoint")
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        path = Path(tmp) / "public.sqlite"
        if archive.restore(mirror, path, release) != release:
            raise ValueError("Wrong public checkpoint")
        os.replace(path, dest / ("public-" + release + ".sqlite"))
    with fetch(origin.rstrip("/") + "/api/v1/imports/formalpedia") as f:
        status = json.load(f)
    snap = status["completed"]["snapshot"]
    if not HEX.fullmatch(snap):
        raise ValueError("Invalid catalogue generation")
    manifest = json.loads(mirror.get(library_archive.path_for(snap)))
    target = dest / (snap + ".sqlite")
    if not target.exists():
        library_archive.restore_library(mirror, target, snap)
    with target.open("rb") as f:
        h = hashlib.file_digest(f, "sha256").hexdigest()
    if h != manifest["catalogue_sha256"]:
        raise ValueError("Independent catalogue digest mismatch")
    return dict(release=release, snapshot=snap, catalogue_sha256=h)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--directory", required=True)
    p.add_argument("--origin", default="https://atlas.xeroth.ai")
    p.add_argument("--archive", default="https://archive.atlas.xeroth.ai")
    a = p.parse_args()
    print(json.dumps(verify(a.directory, a.origin, a.archive)))
