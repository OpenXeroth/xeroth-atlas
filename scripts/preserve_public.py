"""Restore the independent GCS copy and refresh it from Atlas."""

import argparse
import json
from pathlib import Path
import tarfile
import tempfile

from google.cloud import storage
from verify_archive import verify


def recover(bucket, offline):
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
        with tarfile.open(bundle, "w:gz", compresslevel=1) as tar:
            tar.add(objects, arcname="objects")
        # Write to the current object under a generation precondition. GCS retains the old version.
        current = bucket.blob(blob.name)
        current.upload_from_filename(bundle, content_type="application/gzip", if_generation_match=generation)
        return dict(generation=current.generation, previous_generation=generation, **restored)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--offline", action="store_true", help="Reconstruct from GCS without contacting Atlas")
    args = parser.parse_args()
    print(json.dumps(recover(storage.Client().bucket(args.bucket), args.offline)))
