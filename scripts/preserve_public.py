"""Restore the independent GCS copy, refresh it from Atlas, and keep the copy outside Xeroth's accounts up to date."""

import argparse
from datetime import UTC, datetime, timedelta
import gzip
import json
import os
from pathlib import Path
import re
import sqlite3
import tarfile
import tempfile
from urllib.parse import unquote
from urllib.request import Request, urlopen

from google.cloud import storage
import outside_copy
from verify_archive import PublicArchive, archive, collections, verify

ATLAS = "https://archive.atlas.xeroth.ai"
SAVED = re.compile(r"/(?:papers|collections)/([^\s?\"\\]+)\?[^\s\"\\)]*snapshot=([a-f0-9]{64})")


def keep_saved(place, get):
    """Add what the saved addresses in accepted records need: the list of the collection that each names, and the paper there.
    The rebuild itself goes back to 17 December 2026 only. Returns how many papers in a saved state the copy opens for them."""
    with sqlite3.connect(place / "public.sqlite") as records:
        named = {(unquote(slug), snapshot) for (body,) in records.execute("SELECT body FROM revisions") for slug, snapshot in SAVED.findall(body)}
    disk, kept = archive.Local(place / "objects"), 0

    def read(identifier):
        key = collections.PREFIX + identifier + ".gz"
        data = disk.get(key) if disk.path(key).exists() else get(key)
        if archive.digest(data) != identifier:
            raise ValueError("Research archive digest mismatch for " + identifier)
        return key, data

    for slug, snapshot in sorted(named):
        listed = read(snapshot)
        paper = next((g for g in json.loads(gzip.decompress(listed[1]))["groups"] if g["slug"] == slug and g["family"] == "Papers"), None)
        if paper:
            for part in {p[1] for p in paper["parts"]} | {*paper.get("files", []), *filter(None, [paper.get("search")])}:
                disk.put(*read(part))
            disk.put(*listed)
            kept += 1
    return kept


def due(made, software, record, now):
    """A new version is due when the site runs other software, and once a week when the record has changed."""
    return made is None or made["software"] != software or (made["record"] != record and now - datetime.fromisoformat(made["made_at"]) >= timedelta(days=7))


def outside(objects, found, number, token):
    """Publish a new version outside Xeroth's accounts when one is due, and rebuild the record from what arrived there.
    `number` is the record at Zenodo. None makes the first one, so only a person asks for that, once."""
    # The site refuses a request that carries Python's own name.
    with urlopen(Request("https://atlas.xeroth.ai/api/v1/software", headers={"User-Agent": outside_copy.AGENT}), timeout=60) as reply:
        software = json.load(reply)["software_commit"]
    made = None
    with tempfile.TemporaryDirectory() as tmp:
        if number:
            newest = outside_copy.latest(number)
            listing = next(f for f in newest["files"] if f["key"] == outside_copy.LIST)
            with outside_copy.ask(listing["links"]["self"], Accept="*/*") as reply:
                made = json.load(reply)
        if not due(made, software, found, datetime.now(UTC)):
            return dict(record=number, made_at=made["made_at"], published=False)
        outside_copy.build(Path(tmp) / "copy", objects, software)
        sent = outside_copy.publish(Path(tmp) / "copy", number, token)
        back = outside_copy.rebuild(Path(tmp) / "back", record=sent["record"])
        if back["version"] != sent["version"]:
            raise ValueError("The outside copy that came back is not the one that was sent")
        return dict(sent, published=True, made_at=back["made_at"])


def recover(bucket, offline, number="", token=None):
    if number and not token:
        raise ValueError("The outside copy needs ZENODO_TOKEN")
    blob = bucket.get_blob("public-archive.tar.gz")
    if blob is None:
        raise FileNotFoundError("Expected a seeded Atlas public archive")
    generation = blob.generation
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        bundle = root / "public.tar.gz"
        blob.download_to_filename(bundle, if_generation_match=generation, checksum="auto")
        mirror = root / "mirror"
        with tarfile.open(bundle, "r:gz") as tar:
            for item in tar:
                path = Path(item.name)
                if not path.parts or path.parts[0] != "objects" or ".." in path.parts or not (item.isdir() or item.isfile()):
                    raise ValueError("Unexpected file in public archive")
                tar.extract(item, mirror, filter="data")
        objects, place = mirror / "objects", root / "reconstructed"
        before = archive.Local(objects)
        if offline:
            restored = verify(place, objects)
            return dict(generation=generation, saved_papers=keep_saved(place, before.get), **restored)
        updated = verify(mirror, ATLAS)
        restored = verify(place, objects)
        if restored != updated:
            raise ValueError("Independent reconstruction differs from the public record")
        # The new copy holds what this reconstruction has read and what the saved addresses need. Nothing else that an
        # earlier copy held is carried on.
        saved = keep_saved(place, lambda key: before.get(key) if before.path(key).exists() else PublicArchive(ATLAS).get(key))
        with tarfile.open(bundle, "w:gz", compresslevel=1) as tar:
            tar.add(place / "objects", arcname="objects")
        # Write to the current object under a generation precondition. GCS retains the old version.
        current = bucket.blob(blob.name)
        current.upload_from_filename(bundle, content_type="application/gzip", if_generation_match=generation)
        done = dict(generation=current.generation, previous_generation=generation, saved_papers=saved, **restored)
        return dict(done, outside=outside(place / "objects", restored, None if number == "new" else int(number), token)) if number else done


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--offline", action="store_true", help="Reconstruct from GCS without contacting Atlas")
    parser.add_argument("--outside", default="", metavar="NUMBER", help="the Zenodo record that holds the outside copy, or `new` to make the first one, once. Without it nothing leaves")
    args = parser.parse_args()
    print(json.dumps(recover(storage.Client().bucket(args.bucket), args.offline, args.outside, os.environ.get("ZENODO_TOKEN"))))
