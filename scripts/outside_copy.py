"""Keep a complete copy of Atlas outside Xeroth's accounts, and rebuild Atlas from that copy alone.

    outside_copy.py build FOLDER --archive OBJECTS --software COMMIT   put the record, the software and the guide in FOLDER
    outside_copy.py publish FOLDER [--record NUMBER]                   put FOLDER on Zenodo, as a new version of record NUMBER
    outside_copy.py rebuild OUTPUT --record NUMBER                     fetch the newest version and rebuild the record from it
    outside_copy.py rebuild OUTPUT --folder FOLDER                     the same from files that have been fetched already

Zenodo is a public archive that CERN runs. What has been published there cannot be taken away again, by Xeroth or by anybody
else. `publish` needs ZENODO_TOKEN, a token of the account that owns the record. `rebuild` needs nothing.
"""

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tarfile
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

from verify_archive import verify

ROOT = Path(__file__).resolve().parents[1]
ZENODO = os.environ.get("ZENODO", "https://zenodo.org")
SOFTWARE = "https://codeload.github.com/OpenXeroth/xeroth-atlas/tar.gz/"
AGENT = "Xeroth Atlas (https://atlas.xeroth.ai)"
LIST = "copy.json"
TITLE = "Xeroth Atlas: the complete public record"


def ask(url, method="GET", data=None, token=None, kind="application/json", **more):
    headers = {"User-Agent": AGENT, "Accept": "application/json", **({"Authorization": "Bearer " + token} if token else {}), **({"Content-Type": kind} if data is not None else {}), **more}
    return urlopen(Request(url, method=method, headers=headers, data=data), timeout=300)


def sums(path):
    """SHA-256 for readers, and MD5 because that is what Zenodo reports."""
    whole, short = hashlib.sha256(), hashlib.md5(usedforsecurity=False)
    with open(path, "rb") as file:
        for block in iter(lambda: file.read(1 << 20), b""):
            whole.update(block)
            short.update(block)
    return whole.hexdigest(), short.hexdigest()


# ---- Build ----

def packed(source, name, target):
    """A folder as one file. The same folder always gives the same bytes."""
    def plain(item):
        item.uid = item.gid = item.mtime = 0
        item.uname = item.gname = ""
        item.mode = 0o644
        return item

    with open(target, "wb") as raw, gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0, compresslevel=6) as out, tarfile.open(fileobj=out, mode="w") as tar:
        for path in sorted(p for p in source.rglob("*") if p.is_file() and p.name != ".lock"):
            tar.add(path, arcname=name + "/" + path.relative_to(source).as_posix(), filter=plain)


def build(folder, objects, commit):
    """Everything that an outsider needs. The record is rebuilt from what was packed before the list is written."""
    if not re.fullmatch("[a-f0-9]{40}", commit):
        raise ValueError("Give the full commit of the software")
    folder.mkdir(parents=True, exist_ok=False)
    # What is published there stays there, so the copy holds what a rebuild reads and nothing else.
    with tempfile.TemporaryDirectory() as place:
        verify(Path(place) / "record", objects)
        packed(Path(place) / "record" / "objects", "objects", folder / "record.tar.gz")
    with urlopen(Request(SOFTWARE + commit, headers={"User-Agent": AGENT}), timeout=300) as reply, open(folder / "software.tar.gz", "wb") as out:
        shutil.copyfileobj(reply, out)
    shutil.copyfile(ROOT / "docs/outside-copy.md", folder / "README.md")
    with tempfile.TemporaryDirectory() as place:
        found = restored(folder / "record.tar.gz", Path(place))
    files = {}
    for path in sorted(folder.iterdir()):
        files[path.name] = dict(bytes=path.stat().st_size, sha256=sums(path)[0])
    made = dict(schema="atlas.outside-copy/1", made_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), software=commit, record=found, files=files)
    (folder / LIST).write_text(json.dumps(made, indent=1, sort_keys=True) + "\n")
    return made


def restored(bundle, output):
    """The record of a packed archive, reconstructed without contacting anybody."""
    with tarfile.open(bundle, "r:gz") as tar:
        for item in tar:
            path = Path(item.name)
            if not path.parts or path.parts[0] != "objects" or ".." in path.parts or not item.isfile():
                raise ValueError("Unexpected file in the public archive")
            tar.extract(item, output / "packed", filter="data")
    found = verify(output / "restored", output / "packed" / "objects")
    shutil.rmtree(output / "packed")
    # As it stands in copy.json.
    return json.loads(json.dumps(found))


# ---- Zenodo ----

def description(made):
    r = made["record"]
    return (f"<p>Atlas (https://atlas.xeroth.ai) keeps a public record of what scientific papers claim, how each claim was checked, how the claims depend on each other and which errors were found. "
            f"This is all of it on {made['made_at'][:10]}: {r['collections']} papers with {r['records']} records, every accepted contribution with its decision and files, and the software that serves them.</p>"
            "<p>README.md says how to rebuild the record on your own computer and how to run its proofs and calculations again. No account is needed. copy.json lists the files with their SHA-256.</p>"
            "<p>The records are under CC BY 4.0 and the code under Apache 2.0. Quotations from papers stay under the terms of each paper.</p>")


def publish(folder, record, token):
    """Put the folder on Zenodo as a new version, and check what arrived before anybody can see it."""
    made = json.loads((folder / LIST).read_text())
    api = ZENODO + "/api/deposit/depositions"

    def call(url, method="GET", body=None):
        with ask(url, method, None if body is None else json.dumps(body).encode(), token) as reply:
            text = reply.read()
        return json.loads(text) if text else {}

    if record:
        newest = latest(record)["id"]
        draft = call(call(f"{api}/{newest}/actions/newversion", "POST")["links"]["latest_draft"])
        for old in draft["files"]:
            call(f"{api}/{draft['id']}/files/{old['id']}", "DELETE")
    else:
        draft = call(api, "POST", {})
    for path in sorted(folder.iterdir()):
        with open(path, "rb") as file:
            reply = json.loads(ask(draft["links"]["bucket"] + "/" + quote(path.name), "PUT", file, token, "application/octet-stream", **{"Content-Length": str(path.stat().st_size)}).read())
        if reply["checksum"] != "md5:" + sums(path)[1]:
            raise ValueError("Zenodo received another file than " + path.name)
    call(f"{api}/{draft['id']}", "PUT", {"metadata": dict(
        title=TITLE, upload_type="dataset", description=description(made), creators=[{"name": "Xeroth Atlas contributors"}], access_right="open", license="cc-by-4.0",
        version=made["made_at"][:10], publication_date=made["made_at"][:10], keywords=["scientific claims", "errata", "formal proofs", "reproducibility"],
        related_identifiers=[{"identifier": "https://github.com/OpenXeroth/xeroth-atlas/tree/" + made["software"], "relation": "isDocumentedBy"}])})
    done = call(f"{api}/{draft['id']}/actions/publish", "POST")
    return dict(record=int(done["conceptrecid"]), version=done["id"], address=f"{ZENODO}/records/{done['id']}")


def latest(record):
    with ask(f"{ZENODO}/api/records/{int(record)}/versions/latest") as reply:
        return json.load(reply)


# ---- Rebuild ----

def fetched(record, folder):
    """The files of the newest version, as Zenodo holds them."""
    found = latest(record)
    for file in found["files"]:
        if not re.fullmatch(r"[A-Za-z0-9._-]+", file["key"]):
            raise ValueError("Unexpected file name")
        path = folder / file["key"]
        with ask(file["links"]["self"], Accept="*/*") as reply, open(path, "wb") as out:
            shutil.copyfileobj(reply, out)
        if "md5:" + sums(path)[1] != file["checksum"]:
            raise ValueError("The download of " + file["key"] + " is damaged")
    return found["id"]


def rebuild(output, record=None, folder=None):
    """Rebuild the record from the outside copy alone, and compare it with what the copy says of itself."""
    with tempfile.TemporaryDirectory() as place:
        place = Path(place)
        version = None
        if folder is None:
            folder = place / "copy"
            folder.mkdir()
            version = fetched(record, folder)
        made = json.loads((folder / LIST).read_text())
        for name, expected in made["files"].items():
            if sums(folder / name)[0] != expected["sha256"]:
                raise ValueError("The outside copy of " + name + " has changed")
        found = restored(folder / "record.tar.gz", place)
        if found != made["record"]:
            raise ValueError("The rebuilt record differs from the one that was copied")
        shutil.move(place / "restored", output)
    return dict(version=version, made_at=made["made_at"], software=made["software"], **found)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    subs = parser.add_subparsers(dest="action", required=True)
    a = subs.add_parser("build")
    a.add_argument("folder", type=Path)
    a.add_argument("--archive", type=Path, required=True)
    a.add_argument("--software", required=True)
    a = subs.add_parser("publish")
    a.add_argument("folder", type=Path)
    a.add_argument("--record", type=int)
    a = subs.add_parser("rebuild")
    a.add_argument("output", type=Path)
    a.add_argument("--record", type=int)
    a.add_argument("--folder", type=Path)
    args = parser.parse_args()
    if args.action == "build":
        out = build(args.folder, args.archive, args.software)
    elif args.action == "publish":
        out = publish(args.folder, args.record, os.environ["ZENODO_TOKEN"])
    else:
        if (args.record is None) == (args.folder is None):
            parser.error("Give --record or --folder")
        out = rebuild(args.output, args.record, args.folder)
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    try:
        main()
    except HTTPError as err:
        sys.exit(f"{err.code} from {err.url}: {err.read()[:600].decode(errors='replace')}")
