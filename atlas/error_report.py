"""Verify a finding against its original revision, independent opinions and optional calculation."""
import json
import re
import unicodedata
from pathlib import Path

from .prior_work import verify_omission
from .records import canonical, digest

SCHEMAS = Path(__file__).resolve().parents[1] / "schemas"
PACKS = {digest(canonical(p)): p for p in (json.loads((SCHEMAS / f"error-report-pack-v{n}.json").read_bytes()) for n in (1, 2, 3))}


def verify_error_report(db, result, decision, manifest, records, store):
    report = result["error_report"]
    target = report["target"]
    source = next((r["content"] for r in records if r["id"] == target["id"] and r["revision"] == target["revision"]), None)
    if source is None:
        row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (target["id"], target["revision"])).fetchone()
        if row is None:
            raise ValueError("Missing original error report revision")
        source = json.loads(row[0])["content"]
    text = source.get(report["field"])
    pack = PACKS.get(report["pack_sha256"], {"fields": [], "evidence": []})
    if report["field"] not in pack["fields"] or report["kind"] not in pack["evidence"] or not isinstance(text, str):
        raise ValueError("Missing quoted scientific field")
    raw, quote = text.encode(), report["quote"].encode()
    at = raw.find(quote)
    normalized = re.sub(r"\s+", " ", unicodedata.normalize("NFC", report["statement"])).strip()
    identity = digest(canonical([target, report["field"], report["quote"], normalized]))
    if (not quote or at < 0 or at != report["offset"] or raw.find(quote, at + 1) != -1
            or report["identity"] != identity
            or digest(canonical({k: v for k, v in report.items() if k != "sha256"})) != report["sha256"]
            or manifest.get("error_report_sha256") != report["sha256"]
            or not any(r["type"] == "explores" and r["id"] == target["id"] and r["revision"] == target["revision"] for r in result["relations"])):
        raise ValueError("Error report differs from its source or accepted evidence")
    if "prior_omission" in report:
        verify_omission(db,source,report["prior_omission"])
    commitments = decision["commitments"] + ([decision["senior_commitment"]] if "senior_commitment" in decision else [])
    reviews = decision.get("error_reviews", [])
    if ([r["commitment"] for r in reviews] != commitments
            or sum(r["outcome"] == "confirmed" for r in reviews) != 2 or reviews[-1]["outcome"] != "confirmed"
            or any(r["sha256"] != report["sha256"] or not all(r[k].strip() for k in ("check", "alternative", "prior")) for r in reviews)):
        raise ValueError("Missing independent confirmation of the actual error")
    if report["kind"] == "numerical_recheck":
        h = report.get("numerical_receipt")
        if not h or h != manifest.get("numerical_receipt") or not any(a["sha256"] == h and a["purpose"] == "checker_receipt" for a in result["artifacts"]):
            raise ValueError("Missing reproducible calculation for numerical error")
        from .numerical import check_receipt
        receipt = json.loads(store.get(f"objects/sha256/{h[:2]}/{h}"))
        check_receipt(receipt)
        if receipt["input"]["expected"] != "incompatible" or not any(s["url"] == receipt["source"] and s["locator"] == receipt["locator"] for s in result["sources"]):
            raise ValueError("Calculation does not establish the recorded incompatibility")
    elif "numerical_receipt" in report:
        raise ValueError("Unexpected error evidence")
    if ("counterexample" in report) != (report["kind"] == "lean_counterexample"):
        raise ValueError("A Lean counterexample needs its statement")
    if "counterexample" in report:
        fixed = report["counterexample"]
        checks = decision.get("kernel_replay", {}).get("checks", [])
        proofs = [a["sha256"] for a in result["artifacts"] if a["purpose"] == "proof"]
        if (digest(fixed["source"].encode()) != fixed["sha256"] or decision["kernel_replay"].get("error_report") != report["sha256"]
                or len(proofs) != 1 or [c["solution_sha256"] for c in checks] != proofs
                or any(checks[0][k] != fixed[v] for k, v in (("challenge_sha256", "sha256"), ("theorem", "theorem"), ("toolchain_image", "toolchain_image")))
                or checks[0]["kernels"] != ["Lean", "Nanoda"] or not all(r.get("lean", "").strip() for r in reviews)):
            raise ValueError("Lean has not checked this counterexample to the printed statement")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_errors(identity TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM verified_errors WHERE identity=?", (identity,)).fetchone():
        raise ValueError("Repeated award for the same error")
    db.execute("INSERT INTO verified_errors VALUES(?)", (identity,))
