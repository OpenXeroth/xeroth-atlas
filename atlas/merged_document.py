"""Reconstruct an accepted document from its archived bytes and recorded GitHub observation."""
import hashlib
import re

from .records import canonical, digest


def verify_document(db, record, manifest, publication, store):
    c = record["content"]
    e = c["merged_document"]
    if (e["task_type"] != 41 or e["repository"] != "OpenXeroth/xeroth-atlas" or e["repository_id"] != 1475831837
            or not re.fullmatch(r"(?:README\.md|CONTRIBUTING\.md|docs/(?:[\w-]+/)*[\w-]+\.md)", e["path"])
            or not e["changes"] or len({x["commit"] for x in e["changes"]}) != len(e["changes"])
            or any(x["additions"] + x["deletions"] <= 0 for x in e["changes"])):
        raise ValueError("Invalid merged document evidence")
    h = e["sha256"]
    raw = store.get(f"objects/sha256/{h[:2]}/{h}")
    git_object = b"blob " + str(len(raw)).encode() + b"\0" + raw
    if (digest(raw) != h or len(raw) != e["bytes"] or hashlib.sha1(git_object).hexdigest() != e["blob"]
            or len(c["artifacts"]) != 1 or c["artifacts"][0]["sha256"] != h
            or c["created_at"] != e["merged_at"] or c["provenance"]["snapshot"] != digest(canonical(e))):
        raise ValueError("Merged Git document differs from the archive")
    schema = "atlas.merged-document/1"
    contribution = digest(canonical([schema, e["repository_id"], e["github_id"], e["path"], e["blob"]]))
    expected = dict(schema=schema, publication=publication, contribution=contribution,
                    result={"id": record["id"], "revision": record["revision"]}, service=e, proofs=[], claim_sha256=digest(c["body"].encode()))
    if manifest != expected:
        raise ValueError("Merged document entitlement differs from its evidence")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_guides(github_id INTEGER, pr INTEGER, path TEXT, month TEXT, UNIQUE(github_id,pr,path))")
    month = e["merged_at"][:7]
    if db.execute("SELECT COUNT(*) FROM restored_guides WHERE github_id=? AND month=?", (e["github_id"], month)).fetchone()[0] >= 4:
        raise ValueError("Document credit exceeds monthly limit")
    db.execute("INSERT INTO restored_guides VALUES(?,?,?,?)", (e["github_id"], e["pull"], e["path"], month))
