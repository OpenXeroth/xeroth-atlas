"""Independently reconstruct a published scientific correction and its source links."""
import json
import re
import unicodedata
from pathlib import Path

from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/scientific-correction-pack-v1.json").read_bytes())


def verify_correction(db, result, round_, manifest):
    spec = result["scientific_correction"]
    report_pin, source_pin = spec["report"], spec["original"]
    def record(pin):
        row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
        if not row:
            raise ValueError("Missing earlier record for scientific correction")
        return json.loads(row[0])["content"]
    report = record(report_pin).get("error_report")
    if not report or report["sha256"] != spec["error_sha256"] or report["target"] != source_pin:
        raise ValueError("Correction refers to a different error or original version")
    source = record(source_pin)[report["field"]].encode()
    quote = spec["quote"].encode()
    if (not quote or spec["quote"] != report["quote"] or source.find(quote) != report["offset"]
            or result["body"] != spec["statement"] or result["method"] != spec["derivation"] or result["limits"] != spec["scope"]
            or spec["statement"].strip() == spec["quote"].strip() or result["supersedes"]
            or spec["pack_sha256"] != digest(canonical(PACK))
            or digest(canonical({k:v for k,v in spec.items() if k != "sha256"})) != spec["sha256"]
            or manifest.get("correction_sha256") != spec["sha256"]):
        raise ValueError("Corrected statement differs from the accepted scope, derivation or original")
    for pin, kind in [(report_pin, "explores"), (source_pin, "corrects")]:
        if sum(r["type"] == kind and r["id"] == pin["id"] and r["revision"] == pin["revision"] for r in result["relations"]) != 1:
            raise ValueError("Missing or duplicated correction relation")
    reviews = round_.get("correction_reviews", [])
    commitments = round_["commitments"] + ([round_["senior_commitment"]] if "senior_commitment" in round_ else [])
    if ([r["commitment"] for r in reviews] != commitments or sum(r["verdict"] == "accept" for r in reviews) != 2
            or reviews[-1]["verdict"] != "accept"
            or any(r["sha256"] != spec["sha256"] or not all(r[k].strip() for k in ("comparison", "check", "scope")) for r in reviews)):
        raise ValueError("Missing independent fidelity judgements for the scientific correction")
    def normalize(text):
        return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text)).strip()
    identity = digest(canonical([report_pin, normalize(spec["statement"]), normalize(spec["scope"])]))
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_corrections(identity TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM verified_corrections WHERE identity=?", (identity,)).fetchone():
        raise ValueError("Repeated award for the same corrected statement")
    db.execute("INSERT INTO verified_corrections VALUES(?)", (identity,))
