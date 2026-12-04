"""Copy the native Atlas desks to private GCS and restore a pinned copy offline."""

import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import io
import json
import re
import sqlite3
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import zipfile

from case_snapshot import identifier, write_sql


def digest(data):
    return hashlib.sha256(data).hexdigest()


def writer_sql(snapshot):
    db = sqlite3.connect(":memory:")
    try:
        for row in snapshot["schema"]:
            if row["type"] == "table":
                db.execute(row["sql"])
        for table, rows in snapshot["data"].items():
            for row in rows:
                columns = ",".join(map(identifier, row))
                values = ",".join("?" for _ in row)
                db.execute(f"INSERT INTO {identifier(table)} ({columns}) VALUES ({values})", tuple(row.values()))
        for row in snapshot["schema"]:
            if row["type"] != "table":
                db.execute(row["sql"])
        return gzip.compress("\n".join(db.iterdump()).encode(), mtime=0)
    finally:
        db.close()


def restore_db(packed):
    db = sqlite3.connect(":memory:")
    try:
        db.executescript(gzip.decompress(packed).decode())
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Private recovery database integrity failure")
        return db
    except BaseException:
        db.close()
        raise


def attachments(db):
    rows = db.execute("""SELECT owner, proposal FROM drafts UNION ALL
        SELECT d.owner,v.proposal FROM draft_versions v JOIN drafts d ON d.id=v.draft""")
    for owner, proposal in rows:
        for artifact in json.loads(proposal).get("artifacts", []):
            h = artifact["sha256"]
            if not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", owner) or not re.fullmatch(r"[a-f0-9]{64}", h):
                raise ValueError("Invalid private evidence locator")
            yield owner, h


def verify(bundle):
    with zipfile.ZipFile(io.BytesIO(bundle)) as z:
        writer = restore_db(z.read("writer.sql.gz"))
        cases = restore_db(z.read("cases.sql.gz"))
        try:
            cases.execute("INSERT INTO catalogue_fts(catalogue_fts,rank) VALUES('integrity-check',1)")
            for (view,) in cases.execute("SELECT name FROM sqlite_master WHERE type='view'"):
                cases.execute(f"SELECT * FROM {identifier(view)} LIMIT 1").fetchall()
            files = {h for _, h in attachments(writer)}
            members = {"writer.sql.gz","cases.sql.gz"} | {"objects/" + h for h in files}
            if sorted(z.namelist()) != sorted(members):
                raise ValueError("Recovery archive membership differs")
            for h in files:
                if digest(z.read("objects/" + h)) != h:
                    raise ValueError("Recovery evidence digest differs")
            return {"publication": writer.execute("SELECT coalesce(max(seq),0) FROM publications").fetchone()[0],
                    "drafts": writer.execute("SELECT count(*) FROM drafts").fetchone()[0],
                    "case_tables": cases.execute("SELECT count(*) FROM sqlite_master WHERE type='table'").fetchone()[0],
                    "attachments": len(files)}
        finally:
            writer.close()
            cases.close()


def collect(fetch):
    writer = json.loads(fetch("writer"))
    packed = writer_sql(writer)
    db = restore_db(packed)
    try:
        db.row_factory = sqlite3.Row
        for name, expected in writer["data"].items():
            restored = [dict(row) for row in db.execute(f"SELECT * FROM {identifier(name)} ORDER BY rowid")]
            if restored != expected:
                raise ValueError("Writer table differs after restore: " + name)
        files = sorted(set(attachments(db)))
    finally:
        db.close()
    parts = {"writer.sql.gz": packed, "cases.sql.gz": write_sql(json.loads(fetch("cases")))}
    for owner, h in files:
        data = fetch("files/" + owner + "/" + h)
        if digest(data) != h:
            raise ValueError("Evidence differs from draft")
        parts["objects/" + h] = data
    out = io.BytesIO()
    with zipfile.ZipFile(out,"w") as archive:
        for name, data in sorted(parts.items()):
            archive.writestr(zipfile.ZipInfo(name), data, compress_type=zipfile.ZIP_DEFLATED)
    return out.getvalue()


def worker_reader(origin):
    audience = origin + "/internal/recovery"
    metadata = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?"
    with urlopen(Request(metadata + urlencode({"audience": audience}), headers={"Metadata-Flavor":"Google"}),timeout=15) as r:
        token = r.read().decode()
    def fetch(resource):
        req = Request(audience + "/" + resource, headers={"Authorization":"Bearer " + token,
                      "User-Agent":"Xeroth-Atlas-Private-Recovery/1"}, method="GET" if resource.startswith("files/") else "POST")
        with urlopen(req, timeout=90) as r:
            data = r.read()
            if r.headers.get("x-atlas-sha256") != digest(data):
                raise ValueError("Invalid recovery response digest")
            return data
    return fetch


def run(bucket, offline, origin):
    from google.api_core.exceptions import PreconditionFailed
    if offline:
        checkpoints = bucket.list_blobs(prefix="verified/")
        latest = max((b.name for b in checkpoints), default=None)
        if latest is None:
            raise ValueError("No verified private backup")
        marker = bucket.get_blob(latest)
        ref = json.loads(marker.download_as_bytes(if_generation_match=marker.generation))
        h, generation = ref["sha256"], int(ref["generation"])
        if not re.fullmatch(r"[a-f0-9]{64}", h):
            raise ValueError("Invalid backup fingerprint")
        blob = bucket.blob("backups/" + h + ".zip", generation=generation)
    else:
        data = collect(worker_reader(origin))
        verify(data)
        h = digest(data)
        blob = bucket.blob("backups/" + h + ".zip")
        try:
            blob.upload_from_string(data, content_type="application/zip", if_generation_match=0)
        except PreconditionFailed:
            blob.reload()
        generation = int(blob.generation)
    stored = blob.download_as_bytes(if_generation_match=generation)
    if digest(stored) != h:
        raise ValueError("Stored recovery digest differs")
    result = {"sha256":h, "generation":generation, **verify(stored)}
    if not offline:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
        bucket.blob("verified/" + stamp + ".json").upload_from_string(json.dumps(result), content_type="application/json", if_generation_match=0)
    return result


if __name__ == "__main__":
    from google.cloud import storage
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bucket", required=True)
    p.add_argument("--offline", action="store_true")
    args = p.parse_args()
    print(json.dumps(run(storage.Client().bucket(args.bucket),args.offline,"https://atlas.xeroth.ai")))
