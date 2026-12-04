"""Rebuild the passage registry from each publisher archive, verifying existing file pins."""

import hashlib
import io
import json
from pathlib import Path
import re
import tarfile
import urllib.request
from atlas.passages import merkle_levels

repo = Path(__file__).resolve().parents[1]
script = (repo / "site/assets/source-checks/replay.mjs").read_text()
sources = json.loads(re.search(r"const sources = (\{.*?\});", script, re.S)[1])
entries = {}
for source in sources.values():
    paper = source["paper"]
    url = "https://arxiv.org/src/" + paper
    with urllib.request.urlopen(
        urllib.request.Request(
            url, headers={"User-Agent": "Atlas paper source verification"}
        ),
        timeout=90,
    ) as stream:
        data = stream.read(20_000_001)
    assert (
        len(data) <= 20_000_000
        and hashlib.sha256(data).hexdigest() == source["archive"]
    ), paper
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        members = {m.name.removeprefix("./"): m for m in archive if m.isfile()}
        for filename, expected in source["files"].items():
            member = members[filename]
            assert member.size <= 2_000_000
            raw = archive.extractfile(member).read()
            assert hashlib.sha256(raw).hexdigest() == expected, filename
            entries[expected] = {
                "paper": paper,
                "file": filename,
                "archive_sha256": source["archive"],
                "source": url,
                "size": len(raw),
                "root": merkle_levels(raw)[-1][0].hex(),
            }
out = repo / "schemas/source-passages.json"
out.write_text(json.dumps(entries, sort_keys=True, indent=2) + "\n")
