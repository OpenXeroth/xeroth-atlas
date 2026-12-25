"""Check recoverable public entitlements for scientific review and adjudication."""
import json
from pathlib import Path

from .records import canonical, digest

SCHEMAS = Path(__file__).resolve().parents[1] / "schemas"
ERROR = json.loads((SCHEMAS / "error-review-pack-v1.json").read_bytes())
CODE = json.loads((SCHEMAS / "calculation-review-pack-v1.json").read_bytes())
SENIOR = json.loads((SCHEMAS / "senior-review-pack-v1.json").read_bytes())


MISSION = {task:json.loads((SCHEMAS / (kind+".json")).read_bytes())
           for task,kind in [(7,"fidelity-review-pack-v2"),(24,"proposal-review-pack-v1"),(26,"milestone-review-pack-v1")]}

def verify_referee_service(db, record, manifest, release):
    c = record["content"]
    if "calculation_review" in c:
        service, pack, role = c["calculation_review"], CODE, "calculation referee"
        edges = [{**service["target"],"type":"cites","role":"scientific claim examined in calculation code review"}]
    elif "mission_review" in c:
        service = c["mission_review"]
        pack, role = MISSION[service["task_type"]], "mission referee"
        if service["task_type"] == 7:
            role = "statement fidelity referee"
        if (("target" in service) != (service["task_type"] == 26)
                or ("reference" in service) != (service["task_type"] == 7)):
            raise ValueError("Wrong mission review scope")
        edges = [{**service["target"],"type":"cites","role":"mission containing the reviewed milestone"}] if "target" in service else []
    elif "senior_review" in c:
        service, pack, role, edges = c["senior_review"], SENIOR, "senior referee", []
        if len(set([service["assessment"], *service["ordinary_assessments"]])) != 3 or len(service["ordinary_assessments"]) != 2:
            raise ValueError("Senior adjudication must distinguish the two ordinary seals and the senior seal")
    else:
        service, pack, role = c["error_review"], ERROR, "error referee"
        edges = [{**service["target"], "type": "cites", "role": "scientific revision examined by the error referee"}]
    seal = service["assessment"]
    if (service["task_type"] != pack["task_type"] or service["pack_sha256"] != digest(canonical(pack))
            or c["field"] != service["field"] or c["created_at"] != service["submitted_at"]
            or c["provenance"]["snapshot"] != seal or len(c["authors"]) != 1
            or c["authors"][0]["role"] != role or c["relations"] != edges
            or c["sources"] or c["artifacts"] or c["supersedes"]):
        raise ValueError("Referee receipt differs from its scientific service or signed assessment")
    expected = {"schema":pack["version"],"publication":release,
                "contribution":digest(canonical([pack["version"],seal])),
                "result":{"id":record["id"],"revision":record["revision"]},"service":service,
                "proofs":[],"claim_sha256":digest(c["body"].encode())}
    if manifest != expected:
        raise ValueError("Referee manifest differs from the published service")
    db.execute("CREATE TEMP TABLE IF NOT EXISTS verified_referee_services(task INTEGER,scope TEXT,assessment TEXT UNIQUE,PRIMARY KEY(task,scope))")
    if db.execute("SELECT 1 FROM verified_referee_services WHERE (task=? AND scope=?) OR assessment=?",
                  (pack["task_type"],service["scope"],seal)).fetchone():
        raise ValueError("Duplicate referee service")
    db.execute("INSERT INTO verified_referee_services VALUES(?,?,?)", (pack["task_type"],service["scope"],seal))
