"""Reconstruct each explained paragraph from its named, immutable source revision."""
import json
import re
import unicodedata
from pathlib import Path

from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/explanation-pack-v1.json").read_bytes())


def verify_explanation(db, result, decision, manifest, release_records):
    spec = result["explanation"]
    target = spec["target"]
    source = next((r["content"] for r in release_records if r["id"] == target["id"] and r["revision"] == target["revision"]), None)
    if source is None:
        row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (target["id"], target["revision"])).fetchone()
        if row is None:
            raise ValueError("Missing explanation source revision")
        source = json.loads(row[0])["content"]
    body = {key:value for key,value in spec.items() if key != "sha256"}
    paragraphs = [s.strip() for s in result["body"].split("\n") if s.strip()]
    if (digest(canonical(body)) != spec["sha256"] or spec["pack_sha256"] != digest(canonical(PACK))
            or manifest.get("explanation_sha256") != spec["sha256"]
            or not any(e["id"]==target["id"] and e["revision"]==target["revision"] and e["type"]=="explores" for e in result["relations"])
            or paragraphs != [a["paragraph"] for a in spec["anchors"]]):
        raise ValueError("Explanation differs from the audited paragraphs or source revision")
    for a in spec["anchors"]:
        value = source.get(a["field"])
        if a["field"] not in PACK["fields"] or not isinstance(value,str):
            raise ValueError("Explanation references an unknown text field")
        raw, quote = value.encode(), a["quote"].encode()
        at = raw.find(quote)
        if at != a["offset"] or raw.find(quote,at+1) != -1:
            raise ValueError("Explanation extract differs from the source bytes")
    commitments = decision["commitments"] + ([decision["senior_commitment"]] if decision.get("senior_commitment") else [])
    reviews = decision.get("explanation_reviews", [])
    if ([r["commitment"] for r in reviews] != commitments or any(r["sha256"]!=spec["sha256"]
            or len(r["comparisons"])!=len(paragraphs) for r in reviews)):
        raise ValueError("Missing paragraph-level explanation reviews")
    normalized = re.sub(r"\s+"," ",unicodedata.normalize("NFC"," ".join(paragraphs))).strip()
    identity = digest(canonical([target,normalized]))
    db.execute("CREATE TEMP TABLE IF NOT EXISTS explained_revisions(identity TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM explained_revisions WHERE identity=?", (identity,)).fetchone():
        raise ValueError("Repeated explanation of the same source revision")
    db.execute("INSERT INTO explained_revisions VALUES(?)", (identity,))
