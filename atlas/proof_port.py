"""Recover both attributed proof revisions and verify the two kernel receipts."""
import json
from pathlib import Path
from .records import canonical, digest

ROOT = Path(__file__).resolve().parents[1]
PACK = json.loads((ROOT / "schemas/proof-port-pack-v1.json").read_bytes())


def remember_original(db, result, receipt):
    db.execute("CREATE TEMP TABLE IF NOT EXISTS original_port_proofs(id TEXT,rev TEXT,contribution TEXT,checks TEXT,PRIMARY KEY(id,rev))")
    db.execute("INSERT INTO original_port_proofs VALUES(?,?,?,?)",
               (result["id"], result["revision"], receipt["contribution"], json.dumps(receipt["kernel_replay"]["checks"])))


def verify_port(db, result, review, manifest):
    port = result["proof_port"]
    original = port["original"]
    args = (original["id"], original["revision"])
    table = db.execute("SELECT 1 FROM sqlite_temp_master WHERE name='original_port_proofs'").fetchone()
    saved = table and db.execute("SELECT contribution,checks FROM original_port_proofs WHERE id=? AND rev=?", args).fetchone()
    if not saved or saved[0] != port["contribution"]:
        raise ValueError("A proof port requires the earlier, qualified author's acceptance")
    record = json.loads(db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", args).fetchone()[0])
    fixed = record["content"]["milestone"]["pack"]["body"]["fixed_theorem"]
    old = [r for r in json.loads(saved[1]) if r["solution_sha256"] == port["previous_solution_sha256"]]
    replay = review["kernel_replay"]
    checks = replay["checks"]
    files = [a["sha256"] for a in result["artifacts"] if a["purpose"] == "proof"]
    if (len(old) != 1 or len(checks) != 1 or files != [checks[0]["solution_sha256"]]
            or replay["target"] != original or replay["proof_port"] != saved[0]
            or not any(edge["id"] == args[0] and edge["revision"] == args[1] and edge["type"] == "explores"
                       for edge in result["relations"])
            or port["task_type"] != 13 or port["pack_sha256"] != digest(canonical(PACK))
            or port["previous_image"] != PACK["previous_image"] or port["toolchain_image"] != PACK["toolchain_image"]
            or fixed["profile"] != "standard" or digest(fixed["source"].encode()) != port["challenge_sha256"]
            or fixed["theorem"] != port["theorem"] or fixed["toolchain_image"] != port["previous_image"]
            or manifest["proof_port_sha256"] != digest(canonical(port))):
        raise ValueError("Changed proof port target, original, environment or submitted bytes")
    for r, image in [(old[0],port["previous_image"]),(checks[0],port["toolchain_image"])]:
        if (r["toolchain_image"] != image or r["kernels"] != ["Lean","Nanoda"] or r.get("trusted_module_sha256")
                or any(r[k] != port[k] for k in ("challenge_sha256","config_sha256","theorem"))):
            raise ValueError("Both verified environments must agree on the exact theorem")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_ports(statement TEXT,proof TEXT,image TEXT,PRIMARY KEY(statement,proof,image))")
    db.execute("INSERT INTO restored_ports VALUES(?,?,?)",(port["challenge_sha256"],port["previous_solution_sha256"],port["toolchain_image"]))
