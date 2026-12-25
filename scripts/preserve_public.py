"""Restore the independent GCS copy, refresh it from Atlas, and keep the copy outside Xeroth's accounts up to date."""

import argparse
from datetime import UTC, datetime, timedelta
import json
import os
from pathlib import Path
import tarfile
import tempfile
from urllib.request import urlopen

from google.cloud import storage
import outside_copy
from verify_archive import verify


def due(made, software, record, now):
    """A new version is due when the site runs other software, and once a week when the record has changed."""
    return made is None or made["software"] != software or (made["record"] != record and now - datetime.fromisoformat(made["made_at"]) >= timedelta(days=7))


def outside(objects, found, number, token):
    """Publish a new version outside Xeroth's accounts when one is due, and rebuild the record from what arrived there.
    `number` is the record at Zenodo. None makes the first one, so only a person asks for that, once."""
    with urlopen("https://atlas.xeroth.ai/api/v1/software", timeout=60) as reply:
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
        objects = mirror / "objects"
        if offline:
            restored = verify(root / "reconstructed", objects)
            return dict(generation=generation, **restored)
        updated = verify(mirror, "https://archive.atlas.xeroth.ai")
        restored = verify(root / "reconstructed", objects)
        if restored != updated:
            raise ValueError("Independent reconstruction differs from the public record")
        # The new copy holds what this reconstruction has read, and nothing that an earlier copy held besides.
        objects = root / "reconstructed" / "objects"
        with tarfile.open(bundle, "w:gz", compresslevel=1) as tar:
            tar.add(objects, arcname="objects")
        # Write to the current object under a generation precondition. GCS retains the old version.
        current = bucket.blob(blob.name)
        current.upload_from_filename(bundle, content_type="application/gzip", if_generation_match=generation)
        done = dict(generation=current.generation, previous_generation=generation, **restored)
        return dict(done, outside=outside(objects, restored, None if number == "new" else int(number), token)) if number else done


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--offline", action="store_true", help="Reconstruct from GCS without contacting Atlas")
    parser.add_argument("--outside", default="", metavar="NUMBER", help="the Zenodo record that holds the outside copy, or `new` to make the first one, once. Without it nothing leaves")
    args = parser.parse_args()
    print(json.dumps(recover(storage.Client().bucket(args.bucket), args.offline, args.outside, os.environ.get("ZENODO_TOKEN"))))
