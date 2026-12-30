"""Independently verify a printed-number reproduction from its archived inputs and output."""
from decimal import Decimal
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import re

from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1]/"schemas/printed-number-pack-v1.json").read_bytes())
DECIMAL = re.compile(r"[+-]?(?:[0-9]{1,18}(?:\.[0-9]{1,18})?|\.[0-9]{1,18})(?:[eE][+-]?[0-9]{1,2})?")


def verify_reproduction(db, content, execution, records=()):
    spec = content["printed_number"]
    pin = execution["target"]
    observation = execution.get("comparison", {})
    actual = observation.get("value")
    printed = spec["printed"]
    expected = "matches"
    job = content.get("job")
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
    target = json.loads(row[0]) if row else None
    if job is not None:
        # A map task pins the paper citation, sometimes imported by this very publication.
        # Its reviewed inputs and verdict take the place of a separate source-claim award.
        if target is None:
            target = next((r for r in records if r["id"] == pin["id"] and r["revision"] == pin["revision"]), None)
        answer = job["answer"]
        expected = "matches" if answer["verdict"] == "follows" else "differs"
        versions = json.loads((Path(__file__).resolve().parents[1]/"schemas/instructions.json").read_bytes())
        url = "https://arxiv.org/abs/" + job["paper"]
        if (not target or target["kind"] != "source" or job["protocol"] != "atlas.job/1" or job["kind"] != "number"
                or not job["id"].startswith("number:" + job["paper"] + ":") or job["inputs"]["paper"] != job["paper"]
                or not any(s["url"] == url for s in target["content"]["sources"])
                or spec["pack_sha256"] != job["instructions"] or not any(v["sha256"] == job["instructions"] for v in versions["number"])
                or spec["claim_sha256"] != job["inputs_sha256"] or job["inputs_sha256"] != digest(canonical(job["inputs"]))
                or any(spec[k] != answer[k] for k in ("quantity", "unit", "printed", "conditions", "inputs"))
                or answer["verdict"] not in ("follows", "holds as a bound", "does not follow")
                or spec.get("expected", "matches") != expected):
            raise ValueError("Printed-number task differs from its reviewed inputs or answer")
    else:
        if not target or "source_claim" not in target["content"]:
            raise ValueError("Source claim unavailable during recovery")
        claim = target["content"]["source_claim"]
        numbers = re.findall(r"(?<![\w.])[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?!\w|\.\d)", claim["quote"], re.ASCII)
        if (spec["pack_sha256"] != digest(canonical(PACK)) or spec["claim_sha256"] != claim["sha256"]
                or printed not in numbers):
            raise ValueError("Printed-number evidence differs from the source claim")
    if (not DECIMAL.fullmatch(printed) or not isinstance(actual, str)
            or not DECIMAL.fullmatch(actual) or observation.get("outcome") != expected
            or len(execution["checks"]) != 1 or "milestone" in execution
            or not any(s["url"] == t["url"] for s in content["sources"] for t in target["content"]["sources"])):
        raise ValueError("Printed-number evidence differs from the source claim or required output")
    decimal = Decimal(printed)
    difference = abs(Fraction(Decimal(actual)) - Fraction(decimal))
    half_unit = Fraction(10) ** decimal.as_tuple().exponent / 2
    check = execution["checks"][0]
    raw = f'{spec["quantity"]}\t{actual}\t{spec["unit"]}\n'.encode()
    if ((difference <= half_unit) != (expected == "matches") or check["file"] != spec["file"] or len(raw) != check["stdout_bytes"]
            or hashlib.sha256(raw).hexdigest() != check["stdout_sha256"]):
        raise ValueError("Calculated output differs from the printed precision or archived fingerprint")
    if job is not None:
        return  # Map tasks close by task ID, not by the shared citation.
    db.execute("CREATE TEMP TABLE IF NOT EXISTS reproduced_paper_claims(claim TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM reproduced_paper_claims WHERE claim=?",(pin["id"],)).fetchone():
        raise ValueError("Second reproduction award for the same source claim")
    db.execute("INSERT INTO reproduced_paper_claims VALUES(?)",(pin["id"],))
