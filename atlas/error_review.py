"""Reconstruct a referee's certificate for a private error assessment from the public release."""
import json
from pathlib import Path

from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/error-review-pack-v1.json").read_bytes())

def verify_error_service(db, record, manifest, release):
    c = record["content"]
    service = c["error_review"]
    seal = service["assessment"]
    expected_edge = {**service["target"], "type": "cites", "role": "scientific revision examined by the error referee"}
    if (service["task_type"] != 19 or service["pack_sha256"] != digest(canonical(PACK))
            or c["field"] != service["field"] or c["created_at"] != service["submitted_at"]
            or c["provenance"]["snapshot"] != seal or len(c["authors"]) != 1
            or c["authors"][0]["role"] != "error referee" or c["relations"] != [expected_edge]
            or c["sources"] or c["artifacts"] or c["supersedes"]):
        raise ValueError("Error referee receipt differs from its scientific target or submitted assessment")
    expected = {"schema":PACK["version"],"publication":release,
                "contribution":digest(canonical([PACK["version"],seal])),
                "result":{"id":record["id"],"revision":record["revision"]},"service":service,
                "proofs":[],"claim_sha256":digest(c["body"].encode())}
    if manifest != expected:
        raise ValueError("Error referee manifest differs from the published service")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_error_services(scope TEXT PRIMARY KEY,assessment TEXT UNIQUE)")
    if db.execute("SELECT 1 FROM verified_error_services WHERE scope=? OR assessment=?", (service["scope"],seal)).fetchone():
        raise ValueError("Duplicate error referee service")
    db.execute("INSERT INTO verified_error_services VALUES(?,?)", (service["scope"],seal))
