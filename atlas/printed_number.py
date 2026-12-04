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


def verify_reproduction(db, content, execution):
    spec = content["printed_number"]
    pin = execution["target"]
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"],pin["revision"])).fetchone()
    if row is None:
        raise ValueError("Source claim unavailable during recovery")
    target = json.loads(row[0])["content"]
    claim = target["source_claim"]
    observation = execution.get("comparison", {})
    actual = observation.get("value")
    printed = spec["printed"]
    numbers = re.findall(r"(?<![\w.])[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?!\w|\.\d)", claim["quote"], re.ASCII)
    if (spec["pack_sha256"] != digest(canonical(PACK)) or spec["claim_sha256"] != claim["sha256"]
            or printed not in numbers or not DECIMAL.fullmatch(printed) or not isinstance(actual,str)
            or not DECIMAL.fullmatch(actual) or observation.get("outcome") != "matches"
            or len(execution["checks"]) != 1 or "milestone" in execution
            or not any(s["url"] == t["url"] for s in content["sources"] for t in target["sources"])):
        raise ValueError("Printed-number evidence differs from the source claim or required output")
    decimal = Decimal(printed)
    difference = abs(Fraction(Decimal(actual)) - Fraction(decimal))
    half_unit = Fraction(10) ** decimal.as_tuple().exponent / 2
    check = execution["checks"][0]
    raw = f'{spec["quantity"]}\t{actual}\t{spec["unit"]}\n'.encode()
    if (difference > half_unit or check["file"] != spec["file"] or len(raw) != check["stdout_bytes"]
            or hashlib.sha256(raw).hexdigest() != check["stdout_sha256"]):
        raise ValueError("Calculated output differs from the printed precision or archived fingerprint")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS reproduced_paper_claims(claim TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM reproduced_paper_claims WHERE claim=?",(pin["id"],)).fetchone():
        raise ValueError("Second reproduction award for the same source claim")
    db.execute("INSERT INTO reproduced_paper_claims VALUES(?)",(pin["id"],))
