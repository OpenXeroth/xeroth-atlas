"""Verify the archived attribution of one submitted GitHub review."""
from datetime import datetime
import re

from .records import canonical, digest


def verify_maintainer_review(db, record, receipt, publication):
    content = record["content"]
    evidence = content["maintainer_review"]
    ids = evidence["participants"]
    if (evidence["task_type"] != 38 or evidence["repository"] != "OpenXeroth/xeroth-atlas"
            or evidence["repository_id"] != 1475831837
            or any(type(n) is not int or n <= 0 for n in [*ids, evidence["pull"], evidence["review"], evidence["reviewer"]])
            or ids != sorted(set(ids)) or evidence["submitter"] not in ids or evidence["reviewer"] in ids
            or evidence["state"] not in ("COMMENTED", "APPROVED", "CHANGES_REQUESTED", "DISMISSED")
            or any(not re.fullmatch("[a-f0-9]{40}", evidence[k]) for k in ("observed_head", "reviewed_commit"))
            or any(not re.fullmatch("[a-f0-9]{64}", evidence[k]) for k in ("body_sha256", "commit_list_sha256"))
            or datetime.fromisoformat(evidence["appointed_at"].replace("Z", "+00:00")) > datetime.fromisoformat(evidence["submitted_at"].replace("Z", "+00:00"))
            or content["created_at"] != evidence["submitted_at"]
            or content["provenance"]["snapshot"] != digest(canonical(evidence))):
        raise ValueError("Invalid maintainer or GitHub review evidence")
    h = evidence["written_sha256"]
    if not re.fullmatch("[a-f0-9]{64}", h):
        raise ValueError("Invalid review text fingerprint")
    written = evidence["written"]
    comments = written["inline"]
    if (digest(canonical(written)) != h or digest(written["body"].encode()) != evidence["body_sha256"]
            or len(comments) != evidence["inline_comments"] or len({c["id"] for c in comments}) != len(comments)
            or len(canonical(written)) > 2*1024*1024):
        raise ValueError("Written review differs from archived evidence")
    schema = "atlas.maintainer-review/1"
    subject = [schema, evidence["repository_id"], evidence["pull"], evidence["reviewer"], evidence["reviewed_commit"]]
    expected = dict(schema=schema, publication=publication, contribution=digest(canonical(subject)),
                    result={"id": record["id"], "revision": record["revision"]}, service=evidence,
                    proofs=[], claim_sha256=digest(content["body"].encode()))
    if receipt != expected:
        raise ValueError("Review entitlement differs from the submitted review")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_maintainer_reviews(review INTEGER PRIMARY KEY, contribution TEXT UNIQUE)")
    db.execute("INSERT INTO restored_maintainer_reviews VALUES(?,?)", (evidence["review"], receipt["contribution"]))
