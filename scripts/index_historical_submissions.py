"""Compile the Atlas submission lookup from the retained theorem register and licensed originals."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(feed_bytes, directory):
    manifest_bytes = (directory / "manifest.json").read_bytes()
    manifest = json.loads(manifest_bytes)
    feed = json.loads(feed_bytes)
    entries = {}
    for record in feed["rows"]:
        for submission in record["submissions"]:
            sid = submission["id"]
            if sid in entries:
                raise ValueError("Repeated returned submission ID")
            entries[sid] = {"theorem": record["id"], "returned": True}
    parts = [(directory / key).read_bytes() for key in manifest["parts"]]
    for data, key in zip(parts, manifest["parts"], strict=True):
        if digest(data) != key:
            raise ValueError("Archived proof partition differs")
    for target, (part, offset, length, fingerprint) in manifest["targets"].items():
        compressed = parts[part][offset:offset + length]
        if digest(compressed) != fingerprint:
            raise ValueError("Archived proof bundle differs")
        record = json.loads(gzip.decompress(compressed))
        if record["id"] != target or record["snapshot"] != manifest["snapshot"]:
            raise ValueError("Wrong source snapshot or theorem")
        for submission in record["submissions"]:
            row = entries.setdefault(submission["id"], {"theorem": target, "returned": False})
            sha = digest(submission["original"].encode())
            if row["theorem"] != target or "original_sha256" in row or sha != submission["original_sha256"]:
                raise ValueError("Submission identity, bytes or target differs")
            row["original_sha256"] = sha
    return json.dumps({"register_sha256": digest(feed_bytes), "source_manifest_sha256": digest(manifest_bytes), "submissions": entries},
                      ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("register", type=Path)
    cli.add_argument("source_directory", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    args.output.write_bytes(build(args.register.read_bytes(), args.source_directory))
