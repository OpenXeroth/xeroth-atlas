"""Restore a pinned Atlas private recovery archive into a frozen replacement writer."""

import argparse
import hashlib
import json
import sqlite3
import zipfile
from pathlib import Path

from case_snapshot import identifier
from cloud_private_recovery import attachments, restore_db
from native_operator import call


def snapshot(db):
    db.row_factory = sqlite3.Row
    schema = [dict(row) for row in db.execute("""
        SELECT type,name,sql FROM sqlite_master
        WHERE sql IS NOT NULL AND substr(name,1,7) != 'sqlite_'
        ORDER BY type,name""")]
    data = {item["name"]: [dict(row) for row in db.execute(
        "SELECT * FROM " + identifier(item["name"]) + " ORDER BY rowid")]
        for item in schema if item["type"] == "table"}
    return {"schema": schema, "data": data}


def restore(bundle, expected_sha256, send):
    if hashlib.file_digest(bundle, "sha256").hexdigest() != expected_sha256:
        raise ValueError("Private archive differs from verified checkpoint")
    bundle.seek(0)
    with zipfile.ZipFile(bundle) as archive:
        db = restore_db(archive.read("writer.sql.gz"))
        try:
            files = sorted(set(attachments(db)))
            source = snapshot(db)
        finally:
            db.close()
        for owner, h in files:
            body = archive.read("objects/" + h)
            if hashlib.sha256(body).hexdigest() != h:
                raise ValueError("Recovery attachment differs")
            if send("restore-file/" + owner + "/" + h, body)["digest"] != h:
                raise ValueError("Destination attachment differs")
        digest = hashlib.sha256(json.dumps(source, ensure_ascii=False, sort_keys=True,
                                           separators=(",", ":")).encode()).hexdigest()
        if send("restore", {"snapshot": source, "digest": digest})["digest"] != digest:
            raise ValueError("Destination writer differs")
    return {"digest": digest, "attachments": len(files),
            "rows": {table: len(rows) for table, rows in source["data"].items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True)
    parser.add_argument("--recovery", required=True, type=Path)
    parser.add_argument("--sha256", required=True, help="Digest from the independent verified checkpoint")
    args = parser.parse_args()
    with args.recovery.open("rb") as source:
        print(json.dumps(restore(source, args.sha256, lambda op, data: call(args.config, op, data))))
