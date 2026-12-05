"""Verify the public service record. The salted private assessment is recoverable by the desk."""
import json
from pathlib import Path
from .passages import verify_source_authority
from .records import canonical, digest

SCHEMAS = Path(__file__).resolve().parents[1] / "schemas"
TEMPLATE = json.loads((SCHEMAS / "reading-review-pack-v1.json").read_bytes())
SOURCES = json.loads((SCHEMAS / "source-passages.json").read_bytes())


def verify_reading_service(db, record, manifest, release):
    c = record["content"]
    s = c["reading_review"]
    source = verify_source_authority(s["attestation"],s["file_sha256"]) if "attestation" in s else SOURCES.get(s["file_sha256"])
    if (not source or source["paper"] != s["paper"] or s["offset"] + s["length"] > source["size"]
            or s["pack_sha256"] != digest(canonical({**TEMPLATE,"task_type":s["task_type"]}))
            or c["artifacts"] or c["relations"] or c["supersedes"]
            or c["provenance"]["snapshot"] != s["assessment"] or c["created_at"] != s["submitted_at"]
            or c["field"] != s["field"] or len(c["authors"]) != 1 or c["authors"][0]["role"] != "reading referee"):
        raise ValueError("Reading review does not match its public source, scope or sealed assessment")
    source_ref = {"url":"https://arxiv.org/abs/"+s["paper"],"version":s["paper"],
                  "locator":f'{source["file"]} at UTF-8 byte {s["offset"]}, length {s["length"]}',
                  "correspondence":"public source of the reviewed passage"}
    contribution = digest(canonical(["atlas.reading-review/1",s["assessment"]]))
    expected = {"schema":"atlas.reading-review/1","publication":release,"contribution":contribution,
                "result":{"id":record["id"],"revision":record["revision"]},"service":s,"sources":[source_ref],
                "proofs":[],"claim_sha256":digest(c["body"].encode())}
    if manifest != expected or c["sources"] != [source_ref]:
        raise ValueError("Reading service manifest differs from the published assessment receipt")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_reading_services(scope TEXT PRIMARY KEY, assessment TEXT UNIQUE)")
    if db.execute("SELECT 1 FROM verified_reading_services WHERE scope=? OR assessment=?", (s["scope"],s["assessment"])).fetchone():
        raise ValueError("Duplicate reading service certificate for referee or assessment")
    db.execute("INSERT INTO verified_reading_services VALUES(?,?)", (s["scope"],s["assessment"]))
