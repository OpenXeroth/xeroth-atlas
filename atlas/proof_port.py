"""An accepted proof carried to a newer Lean: the same statement, two proofs and two receipts."""
import json

from .records import ROOT, canonical, digest, parse
from .statement_checks import accepted_by_both

PACK = json.loads((ROOT / "schemas/proof-port-pack-v1.json").read_bytes())


def verify_port(db, result, review, manifest):
    port = result["proof_port"]
    original = port["original"]
    rows = db.execute("""SELECT r.body,d.body FROM revisions r JOIN revisions d ON d.seq=r.seq AND d.kind='review_decision'
        AND json_extract(d.body,'$.content.target.id')=r.id AND json_extract(d.body,'$.content.target.revision')=r.revision
        WHERE r.id=? AND r.revision=?""", (original["id"], original["revision"])).fetchall()
    if len(rows) != 1:
        raise ValueError("A proof port requires the earlier accepted proof")
    record, decision = (parse(x)["content"] for x in rows[0])
    fixed, round_ = record["milestone"]["pack"]["body"]["fixed_theorem"], decision["referee_round"]
    old = [c for c in round_["kernel_replay"]["checks"] if c["solution_sha256"] == port["previous_solution_sha256"]]
    replay = review["kernel_replay"]
    checks = replay["checks"]
    files = [a["sha256"] for a in result["artifacts"] if a["purpose"] == "proof"]
    if (round_.get("decided_by") != "proof_checkers" or len(old) != 1 or len(checks) != 1 or files != [checks[0]["solution_sha256"]]
            or replay["target"] != original or replay["proof_port"] != digest(canonical(port))
            or not any(edge["id"] == original["id"] and edge["revision"] == original["revision"] and edge["type"] == "explores" for edge in result["relations"])
            or port["task_type"] != 13 or port["pack_sha256"] != digest(canonical(PACK))
            or port["previous_image"] != PACK["previous_image"] or port["toolchain_image"] != PACK["toolchain_image"]
            or fixed["profile"] != "standard" or digest(fixed["source"].encode()) != port["challenge_sha256"]
            or fixed["theorem"] != port["theorem"] or fixed["toolchain_image"] != port["previous_image"]
            or manifest["proof_port_sha256"] != digest(canonical(port))):
        raise ValueError("Changed proof port target, original, environment or submitted bytes")
    for check, image in ((old[0], port["previous_image"]), (checks[0], port["toolchain_image"])):
        if check["config_sha256"] != port["config_sha256"] or not accepted_by_both(check, port["theorem"], port["challenge_sha256"], image):
            raise ValueError("Both environments must have accepted a proof of the exact theorem")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_ports(statement TEXT,proof TEXT,image TEXT,PRIMARY KEY(statement,proof,image))")
    db.execute("INSERT INTO restored_ports VALUES(?,?,?)", (port["challenge_sha256"], port["previous_solution_sha256"], port["toolchain_image"]))
