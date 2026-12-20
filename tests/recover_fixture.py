"""Round-trip the synthetic writer snapshot through the private recovery format."""

import io
import json
from pathlib import Path
import sys
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from cloud_private_recovery import collect, restore_db, verify  # noqa: E402
from restore_writer import snapshot  # noqa: E402


def main():
    def read(resource):
        if resource != "writer":
            raise ValueError("Unexpected attachment in synthetic mail fixture")
        return sys.stdin.buffer.read()

    bundle = collect(read)
    verify(bundle)
    with zipfile.ZipFile(io.BytesIO(bundle)) as archive:
        db = restore_db(archive.read("writer.sql.gz"))
        try:
            json.dump(snapshot(db), sys.stdout)
        finally:
            db.close()


if __name__ == "__main__":
    main()
