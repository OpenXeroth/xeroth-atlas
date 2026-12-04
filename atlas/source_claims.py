"""Verify the registered scope and exact evidence for a published paper claim."""

from pathlib import Path
import re
import unicodedata
from .records import canonical, digest, parse
from .passages import verify_passage

PACK = parse((Path(__file__).resolve().parents[1] / "schemas/source-claim-pack-v1.json").read_bytes())


def verify_claim(db, record, decision, witness, awards):
    content = record["content"]
    claim = content["source_claim"]
    fixed = {k: v for k, v in claim.items() if k != "sha256"}
    source = verify_passage(witness)
    scope = [claim[k] for k in ("statement", "conditions", "definitions", "units", "regime")]
    round_ = decision["content"]["referee_round"]
    if (awards != 1 or claim["sha256"] != digest(canonical(fixed))
            or claim["protocol"] != "atlas.source-claim/1" or claim["pack_sha256"] != digest(canonical(PACK))
            or claim["receipt_sha256"] != digest(canonical(witness))
            or round_.get("source_passage_sha256") != claim["receipt_sha256"]
            or round_.get("source_claim_sha256") != claim["sha256"]
            or claim["statement"] != content["body"] or claim["paper"] != source["paper"]
            or any(claim[k] != witness[k] for k in ("file_sha256", "offset", "quote"))
            or not all(isinstance(text, str) and text.strip() for text in scope)
            or not any(s["url"] in {"https://arxiv.org/"+kind+"/"+source["paper"] for kind in ("src","abs","pdf")} for s in content["sources"])):
        raise ValueError("Archived paper claim differs from its source, scope, award or review")
    identity = digest(canonical([claim["paper"], *(re.sub(r"\s+", " ", unicodedata.normalize("NFC", text).strip()) for text in scope)]))
    db.execute("CREATE TEMP TABLE IF NOT EXISTS seen_source_claims(identity TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM seen_source_claims WHERE identity=?", (identity,)).fetchone():
        raise ValueError("A source claim with the same scope already has an accepted record")
    db.execute("INSERT INTO seen_source_claims VALUES(?)", (identity,))
