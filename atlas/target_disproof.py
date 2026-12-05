"""Reconstruct the counterexample against the exact previously accepted statement."""
import json
from pathlib import Path
from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/target-disproof-pack-v1.json").read_text())


def verify_disproof(db, result, review, acceptance):
    data = result["target_disproof"]
    pin = data["statement"]
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
    if not row or not any(e["id"] == pin["id"] and e["revision"] == pin["revision"] for e in result["relations"]):
        raise ValueError("Missing original formal statement")
    registry = db.execute("SELECT 1 FROM sqlite_temp_master WHERE type='table' AND name='restored_statements'").fetchone()
    if ("formal_statement" in result or "mission" in result or not registry or not db.execute(
            "SELECT 1 FROM restored_statements WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()):
        raise ValueError("Counterexample must refer to a previously accepted statement revision")
    original = json.loads(row[0])["content"]["formal_statement"]["target"]
    target = data["target"]
    expected = {**original, "formal_challenge": {**original["formal_challenge"], "worked_values": target["formal_challenge"]["worked_values"]}}
    checks = review["proof_opening"]["checks"]
    if target != expected or len(checks) != 1:
        raise ValueError("Counterexample changes its fixed declaration or source")
    c = checks[0]
    outcome = c.get("worked_conclusion", {})
    if (outcome.get("status") != "refuted_at_input" or not review.get("fidelity_confirmed")
            or not review.get("prior_search_confirmed") or review.get("counterexample_sha256") != outcome["receipt"]["solution_sha256"]
            or not data["attribution"].strip() or data["pack_sha256"] != digest(canonical(PACK))
            or acceptance["disproof_sha256"] != digest(canonical(data))):
        raise ValueError("Missing counterexample, attribution, or new fidelity decision")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_disproofs(source TEXT,declaration TEXT,PRIMARY KEY(source,declaration))")
    key = (target["source_fidelity"]["sha256"], c["blind_readback"]["declaration_sha256"])
    if db.execute("SELECT 1 FROM restored_disproofs WHERE source=? AND declaration=?", key).fetchone():
        raise ValueError("Repeated disproof of the same source statement")
    db.execute("INSERT INTO restored_disproofs VALUES(?,?)", key)
