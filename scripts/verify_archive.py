"""Preserve accepted public science on an independent machine without a Cloudflare account."""

import argparse
import json
from pathlib import Path
import sys
import tempfile
import os

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas import archive  # noqa: E402
from atlas.__main__ import PublicArchive  # noqa: E402


def verify(directory, remote):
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
    return dict(release=release)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--directory", required=True)
    p.add_argument("--archive", default="https://archive.atlas.xeroth.ai")
    a = p.parse_args()
    print(json.dumps(verify(a.directory, a.archive)))
