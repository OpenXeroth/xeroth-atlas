"""Check a published audit against the actual earlier release and audit report."""
import json
from pathlib import Path
from .records import canonical,digest

PACK=json.loads((Path(__file__).resolve().parents[1]/"schemas/random-audit-pack-v1.json").read_bytes())


ARCHIVED_PACK=json.loads((Path(__file__).resolve().parents[1]/"schemas/random-audit-pack-v2.json").read_bytes())


def verify_archived_audit(db, record, store):
    content=record["content"]
    audit=content["random_audit"]
    target=audit["target"]
    decision=audit["decision"]
    row=db.execute("""SELECT p.id,p.seq,d.body FROM publications p
        JOIN revisions r ON r.seq=p.seq AND r.kind='investigation'
        JOIN revisions d ON d.seq=p.seq AND d.kind='review_decision'
        WHERE r.id=? AND r.revision=? AND d.id=? AND d.revision=?""",
        (target["id"],target["revision"],decision["id"],decision["revision"])).fetchone()
    if not row or row[0]!=audit["subject"] or row[1]>audit["checkpoint"]:
        raise ValueError("Missing exact audited acceptance at checkpoint")
    source=store.get("releases/"+row[0]+"/manifest.json")
    verdict=json.loads(row[2])["content"]
    panel=verdict.get("referee_round",{})
    if (digest(source)!=audit["manifest_sha256"] or verdict["target"]!=target or panel.get("verdict")!="accept"
            or len(panel.get("commitments",[]))!=2 or audit["pool"]!="all_acceptances"
            or not isinstance(audit.get("self_audit"),bool)
            or content["provenance"]["tool_version"]!=ARCHIVED_PACK["version"]
            or record["id"]!="urn:xeroth-atlas:investigation:"+audit["assignment"]
            or content["title"]!=("Self-audit" if audit["self_audit"] else "Audit")+" of an accepted "+content["field"]+" contribution"):
        raise ValueError("Archived audit differs from the assigned acceptance")
    verify_report(db,content,ARCHIVED_PACK)


def verify_audit(db, record, manifest, release, store):
    content=record["content"]
    audit=content["random_audit"]
    target=audit["target"]
    row=db.execute("""SELECT p.id,p.seq,r.body,p.payload FROM revisions r JOIN publications p ON p.seq=r.seq
                      WHERE r.id=? AND r.revision=?""",(target["id"],target["revision"])).fetchone()
    if not row or row[1]>audit["checkpoint"] or audit["subject"] not in json.loads(row[3]).get("certificate_contributions",[]):
        raise ValueError("The assigned subject was not accepted at the draw checkpoint")
    earlier=json.loads(store.get("releases/"+row[0]+"/manifest.json"))
    fp=audit["manifest_sha256"]
    path="certificates/sha256/"+fp+".json"
    if not any(x["sha256"]==fp and x["contribution"]==audit["subject"] and x["path"]==path for x in earlier.get("acceptances",[])):
        raise ValueError("Audit cites the wrong archived acceptance")
    raw=store.get(path)
    if digest(raw)!=fp or json.loads(raw)["result"]!=target:
        raise ValueError("The cited acceptance is not for the audited revision")
    if "decision" in audit or "self_audit" in audit:
        raise ValueError("An archived audit cannot have an entitlement")
    fingerprint=verify_report(db,content,PACK,row[2])
    expected={"schema":PACK["version"],"publication":release,"contribution":digest(canonical([PACK["version"],fingerprint])),
              "result":{"id":record["id"],"revision":record["revision"]},"service":audit,"proofs":[],"claim_sha256":digest(content["body"].encode())}
    if expected!=manifest:
        raise ValueError("Audit certificate differs from the submitted work")


def verify_report(db,content,pack,previous=None):
    audit=content["random_audit"]
    target=audit["target"]
    fingerprint=digest(canonical(audit))
    if (audit["task_type"]!=34 or audit["pack_sha256"]!=digest(canonical(pack)) or not 0<=audit["position"]<audit["eligible"]
            or (audit["pool"]=="earlier_audits" and "random_audit" not in json.loads(previous)["content"])
            or any(content[name]!=audit[key] for name,key in [("method","method"),("limits","limits"),("body","finding"),("outcome","outcome")])
            or len(content["authors"])!=1 or content["authors"][0]["role"]!="scientific auditor"
            or content["provenance"]["snapshot"]!=fingerprint or content["provenance"]["assistance"]!=audit["disclosure"]
            or content["relations"]!=[{**target,"type":"cites","role":"randomly selected accepted contribution"}]):
        raise ValueError("Accepted audit differs from its scientific report or assigned subject")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS restored_audit_draws(id TEXT PRIMARY KEY)")
    if db.execute("SELECT 1 FROM restored_audit_draws WHERE id=?",(audit["assignment"],)).fetchone():
        raise ValueError("This assigned audit already has a report")
    db.execute("INSERT INTO restored_audit_draws VALUES(?)",(audit["assignment"],))
    return fingerprint
