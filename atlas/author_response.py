"""Verify the published exchange against the previously confirmed report and original investigation."""
import json
from pathlib import Path
from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/author-response-pack-v1.json").read_bytes())


def verify_response(db, result, review, manifest):
    spec = result["author_response"]
    report_pin = spec["report"]
    original_pin = spec["original"]
    tables = db.execute("SELECT 1 FROM sqlite_temp_master WHERE name='confirmed_report_revisions'").fetchone()
    if not tables or not db.execute("SELECT 1 FROM confirmed_report_revisions WHERE id=? AND revision=?",
                                     (report_pin["id"], report_pin["revision"])).fetchone():
        raise ValueError("A reply requires the earlier acceptance of this exact error report")
    def cited(pin):
        if sum(r["type"] == "cites" and r["id"] == pin["id"] and r["revision"] == pin["revision"]
               for r in result["relations"]) != 1:
            raise ValueError("Exchange lacks its exact report or original work")
        row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"],pin["revision"])).fetchone()
        if not row:
            raise ValueError("Author exchange cites unavailable work")
        return json.loads(row[0])["content"]
    report = cited(report_pin)["error_report"]
    original = cited(original_pin)
    if (report["target"] != original_pin or report["sha256"] != spec["error_sha256"] or
            not original["authors"] or original["authors"][0]["name"] != spec["respondent"] or
            spec["consent"] != "publish" or spec["answered"] < spec["asked"] or
            not spec["question"].strip() or not spec["reply"].strip() or spec["pack_sha256"] != digest(canonical(PACK)) or
            spec["sha256"] != digest(canonical({k:v for k,v in spec.items() if k != "sha256"})) or
            spec["sha256"] != manifest["author_response_sha256"]):
        raise ValueError("The exchange differs from its confirmed report, original author or released text")
    votes = review["commitments"] + ([review["senior_commitment"]] if review.get("senior_commitment") else [])
    comparisons = review["response_reviews"]
    if ([x["commitment"] for x in comparisons] != votes or
            any(x["sha256"] != spec["sha256"] or not x["comparison"].strip() for x in comparisons)):
        raise ValueError("Acceptance lacks the sealed comparisons of this response")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_author_exchanges(exchange TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM restored_author_exchanges WHERE exchange=?", (spec["exchange"],)).fetchone():
        raise ValueError("The same author exchange has received a second entitlement")
    db.execute("INSERT INTO restored_author_exchanges VALUES(?)",(spec["exchange"],))
