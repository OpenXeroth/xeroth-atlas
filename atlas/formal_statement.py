"""The accepted statement of a paper's claim, or of one step of a mission."""
import json

from .passages import verify_passage
from .records import canonical, digest
from .statement_checks import VERSIONS


def remembered(db):
    db.execute("""CREATE TEMP TABLE IF NOT EXISTS restored_statements(id TEXT, revision TEXT, stands_for TEXT, declaration TEXT,
        standing INTEGER, PRIMARY KEY(id,revision))""")


def verify_statement(db, result, review, acceptance):
    """The tests themselves are checked with every other opening (statement_checks.verify_proof_opening)."""
    statement = result["formal_statement"]
    pin, target = statement["claim"], statement["target"]
    source = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
    if source is None or not any(edge.get("id") == pin["id"] and edge.get("revision") == pin["revision"] for edge in result["relations"]):
        raise ValueError("The formal statement lacks the record it stands for")
    anchor = json.loads(source[0])["content"]
    checks = review.get("proof_opening", {}).get("checks", [])
    if (len(checks) != 1 or not review.get("fidelity_confirmed") or not review.get("prior_search_confirmed")
            or statement["pack_sha256"] not in VERSIONS["formal-statement"] or acceptance.get("formal_statement_sha256") != digest(canonical(statement))):
        raise ValueError("The statement was not accepted with its tests")
    remembered(db)
    declaration = checks[0]["blind_readback"]["declaration_sha256"]
    if target["id"] == "claim":
        claim, passage = anchor["source_claim"], target["source_fidelity"]
        receipt = passage["receipt"]
        verify_passage(receipt)
        if (statement["claim_sha256"] != claim["sha256"] or receipt["quote"] != claim["quote"] or receipt["offset"] != claim["offset"]
                or passage["paper"] != claim["paper"] or digest(canonical(receipt)) != claim["receipt_sha256"]
                or passage["sha256"] != claim["receipt_sha256"] or receipt["file_sha256"] != claim["file_sha256"]):
            raise ValueError("The statement differs from the claim it stands for")
        stands_for = claim["sha256"]
        if db.execute("SELECT 1 FROM restored_statements WHERE stands_for=? AND declaration=?", (stands_for, declaration)).fetchone():
            raise ValueError("Duplicate accepted statement of the same claim")
    else:
        step = next((m for m in anchor["mission"]["milestones"] if m["id"] == target["id"]), None)
        if (not step or "lean_proof" not in step["evidence"] or "formal_challenge" in step
                or statement["claim_sha256"] != digest(canonical([step["task"], step["done_when"]]))):
            raise ValueError("The statement differs from the mission step it stands for")
        stands_for = " ".join([pin["id"], target["id"], statement["claim_sha256"]])
        if db.execute("SELECT 1 FROM restored_statements WHERE stands_for=? AND standing=1", (stands_for,)).fetchone():
            raise ValueError("The step already had an accepted statement")
    db.execute("INSERT INTO restored_statements VALUES(?,?,?,?,1)", (acceptance["result"]["id"], acceptance["result"]["revision"], stands_for, declaration))
