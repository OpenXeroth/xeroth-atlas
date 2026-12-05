"""Register or independently reproduce the exact TeX sources for passage receipts."""

import argparse
import fcntl
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import tarfile
import tempfile
from urllib.request import Request, urlopen

from atlas.passages import merkle_levels, verify_passage

REGISTRY = Path(__file__).resolve().parents[1] / "schemas/source-passages.json"
PAPER = re.compile(r"(?:[0-9]{4}\.[0-9]{4,5}|[a-z][a-z0-9.-]*/[0-9]{7})v[1-9][0-9]*")
PACKED_LIMIT = 20_000_000
TAR_LIMIT = 80_000_000
FILE_LIMIT = 2_000_000
SINGLE_PAYLOAD = "@source.tex"


def read_source(paper, filenames):
    if not PAPER.fullmatch(paper):
        raise ValueError("Supply an arXiv identifier ending in an explicit version such as v2")
    for name in filenames:
        path = PurePosixPath(name)
        if path.is_absolute() or name != str(path) or ".." in path.parts or path.suffix.lower() != ".tex":
            raise ValueError(f"Expected a relative TeX filename: {name}")
    url = "https://arxiv.org/src/" + paper
    with urlopen(Request(url, headers={"User-Agent": "Atlas paper source verification"}), timeout=90) as response:
        if response.geturl() != url:
            raise ValueError("Source redirected away from the exact version requested")
        packed = response.read(PACKED_LIMIT + 1)
    if len(packed) > PACKED_LIMIT:
        raise ValueError("Source archive exceeds download limit")
    if packed.startswith(b"%PDF"):
        raise ValueError("Publisher provides a PDF for this version. This checker requires original TeX")
    raw = packed
    if packed.startswith(b"\x1f\x8b"):
        with gzip.GzipFile(fileobj=io.BytesIO(packed)) as zipped:
            raw = zipped.read(TAR_LIMIT + 1)
    if len(raw) > TAR_LIMIT:
        raise ValueError("Expanded source archive exceeds size limit")
    archive_digest = hashlib.sha256(packed).hexdigest()
    def entry(name, data):
        return {"paper": paper, "file": name, "archive_sha256": archive_digest,
                "source": url, "size": len(data), "root": merkle_levels(data)[-1][0].hex()}

    if not filenames or list(filenames) == [SINGLE_PAYLOAD]:
        if raw.startswith(b"%PDF"):
            raise ValueError("Publisher provides a PDF. This checker requires original TeX")
        if len(raw) > FILE_LIMIT or b"\0" in raw:
            raise ValueError("For a source archive, specify each exact TeX member path")
        # arXiv also delivers a single LaTeX document without a tar member name.
        # Comment lines cannot establish that the payload is a document.
        lines = [line for line in raw.splitlines() if not line.lstrip().startswith(b"%")]
        if not any(re.match(rb"\s*\\document(?:class|style)\s*[\[{]", line) for line in lines):
            raise ValueError("Expected a standalone LaTeX document or named members of a source archive")
        return {hashlib.sha256(raw).hexdigest(): entry(SINGLE_PAYLOAD, raw)}
    entries = {}
    wanted = set(filenames)
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
        for index, member in enumerate(archive):
            if index >= 10000:
                raise ValueError("Too many members in the source archive")
            name = member.name.removeprefix("./")
            if name not in wanted:
                continue
            if name in seen or not member.isreg() or member.issparse() or not 0 < member.size <= FILE_LIMIT:
                raise ValueError(f"Expected one bounded regular member for {name}")
            seen.add(name)
            stream = archive.extractfile(member)
            data = stream.read(FILE_LIMIT + 1)
            if len(data) != member.size:
                raise ValueError(f"Source file size mismatch: {name}")
            digest = hashlib.sha256(data).hexdigest()
            if digest in entries:
                raise ValueError("Identical file bytes have two different source locations")
            entries[digest] = entry(name, data)
    if wanted != seen:
        raise ValueError(f"Missing TeX source in publisher archive: {sorted(wanted - seen)}")
    return entries


def merge_entries(old, added):
    locations = {(e["paper"], e["file"]): digest for digest, e in old.items()}
    archives = {e["paper"]: e["archive_sha256"] for e in old.values()}
    for digest, entry in added.items():
        key = (entry["paper"], entry["file"])
        if (locations.get(key, digest) != digest or old.get(digest, entry) != entry or
                archives.get(entry["paper"], entry["archive_sha256"]) != entry["archive_sha256"]):
            raise ValueError("Source registration conflicts with a retained receipt or version")
    return {**old, **added}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--verify-receipt", type=Path, help="Check a receipt and independently reconstruct its file from the publisher")
    action.add_argument("--add", metavar="PAPER", help="Register these files from a versioned arXiv source")
    parser.add_argument("files", nargs="*", help="Exact TeX member paths in the publisher archive")
    args = parser.parse_args()
    if args.files and not args.add:
        parser.error("Supply --add PAPER before listing archive members")
    if args.verify_receipt:
        receipt = json.loads(args.verify_receipt.read_bytes())
        entry = verify_passage(receipt)
        fetched = read_source(entry["paper"], [entry["file"]])
        if fetched.get(receipt["file_sha256"]) != entry:
            raise ValueError("Original publisher file differs from the passage receipt")
        print(f"Verified {entry['paper']} {entry['file']} at byte {receipt['offset']}")
        return
    if args.add:
        added = read_source(args.add, args.files)
        directory = os.open(REGISTRY.parent, os.O_RDONLY)
        try:
            fcntl.flock(directory, fcntl.LOCK_EX)
            original = json.loads(REGISTRY.read_bytes())
            updated = merge_entries(original, added)
            if updated != original:
                with tempfile.NamedTemporaryFile(dir=REGISTRY.parent, mode="w", delete=False) as tmp:
                    try:
                        json.dump(updated, tmp, indent=2, sort_keys=True)
                        tmp.write("\n")
                        tmp.flush()
                        os.fchmod(tmp.fileno(), REGISTRY.stat().st_mode & 0o777)
                        os.replace(tmp.name, REGISTRY)
                    finally:
                        Path(tmp.name).unlink(missing_ok=True)
        finally:
            os.close(directory)
        print(f"Registered {len(added)} file(s) from {args.add}")
        return
    original = json.loads(REGISTRY.read_bytes())
    by_paper = {}
    for entry in original.values():
        by_paper.setdefault(entry["paper"], []).append(entry["file"])
    rebuilt = {}
    for paper, files in sorted(by_paper.items()):
        rebuilt = merge_entries(rebuilt, read_source(paper, files))
    if rebuilt != original:
        raise ValueError("Publisher bytes differ from the committed registry")
    print(f"Verified {len(rebuilt)} original files from {len(by_paper)} versioned papers")


if __name__ == "__main__":
    main()
