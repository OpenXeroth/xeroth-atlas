"""Verify the registered scope and exact evidence for a published paper claim."""

from pathlib import Path
import re
import unicodedata
from .records import canonical, digest, parse
from .passages import verify_passage

SCHEMAS = Path(__file__).resolve().parents[1] / "schemas"
PACKS = {name: parse((SCHEMAS / filename).read_bytes()) for name, filename in (
    ("source_claim", "source-claim-pack-v1.json"), ("reading_gap", "reading-gap-pack-v1.json")
)}
# ECMAScript whitespace used by the issuing Worker, including BOM and line separators.
WHITE = re.compile("[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+")


def verify_reading(db, kind, record, decision, witness, awards, *, certified=True):
    content = record["content"]
    reading = content[kind]
    fixed = {k: v for k, v in reading.items() if k != "sha256"}
    source = verify_passage(witness)
    pack = PACKS[kind]
    if kind == "source_claim":
        if reading["statement"] != content["body"] or reading["protocol"] != "atlas.source-claim/1":
            raise ValueError("The recorded claim differs from the published assertion")
        scope = [reading[k] for k in ("statement", "conditions", "definitions", "units", "regime")]
    else:
        if reading["protocol"] != "atlas.reading-gap/1" or reading["kind"] not in pack["reasons"] or not reading["search"].strip() or not reading["limit"].strip():
            raise ValueError("Invalid reading gap evidence or reason")
        scope = [reading[k] for k in ("kind", "item", "locator")]
    round_ = decision["content"]["referee_round"]
    if (awards != int(certified) or reading["sha256"] != digest(canonical(fixed))
            or reading["pack_sha256"] != digest(canonical(pack))
            or reading["receipt_sha256"] != digest(canonical(witness))
            or round_.get("source_passage_sha256") != reading["receipt_sha256"]
            or round_.get(kind+"_sha256") != reading["sha256"]
            or reading["paper"] != source["paper"]
            or any(reading[k] != witness[k] for k in ("file_sha256", "offset", "quote"))
            or not all(isinstance(text, str) and text.strip() for text in scope)
            or not any(s["url"] in {"https://arxiv.org/"+t+"/"+source["paper"] for t in ("src","abs","pdf")} for s in content["sources"])):
        raise ValueError("Archived paper reading differs from its source, scope, award or review")
    identity = digest(canonical([reading["paper"], *(WHITE.sub(" ", unicodedata.normalize("NFC", text)).strip(" ") for text in scope)]))
    db.execute("CREATE TEMP TABLE IF NOT EXISTS seen_paper_readings(kind TEXT, identity TEXT, PRIMARY KEY(kind,identity))")
    if db.execute("SELECT 1 FROM seen_paper_readings WHERE kind=? AND identity=?", (kind,identity)).fetchone():
        raise ValueError("This scoped paper reading already has an accepted record")
    db.execute("INSERT INTO seen_paper_readings VALUES(?,?)", (kind,identity))
