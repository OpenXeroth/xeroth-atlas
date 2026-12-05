"""A separate contributor reading earns credit only when the published fidelity assessment used it."""
import json
from pathlib import Path
from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/blind-contributor-pack-v1.json").read_bytes())


def verify_blind_reading(db, record, manifest, release):
    content = record["content"]
    reading = content["blind_contributor_reading"]
    use = reading["review"]
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (use["id"], use["revision"])).fetchone()
    if not row:
        raise ValueError("The earlier fidelity review that used this reading is missing")
    service = json.loads(row[0])["content"].get("mission_review", {})
    report = reading["report"]
    fingerprint = digest(canonical(report))
    if (service.get("task_type") != 7 or service.get("reference", {}).get("contributor_reading_sha256") != fingerprint
            or service["reference"].get("declaration_sha256") != report["declaration_sha256"]
            or report["declaration_sha256"] != digest(reading["declaration"].encode())
            or reading["report_sha256"] != fingerprint or reading["task_type"] != 6
            or reading["pack_sha256"] != digest(canonical(PACK)) or content["body"] != report["reading"]
            or content["outcome"] != report["conclusion"] or content["created_at"] != reading["submitted_at"]
            or content["provenance"]["snapshot"] != fingerprint
            or len(content["authors"]) != 1 or content["authors"][0]["role"] != "blind reader"
            or content["relations"] != [{**use, "type":"cites", "role":"fidelity assessment that used the independent translation"}]):
        raise ValueError("Contributor reading differs from its declaration, report or sealed use")
    expected = {"schema":PACK["version"], "publication":release, "contribution":digest(canonical([PACK["version"], fingerprint])),
                "result":{"id":record["id"],"revision":record["revision"]}, "service":reading, "proofs":[], "claim_sha256":digest(content["body"].encode())}
    if manifest != expected:
        raise ValueError("Blind reading certificate differs from the accepted contribution")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_blind_readings(report TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM restored_blind_readings WHERE report=?", (fingerprint,)).fetchone():
        raise ValueError("The same translation already has a certificate")
    db.execute("INSERT INTO restored_blind_readings VALUES(?)", (fingerprint,))
