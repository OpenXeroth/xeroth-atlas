"""Check the original result, observations and sealed assessments of a replication."""
import json
import re
from decimal import Decimal
from pathlib import Path

from .records import canonical, digest


PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/independent-replication-pack-v1.json").read_bytes())


def verify_replication(db, result, round_, manifest):
    spec = result["replication"]
    original = spec["original"]
    prior = db.execute(
        "SELECT r.body,p.payload,p.id FROM revisions r JOIN publications p ON p.seq=r.seq WHERE r.id=? AND r.revision=?",
        (original["id"], original["revision"]),
    ).fetchone()
    if not prior:
        raise ValueError("Missing original measurement")
    measurement = json.loads(prior[0])["content"]["measurement"]
    release = json.loads(prior[1])
    # Without a certificate, the release names the accepted result in its own evidence.
    accepted = (spec["original_contribution"] in release.get("certificate_contributions", []) if "original_contribution" in spec
                else spec["original_publication"] == prior[2] and release.get("uncertified_review", {}).get("result") == {k: original[k] for k in ("id", "revision")})
    if (not accepted or spec["original_measurement"] != measurement["sha256"]
            or any(spec[k] != measurement[k] for k in ("prediction", "quantity", "unit", "regime"))
            or spec["original_outcome"] != measurement["outcome"]
            or (spec["dataset"], spec["version"]) == (measurement["dataset"], measurement["version"])):
        raise ValueError("Replication differs from its registered original or repeats the original release")
    if not all(re.fullmatch(r"-?(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,18})?", spec[k]) for k in ("low", "high", "prediction")):
        raise ValueError("Invalid replication endpoints")
    low, high, predicted = (Decimal(spec[k]) for k in ("low", "high", "prediction"))
    outcome = "inside_reported_interval" if low <= predicted <= high else "outside_reported_interval"
    comparison = "same_disposition" if outcome == measurement["outcome"] else "changed_disposition"
    if (low >= high or spec["outcome"] != outcome or spec["comparison"] != comparison
            or spec["pack_sha256"] != digest(canonical(PACK))
            or spec["sha256"] != digest(canonical({k: v for k, v in spec.items() if k != "sha256"}))
            or manifest["replication_sha256"] != spec["sha256"] or result["method"] != spec["method"]
            or not any(s["url"] == spec["report"] and s["locator"] == spec["locator"] for s in result["sources"])
            or not any(e["type"] == "requires" and all(e[k] == original[k] for k in ("id", "revision")) for e in result["relations"])):
        raise ValueError("Replication differs from its evidence, method or acceptance")
    seals = round_["commitments"] + ([round_["senior_commitment"]] if round_.get("senior_commitment") else [])
    reviews = round_["replication_reviews"]
    positive = [r for r in reviews if r["verdict"] == "accept"]
    if ([r["commitment"] for r in reviews] != seals or len(reviews) not in (2, 3)
            or reviews[-1]["verdict"] != "accept" or len(positive) != 2
            or any(r["sha256"] != spec["sha256"] or not r["recomputation"].strip() or not r["provenance"].strip() for r in reviews)
            or any(r["independence"] != "independent" or r["observed_sha256"] != spec["data_sha256"]
                   or Decimal(r["low"]) != low or Decimal(r["high"]) != high for r in positive)):
        raise ValueError("Missing two independent checks of the exact replication data")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_replications(id TEXT,revision TEXT,data TEXT,dataset TEXT,version TEXT,PRIMARY KEY(id,revision,data),UNIQUE(id,revision,dataset,version))")
    key = (original["id"], original["revision"], spec["data_sha256"], spec["dataset"], spec["version"])
    if db.execute("SELECT 1 FROM verified_replications WHERE id=? AND revision=? AND (data=? OR (dataset=? AND version=?))", key).fetchone():
        raise ValueError("Duplicate replication using the same observations")
    db.execute("INSERT INTO verified_replications VALUES(?,?,?,?,?)", key)
