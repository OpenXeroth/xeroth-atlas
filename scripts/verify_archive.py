"""Preserve accepted public science on an independent machine without a Cloudflare account."""

import argparse
import json
from pathlib import Path
import sys
import tempfile
import os

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas import archive, collections, historical_proofs  # noqa: E402
from atlas.__main__ import PublicArchive  # noqa: E402


def verify(directory, remote):
    dest = Path(directory)
    dest.mkdir(parents=True, exist_ok=True)
    upstream = (
        PublicArchive(remote)
        if str(remote).startswith("https://")
        else archive.Local(remote)
    )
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
    pointer = upstream.get("channels/stable.json")
    stable = json.loads(pointer)
    release = stable["release"]
    if not archive.HEX.fullmatch(release):
        raise ValueError("Invalid public checkpoint")
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        path = Path(tmp) / "public.sqlite"
        if archive.restore(mirror, path, release) != release:
            raise ValueError("Wrong public checkpoint")
        if archive.digest(disk.get(archive.releasekey(release))) != stable["sha256"]:
            raise ValueError("Independent manifest digest differs")
        os.replace(path, dest / "public.sqlite")
        key = "channels/stable.json"
        previous = disk.get(key) if disk.path(key).exists() else None
        disk.put(key, pointer, previous)
        for prior in dest.glob("public-*.sqlite"):
            if archive.HEX.fullmatch(prior.stem.removeprefix("public-")):
                prior.unlink()
    corpus = collections.restore(upstream, disk)
    proofs = historical_proofs.restore(mirror, disk.get(collections.FEED))
    return dict(release=release, historical_proofs=proofs, **corpus)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--directory", required=True)
    p.add_argument("--archive", default="https://archive.atlas.xeroth.ai")
    a = p.parse_args()
    print(json.dumps(verify(a.directory, a.archive)))
