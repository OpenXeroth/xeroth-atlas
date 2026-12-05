"""Verify the closed test-set commitment and individual calculator acceptance on recovery."""
import json
from pathlib import Path
from .records import canonical,digest
PACK=json.loads((Path(__file__).resolve().parents[1]/"schemas/calculator-trial-pack-v1.json").read_bytes())


def verify_calculator(db,result,review,manifest):
    spec=result["calculator"]
    trial=review.get("calculator_trial")
    source=spec["source_sha256"]
    if (spec["task_type"]!=40 or spec["pack_sha256"] != digest(canonical(PACK))
            or spec["class_id"] != PACK["class_id"] or spec["casebook_sha256"]!=PACK["casebook_sha256"]
            or manifest.get("calculator_sha256") != digest(canonical(spec))
            or not isinstance(trial,dict) or manifest.get("calculator_trial")!=trial
            or trial["revision"]!=review["revision"] or trial["revision"]!=result["provenance"]["snapshot"]
            or any(trial[k]!=spec[k] for k in ("class_id","source_sha256","program_sha256","casebook_sha256"))
            or trial["image"]!=PACK["runtime_image"] or trial["valid_output"] is not True
            or trial["passed"]!=PACK["count"] or trial["count"]!=PACK["count"]
            or len(result["artifacts"])!=1 or result["artifacts"][0]["purpose"]!="calculation"
            or result["artifacts"][0]["sha256"]!=source):
        raise ValueError("Calculator acceptance differs from its registered hidden tests or submitted program")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_calculators(class_id TEXT,source TEXT,PRIMARY KEY(class_id,source))")
    db.execute("INSERT INTO restored_calculators VALUES(?,?)",(spec["class_id"],spec["program_sha256"]))
