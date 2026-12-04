"""Recover one independently reviewed comparison to a published measurement interval."""
import json
import re
import unicodedata
from decimal import Decimal
from pathlib import Path

from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/measurement-pack-v1.json").read_bytes())


def verify_measurement(db, result, round_, manifest, records):
    m = result["measurement"]
    target = m["target"]
    source = next((r["content"] for r in records if r["id"] == target["id"] and r["revision"] == target["revision"]), None)
    if source is None:
        row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (target["id"], target["revision"])).fetchone()
        if row is None:
            raise ValueError("Missing fixed prediction")
        source = json.loads(row[0])["content"]
    text = source.get(m["field"])
    quote = m["quote"].encode()
    if not isinstance(text, str) or not quote or text.encode().find(quote) != m["offset"] or text.encode().find(quote, m["offset"]+1) != -1:
        raise ValueError("Measurement quote differs from the exact source revision")
    if not all(re.fullmatch(r"-?(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,18})?", m[key]) for key in ("prediction","low","high")):
        raise ValueError("Invalid measurement scalar")
    point, low, high = (Decimal(m[key]) for key in ("prediction","low","high"))
    outcome = "inside_reported_interval" if low <= point <= high else "outside_reported_interval"
    if (low >= high or m["outcome"] != outcome
            or m["pack_sha256"] != digest(canonical(PACK))
            or m["sha256"] != digest(canonical({k:v for k,v in m.items() if k != "sha256"}))
            or manifest.get("measurement_sha256") != m["sha256"]
            or not any(s["url"]==m["report"] and s["locator"]==m["locator"] for s in result["sources"])
            or not {"explores","requires"} <= {e["type"] for e in result["relations"] if all(e[k]==target[k] for k in ("id","revision"))}):
        raise ValueError("Measurement result differs from its fixed inputs or acceptance")
    commitments = round_["commitments"] + ([round_["senior_commitment"]] if round_.get("senior_commitment") else [])
    reviews = round_["measurement_reviews"]
    if ([r["commitment"] for r in reviews] != commitments or len(reviews) not in (2,3)
            or sum(r["verdict"]=="accept" for r in reviews) != 2 or reviews[-1]["verdict"]!="accept"
            or any(r["sha256"]!=m["sha256"] or not all(r[k].strip() for k in ("provenance","comparison","independence")) for r in reviews)):
        raise ValueError("Missing independent measurement assessments")
    # Construct the scaled integer without Decimal's default 28-digit arithmetic precision.
    whole, _, fraction = m["prediction"].lstrip("-").partition(".")
    scaled = int(whole + fraction.ljust(18,"0")) * (-1 if m["prediction"].startswith("-") else 1)
    identity = digest(canonical([target,m["dataset"],m["version"],unicodedata.normalize("NFC",m["quantity"]).strip().lower(),str(scaled)]))
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_measurements(identity TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM verified_measurements WHERE identity=?", (identity,)).fetchone():
        raise ValueError("Repeated award for the same comparison")
    db.execute("INSERT INTO verified_measurements VALUES(?)", (identity,))
