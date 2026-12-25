"""The tests that a Lean statement passed before anybody could prove it, and the proofs that the two checkers settled alone."""
import json
import re

from .lean_statement import EXAMPLE, automatic_proof, blind_text, example_files, read_statement
from .records import ROOT, canonical, digest, parse

HASH = re.compile(r"[0-9a-f]{64}")
# Every version that has been in use. The results made under an earlier one stay readable.
VERSIONS = {k: {v["sha256"] for v in versions} for k, versions in json.loads((ROOT / "schemas/instructions.json").read_text()).items()}


def config_digest(theorem):
    """The fingerprint of the comparison: this theorem, no further axiom, and both checkers."""
    policy = {"challenge_module": "Challenge", "solution_module": "Solution", "theorem_names": [theorem], "definition_names": [],
              "permitted_axioms": ["propext", "Quot.sound", "Classical.choice"], "external_kernels": {"nanoda": ["/opt/lean/bin/nanoda_bin"]}}
    return digest((json.dumps(policy, separators=(",", ":")) + "\n").encode())


def accepted_by_both(receipt, theorem, challenge, image):
    """Whether Lean and Nanoda accepted a proof of exactly this text."""
    return (receipt["theorem"] == theorem and receipt["challenge_sha256"] == challenge and receipt["toolchain_image"] == image
            and receipt["kernels"] == ["Lean", "Nanoda"] and receipt.get("trusted_module_sha256") is None and receipt["config_sha256"] == config_digest(theorem)
            and all(HASH.fullmatch(receipt.get(k) or "") for k in ("solution_sha256", "solution_export_sha256", "challenge_export_sha256")))


def verify_check(check, fixed):
    """Make again every text that was tested, and compare."""
    source, profile, image = fixed["source"], fixed["profile"], fixed["toolchain_image"]
    if (digest(source.encode()) != fixed["sha256"] or read_statement(source)[0] != fixed["theorem"] or check["theorem"] != fixed["theorem"]
            or check["challenge_sha256"] != fixed["sha256"] or check["toolchain_image"] != image or check["status"] != "closure_unestablished"
            or not check.get("challenge_export_sha256") or check["candidate_sha256"] != digest(automatic_proof(source, profile).encode())):
        raise ValueError("The tested statement differs from the fixed one")
    challenge, solution = example_files(source, fixed["example"])
    example = check["worked_instance"]
    if (example["protocol"] != "atlas.lean-example/1" or example["status"] != "verified" or example["challenge_sha256"] != digest(challenge.encode())
            or example["solution_sha256"] != digest(solution.encode()) or example["receipt"]["solution_sha256"] != example["solution_sha256"]
            or not accepted_by_both(example["receipt"], EXAMPLE, example["challenge_sha256"], image)):
        raise ValueError("The worked example of the statement was not accepted by both checkers")
    reading = check["blind_readback"]
    if (reading["protocol"] != "atlas.blind-reading/2" or reading["status"] != "read" or reading["declaration"] != blind_text(source)
            or reading["declaration_sha256"] != digest(reading["declaration"].encode()) or reading["instructions_sha256"] not in VERSIONS["blind-reading"]
            or set(reading["report"]) != {"reading", "assumptions", "conclusion", "limits"} or not all(v.strip() for v in reading["report"].values())):
        raise ValueError("The blind reading differs from the statement")
    search = check["prior_search"]
    names = [fixed["theorem"], fixed["theorem"].split(".")[-1], *fixed.get("search_names", [])]
    if search["native_proof"] is not None or any(q["more"] for q in search["results"]) or [q["query"] for q in search["results"]] != list(dict.fromkeys(names)):
        raise ValueError("The search for an earlier proof is missing")


def verify_proof_opening(opening, targets):
    """Every fixed statement of the record has its own tests."""
    checks = opening["checks"]
    fixed = {t["id"]: t["formal_challenge"] for t in targets if t.get("formal_challenge")}
    if not checks or digest(canonical(checks)) != opening["sha256"] or sorted(c["milestone"] for c in checks) != sorted(fixed):
        raise ValueError("The tests differ from the fixed statements of this record")
    for c in checks:
        verify_check(c, fixed[c["milestone"]])


def verify_proof(db, result, decision):
    """A proof that no reviewer read. The two checkers accepted it for a statement that was tested and accepted before."""
    review = decision["referee_round"]
    pin = review["prior_proof_qualification"]["statement"]
    step, replay = result["milestone"], review["kernel_replay"]
    pack = step["pack"]["body"]
    rows = db.execute("""SELECT r.body,d.body FROM revisions r JOIN revisions d ON d.seq=r.seq AND d.kind='review_decision'
        AND json_extract(d.body,'$.content.target.id')=r.id AND json_extract(d.body,'$.content.target.revision')=r.revision
        WHERE r.id=? AND r.revision=?""", (pin["id"], pin["revision"])).fetchall()
    if len(rows) != 1:
        raise ValueError("Missing the one earlier decision that fixed this statement")
    record, earlier = (parse(x)["content"] for x in rows[0])
    own, round_ = record.get("formal_statement"), earlier["referee_round"]
    item = own["target"] if own else next(m for m in record["mission"]["milestones"] if m["id"] == step["id"])
    fixed, opening = item["formal_challenge"], round_["proof_opening"]
    check = next(c for c in opening["checks"] if c["milestone"] == item["id"])
    verify_check(check, fixed)
    if own:
        standing = db.execute("SELECT 1 FROM restored_statements WHERE id=? AND revision=? AND standing=1", (pin["id"], pin["revision"])).fetchone()
        if (not standing or own["claim"] != pack["target"] or item["id"] != step["id"] or pack.get("statement") != pin
                or not any(e["type"] == "requires" and {"id": e["id"], "revision": e["revision"]} == pin for e in result["relations"])):
            raise ValueError("The proof names another statement than the accepted one of its step")
    elif pin != pack["target"]:
        raise ValueError("The proof belongs to another mission")
    expected = dict(statement=pin, opening_sha256=digest(canonical(opening["checks"])), challenge_sha256=fixed["sha256"], declaration_sha256=check["blind_readback"]["declaration_sha256"],
                    worked_proof_sha256=check["worked_instance"]["solution_sha256"], prior_search_sha256=digest(canonical(check["prior_search"])))
    files = sorted(a["sha256"] for a in result["artifacts"] if a["purpose"] == "proof")
    if (review["prior_proof_qualification"] != expected or opening["sha256"] != expected["opening_sha256"] or round_["verdict"] != "accept"
            or len(set(round_["commitments"])) != 2 or not round_.get("fidelity_confirmed") or not round_.get("prior_search_confirmed")
            or review["commitments"] or review["verdict"] != "accept" or decision["basis"] != "proof_checkers" or step["evidence_kind"] != "lean_proof"
            or pack["fixed_theorem"] != fixed or replay["target"] != pack["target"] or replay["milestone"] != step["id"]
            or not any(e["type"] == "explores" and {"id": e["id"], "revision": e["revision"]} == pack["target"] for e in result["relations"])
            or not files or files != sorted(c["solution_sha256"] for c in replay["checks"])
            or not all(accepted_by_both(c, fixed["theorem"], fixed["sha256"], fixed["toolchain_image"]) for c in replay["checks"])):
        raise ValueError("The proof was not settled against its fixed statement")
