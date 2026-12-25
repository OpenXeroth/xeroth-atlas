"""A Lean proof that an accepted statement is false, and what two reviewers say it means."""
import json

from .formal_statement import remembered
from .lean_statement import DISPROOF, disproof_files
from .records import canonical, digest
from .statement_checks import VERSIONS, accepted_by_both


def verify_disproof(db, result, review, acceptance):
    data = result["target_disproof"]
    pin = data["statement"]
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
    remembered(db)
    if (not row or not any(e["id"] == pin["id"] and e["revision"] == pin["revision"] for e in result["relations"])
            or not db.execute("SELECT 1 FROM restored_statements WHERE id=? AND revision=? AND standing=1", (pin["id"], pin["revision"])).fetchone()):
        raise ValueError("A disproof needs an accepted statement that still stands")
    fixed, target = json.loads(row[0])["content"]["formal_statement"]["target"]["formal_challenge"], data["counterexample"]
    challenge = disproof_files(fixed["source"], "")[0]
    if target != dict(theorem=DISPROOF, source=challenge, profile=fixed["profile"], toolchain_image=fixed["toolchain_image"], sha256=digest(challenge.encode())):
        raise ValueError("The disproof is about another statement")
    replay, marks = review["kernel_replay"], review["disproof_reviews"]
    seals = review["commitments"] + ([review["senior_commitment"]] if review.get("senior_commitment") else [])
    files = [a["sha256"] for a in result["artifacts"] if a["purpose"] == "proof"]
    if (replay.get("disproof") != pin or len(replay["checks"]) != 1 or files != [replay["checks"][0]["solution_sha256"]]
            or not accepted_by_both(replay["checks"][0], DISPROOF, target["sha256"], target["toolchain_image"])):
        raise ValueError("Both checkers have to accept the disproof")
    if ([m["commitment"] for m in marks] != seals or any(m["sha256"] != digest(canonical(data)) or not m["comparison"].strip() for m in marks)
            or sum("meaning" in m for m in marks) < 2 or not data["attribution"].strip() or data["pack_sha256"] not in VERSIONS["target-disproof"]
            or acceptance["disproof_sha256"] != digest(canonical(data))):
        raise ValueError("The disproof lacks its attribution or the comparison by its reviewers")
    db.execute("UPDATE restored_statements SET standing=0 WHERE id=? AND revision=?", (pin["id"], pin["revision"]))
