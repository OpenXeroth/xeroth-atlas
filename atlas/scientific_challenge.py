"""Reconstruct an upheld challenge against the earlier accepted revision."""
import json
from pathlib import Path
from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1]/"schemas/accepted-challenge-pack-v1.json").read_bytes())


def verify_challenge(db, result, review, acceptance, store):
    spec = result["scientific_challenge"]
    report = result.get("error_report")
    pin = spec["original"]
    if (not report or report["target"] != pin or report["sha256"] != spec["error_sha256"] or
            not spec["consequence"].strip() or digest(canonical(PACK)) != spec["pack_sha256"] or
            digest(canonical({k:v for k,v in spec.items() if k!="sha256"})) != spec["sha256"] or
            spec["sha256"] != acceptance["scientific_challenge_sha256"]):
        raise ValueError("Challenge does not match the objection under review")
    row = db.execute("""SELECT p.id,p.payload FROM revisions r JOIN publications p ON p.seq=r.seq
                         WHERE r.id=? AND r.revision=?""",(pin["id"], pin["revision"])).fetchone()
    if "publication" in spec:
        # No certificate was issued. The release carries the sealed evidence of the acceptance itself.
        accepted = json.loads(row[1]).get("uncertified_review") if row and row[0]==spec["publication"] else None
        if not accepted or digest(canonical(accepted))!=spec["manifest_sha256"] or accepted["result"]!=pin:
            raise ValueError("The objection targets a different accepted result")
    else:
        if not row or spec["contribution"] not in json.loads(row[1]).get("certificate_contributions",[]):
            raise ValueError("The original revision has no matching scientific acceptance")
        release = json.loads(store.get("releases/"+row[0]+"/manifest.json"))
        path = "certificates/sha256/"+spec["manifest_sha256"]+".json"
        if not any(x["contribution"]==spec["contribution"] and x["sha256"]==spec["manifest_sha256"] and x["path"]==path for x in release["acceptances"]):
            raise ValueError("The original release does not contain the challenged acceptance")
        raw = store.get(path)
        if digest(raw)!=spec["manifest_sha256"] or json.loads(raw)["result"]!=pin:
            raise ValueError("The objection targets a different accepted result")
    seals = review["commitments"]+([review["senior_commitment"]] if review.get("senior_commitment") else [])
    findings = review["challenge_reviews"]
    if ([x["commitment"] for x in findings]!=seals or
            any(x["sha256"]!=spec["sha256"] or not x["consequence"].strip() for x in findings)):
        raise ValueError("The sealed assessors did not inspect this challenge")
