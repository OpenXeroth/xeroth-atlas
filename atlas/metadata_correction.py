"""Verify accepted changes to public metadata while preserving the pinned source."""
import json
from pathlib import Path
from .records import canonical, digest

PACK = json.loads((Path(__file__).resolve().parents[1] / "schemas/metadata-correction-pack-v1.json").read_text())
FIELDS = {"author": ("authors","name"), "contributor": ("contributors","name"), "locator": ("sources","locator")}


def verify_metadata(db, result, review, acceptance):
    m = result["metadata_correction"]
    pin = m["target"]
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (pin["id"], pin["revision"])).fetchone()
    if not row:
        raise ValueError("The corrected original revision is missing")
    fields = json.loads(row[0])["content"]
    limits = {"title": 180, "author": 240, "contributor": 240, "locator": 500}
    if (m["field"] not in limits or type(m["index"]) is not int or m["index"] < 0
            or not 0 < len(m["value"].encode("utf-16-le")) // 2 <= limits[m["field"]]):
        raise ValueError("The selected field or its replacement is invalid")
    if m["field"] == "title":
        if m["index"] != 0:
            raise ValueError("A title has only one value")
        value = fields["title"]
    else:
        section,key = FIELDS[m["field"]]
        value = fields[section][m["index"]][key]
    db.execute("""CREATE TEMP TABLE IF NOT EXISTS restored_metadata(target TEXT,revision TEXT,field TEXT,entry INTEGER,
               correction TEXT,corrected_revision TEXT,value TEXT, PRIMARY KEY(target,revision,field,entry))""")
    key = (pin["id"],pin["revision"],m["field"],m["index"])
    earlier = db.execute("SELECT correction,corrected_revision,value FROM restored_metadata WHERE target=? AND revision=? AND field=? AND entry=?", key).fetchone()
    previous = {"id":earlier[0],"revision":earlier[1]} if earlier else None
    def linked(edge,p):
        return sum(r["type"]==edge and r["id"]==p["id"] and r["revision"]==p["revision"] for r in result["relations"])==1
    if (not linked("corrects",pin) or m["previous"]!=previous or (previous and not linked("supersedes",previous))
            or m["before"]!=(earlier[2] if earlier else value) or m["value"].strip() in ("",m["before"].strip())
            or not any(a["sha256"]==m["evidence_sha256"] and (a["purpose"] in ("explanation","replay_input") or a["purpose"]=="checker_receipt" and acceptance.get("source_passage_sha256")==a["sha256"]) for a in result["artifacts"])
            or not any(s["url"]==m["source"] and s["locator"]==m["locator"] for s in result["sources"])
            or m["pack_sha256"]!=digest(canonical(PACK)) or m["sha256"]!=digest(canonical({k:v for k,v in m.items() if k!="sha256"}))
            or m["sha256"]!=acceptance["metadata_correction_sha256"]):
        raise ValueError("The correction no longer matches its previous value, evidence or source")
    seals=review["commitments"]+([review["senior_commitment"]] if review.get("senior_commitment") else [])
    tests=review["metadata_reviews"]
    if [r["commitment"] for r in tests]!=seals or any(r["sha256"]!=m["sha256"] or not r["comparison"].strip() or not r["source_check"].strip() for r in tests):
        raise ValueError("The accepted metadata lack their independent comparisons")
    result_pin=acceptance["result"]
    db.execute("INSERT OR REPLACE INTO restored_metadata VALUES(?,?,?,?,?,?,?)", (*key,result_pin["id"],result_pin["revision"],m["value"]))
