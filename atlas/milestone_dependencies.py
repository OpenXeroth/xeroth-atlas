"""Check a dependent milestone using only records earlier in the public archive."""
import json
from pathlib import Path

# Steps that Atlas has stopped from waiting for a result they do not use. The mission's own text still names the lock.
FREED = {(x["mission"], x["revision"], x["step"]): x["from"] for x in
         json.loads((Path(__file__).resolve().parents[1] / "schemas/freed-steps-v1.json").read_text())["steps"]}


def verify_prerequisites(db, content):
    step = content["milestone"]
    signed = step.get("prerequisites", [])
    task = step.get("pack", {}).get("body", {})
    edges = [r for r in content["relations"] if r.get("role", "").startswith("accepted completion of prerequisite ")]
    if "gap" in content:
        if signed or edges:
            raise ValueError("An obstacle cannot consume a completed prerequisite")
        return
    if not signed and not edges and task.get("prerequisite_policy") != "accepted_revision":
        return  # Historical submissions predate exact prerequisite binding.
    target = task["target"]
    mission = db.execute("SELECT body FROM revisions WHERE id=? AND revision=? AND kind='question'",
                         (target["id"], target["revision"])).fetchone()
    if not mission:
        raise ValueError("Prerequisite mission revision is absent")
    steps = json.loads(mission[0])["content"]["mission"]["milestones"]
    required = next((m.get("depends_on", []) for m in steps if m["id"] == step["id"]), None)
    freed = FREED.get((target["id"], target["revision"], step["id"]), [])
    named = [r["milestone"] for r in signed]
    # An answer signed before Atlas took a lock off still names the result it waited for.
    required = required and [name for name in required if name not in freed or name in named]
    if not required or required != named or required != task["depends_on"]:
        raise ValueError("Prerequisites differ from the fixed mission")
    expected_edges = [{**{k:r[k] for k in ("id", "revision")}, "type":"requires",
                       "role":"accepted completion of prerequisite " + r["milestone"]} for r in signed]
    if edges != expected_edges:
        raise ValueError("Prerequisite relations differ from the signed evidence")
    for result in signed:
        found = db.execute("""
            SELECT 1 FROM revisions r JOIN relations e ON e.id=r.id AND e.revision=r.revision
            JOIN revisions d ON d.seq=r.seq AND d.kind='review_decision'
            WHERE r.id=? AND r.revision=? AND r.kind='investigation'
            AND e.target=? AND e.consumed=? AND e.type IN ('answers','explores') AND e.role='revision investigated'
            AND json_extract(r.body,'$.content.milestone.id')=? AND json_type(r.body,'$.content.gap') IS NULL
            AND json_extract(d.body,'$.content.target.id')=r.id AND json_extract(d.body,'$.content.target.revision')=r.revision
            AND json_extract(d.body,'$.content.referee_round.verdict')='accept'
            """, (result["id"], result["revision"], target["id"], target["revision"], result["milestone"])).fetchone()
        if not found:
            raise ValueError("The referenced result is not an earlier accepted prerequisite")
