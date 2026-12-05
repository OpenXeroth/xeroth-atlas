"""Verify a standalone statement against its previously accepted source claim."""
import json
from pathlib import Path
from .records import canonical, digest
from .passages import verify_passage

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/formal-statement-pack-v1.json").read_text())


def verify_statement(db, result, review, acceptance):
    statement = result["formal_statement"]
    pin = statement["claim"]
    source = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
    if source is None or not any(edge.get("id") == pin["id"] and edge.get("revision") == pin["revision"] for edge in result["relations"]):
        raise ValueError("The formal statement lacks its recorded original claim")
    claim = json.loads(source[0])["content"]["source_claim"]
    target = statement["target"]
    passage = target["source_fidelity"]
    receipt = passage["receipt"]
    verify_passage(receipt)
    checks = review.get("proof_opening", {}).get("checks", [])
    if (len(checks) != 1 or checks[0]["milestone"] != "claim" or target["id"] != "claim"
            or not checks[0].get("challenge_export_sha256")
            or not review.get("fidelity_confirmed") or not review.get("prior_search_confirmed")
            or checks[0].get("worked_instance", {}).get("status") != "verified"
            or checks[0].get("blind_readback", {}).get("status") != "read"
            or checks[0].get("fidelity_sha256") != passage["sha256"]
            or statement["pack_sha256"] != digest(canonical(PACK)) or statement["claim_sha256"] != claim["sha256"]
            or receipt["quote"] != claim["quote"] or receipt["offset"] != claim["offset"]
            or passage["paper"] != claim["paper"] or digest(canonical(receipt)) != claim["receipt_sha256"]
            or passage["sha256"] != claim["receipt_sha256"] or receipt["file_sha256"] != claim["file_sha256"]
            or acceptance.get("formal_statement_sha256") != digest(canonical(statement))):
        raise ValueError("The statement differs from its source, admission, or reviewed declaration")
    key = (claim["sha256"], checks[0]["blind_readback"]["declaration_sha256"])
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_statements(claim TEXT, declaration TEXT, id TEXT, revision TEXT, PRIMARY KEY(claim,declaration), UNIQUE(id,revision))")
    if db.execute("SELECT 1 FROM restored_statements WHERE claim=? AND declaration=?", key).fetchone():
        raise ValueError("Duplicate accepted statement of the same claim")
    db.execute("INSERT INTO restored_statements VALUES(?,?,?,?)", (*key, acceptance["result"]["id"], acceptance["result"]["revision"]))
