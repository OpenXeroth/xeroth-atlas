"""Recover an approved decomposition and its separately proved lemmas."""
from .records import canonical, digest, parse


def accepted_question(db, target):
    row = db.execute("""
        SELECT q.body,d.body FROM revisions q JOIN revisions d ON d.seq=q.seq AND d.kind='review_decision'
        AND json_extract(d.body,'$.content.target.id')=q.id AND json_extract(d.body,'$.content.target.revision')=q.revision
        WHERE q.id=? AND q.revision=? AND q.kind='question'""", (target["id"], target["revision"])).fetchall()
    if len(row) != 1:
        raise ValueError("The plan needs a uniquely accepted original question")
    return tuple(parse(v)["content"] for v in row[0])


def verify_plan(db, question, round_):
    mission = question["content"]["mission"]
    plan = mission["proof_plan"]
    original, original_decision = accepted_question(db, plan["target"])
    old = next((x for x in original["mission"]["milestones"] if x["id"] == plan["target_milestone"]), None)
    if not old:
        raise ValueError("Missing original plan milestone")
    earlier = original_decision.get("referee_round", {})
    original_checks = earlier.get("proof_opening", {}).get("checks", [])
    old_check = next((c for c in original_checks if c["milestone"] == old["id"]), {})
    if (earlier.get("verdict") != "accept" or not earlier.get("fidelity_confirmed") or not earlier.get("prior_search_confirmed")
            or digest(canonical(original_checks)) != plan["opening_sha256"] or old_check.get("status") != "closure_unestablished"
            or old_check.get("worked_instance", {}).get("status") != "verified"
            or old_check.get("challenge_sha256") != old["formal_challenge"]["sha256"]):
        raise ValueError("Original formal target lacks its prior qualification")
    proved = db.execute("""
        SELECT 1 FROM revisions v JOIN json_each(v.body,'$.content.referee_round.kernel_replay.checks') proof
        WHERE v.kind='review_decision' AND json_extract(v.body,'$.content.referee_round.verdict')='accept'
          AND (json_extract(proof.value,'$.challenge_sha256')=? OR
               json_extract(v.body,'$.content.referee_round.prior_proof_qualification.declaration_sha256')=?) LIMIT 1
        """, (old_check["challenge_sha256"], old_check["blind_readback"]["declaration_sha256"])).fetchone()
    if proved:
        raise ValueError("The original statement was already proved before plan approval")
    steps = [{"milestone":m["id"], "theorem":m["formal_challenge"]["theorem"], "statement":m["formal_challenge"]["sha256"],
              "depends_on":m.get("depends_on", [])} for m in mission["milestones"]]
    if steps != plan["steps"] or digest(canonical({k:v for k,v in plan.items() if k!="sha256"})) != plan["sha256"]:
        raise ValueError("Changed approved plan")
    by_id = {s["milestone"]:s for s in steps}
    reached, visiting = set(), set()
    def walk(id):
        if id in reached:
            return
        if id in visiting or id not in by_id:
            raise ValueError("Invalid formal dependency graph")
        visiting.add(id)
        for dep in by_id[id]["depends_on"]:
            walk(dep)
        visiting.remove(id)
        reached.add(id)
    walk(plan["root"])
    opening = round_["proof_opening"]
    approval = round_["plan_approval"]
    if (len(steps) < 2 or len(by_id) != len(steps) or len({s["statement"] for s in steps}) != len(steps)
            or by_id[plan["root"]]["statement"] != old["formal_challenge"]["sha256"] or len(reached) != len(steps)
            or approval["sha256"] != plan["sha256"] or approval["opening_sha256"] != opening["sha256"]
            or not round_.get("fidelity_confirmed") or not round_.get("prior_search_confirmed")
            or len(set(round_["commitments"])) != 2 or round_["verdict"] != "accept"
            or len(approval["assessments"]) != 2 + int(bool(round_.get("senior_commitment")))):
        raise ValueError("The approved plan and the sealed scope differ")
    if {c["milestone"] for c in opening["checks"]} != set(by_id) or len(opening["checks"]) != len(steps):
        raise ValueError("The opening omits or duplicates a plan milestone")
    declarations = set()
    for c in opening["checks"]:
        if (c["challenge_sha256"] != by_id[c["milestone"]]["statement"] or c["status"] != "closure_unestablished"
                or c["worked_instance"]["status"] != "verified" or c["worked_conclusion"]["status"] != "holds"
                or c["blind_readback"]["status"] != "read" or c["prior_search"]["native_proof"] is not None):
            raise ValueError("Unqualified member of a proof plan")
        declarations.add(c["blind_readback"]["declaration_sha256"])
    if len(declarations) != len(steps):
        raise ValueError("A proof plan needs distinct open statements")


def verify_lemma(db, milestone, round_, acceptance):
    pack = milestone.get("pack", {}).get("body", {})
    claimed = round_.get("approved_lemma")
    marked = claimed or "approved_lemma" in acceptance or "approved_plan" in pack or pack.get("task_type") == 12
    if not marked and (pack.get("evidence_kind") != "lean_proof" or not pack.get("target")):
        return
    target = pack["target"]
    planned = db.execute("""
        SELECT json_extract(body,'$.content.mission.proof_plan') FROM revisions
        WHERE id=? AND revision=? AND kind='question'""", (target["id"], target["revision"])).fetchone()
    if not planned or not planned[0]:
        if marked:
            raise ValueError("Claimed lemma has no approved plan")
        return
    registered = parse(planned[0])
    if pack.get("approved_plan") != registered["sha256"] or pack.get("plan_root") != registered["root"]:
        raise ValueError("Proof task omitted or changed its approved plan")
    if milestone["id"] == registered["root"]:
        if claimed or "approved_lemma" in acceptance or pack.get("task_type") != 10:
            raise ValueError("Final target cannot receive the lemma award")
        return
    question, decision = accepted_question(db, target)
    plan = question["mission"]["proof_plan"]
    step = next(s for s in plan["steps"] if s["milestone"] == milestone["id"])
    expected = {"plan":pack["target"], "approval":plan["sha256"], "milestone":step["milestone"], "statement":step["statement"]}
    if (claimed != expected or acceptance.get("approved_lemma") != expected or pack.get("task_type") != 12
            or decision["referee_round"]["plan_approval"]["sha256"] != plan["sha256"] or step["milestone"] == plan["root"]
            or pack["approved_plan"] != plan["sha256"] or pack["fixed_theorem"]["sha256"] != step["statement"]
            or round_.get("proof_award_status") != "qualified_before_opening"):
        raise ValueError("Lemma award differs from its approved plan or checked statement")


def verify_plan_completion(db, record, manifest, publication, records, store):
    """Reconstruct a completed plan from its approval, the accepted lemmas and the accepted final proof.

    manifest is None when the publication carries its review evidence and no certificates."""
    content = record["content"]
    work = content["completed_proof_plan"]
    question, decision = accepted_question(db, work["plan"])
    plan = question["mission"]["proof_plan"]
    approval = decision["referee_round"]
    schema = "atlas.completed-proof-plan/1"

    def pin(r):
        return {key: r[key] for key in ("id", "revision")}

    def receipt(entry):
        return parse(store.get(entry["path"]))

    roots = [r for r in records if pin(r) == work["root"] and r["kind"] == "investigation"]
    rounds = [r["content"]["referee_round"] for r in records if r["kind"] == "review_decision"
              and r["content"]["target"] == work["root"]]
    def accepted_as(release):
        evidence = release["event"].get("uncertified_review")
        return [receipt(e) for e in release.get("acceptances", [])] + ([evidence] if evidence else [])

    root_awards = [a for a in accepted_as(publication) if a["result"] == work["root"]]
    if len(roots) != 1 or len(rounds) != 1 or len(root_awards) != 1:
        raise ValueError("Planner and solver need separate acceptances in the same release")
    final = rounds[0]
    step = roots[0]["content"]["milestone"]
    pack = step["pack"]["body"]
    root_statement = next(s["statement"] for s in plan["steps"] if s["milestone"] == plan["root"])
    direct = work.get("basis") == "original_target"
    if direct:
        source, _ = accepted_question(db, pack["target"])
        sibling = source["mission"].get("proof_plan")
        if pack["target"] == work["plan"] or final.get("plan_settlement_version") != 1:
            raise ValueError("Direct settlement needs a different solver mission and a recorded policy")
        coordinate = (pack["target"], step["id"])
        if sibling and step["id"] == sibling["root"]:
            coordinate = (sibling["target"], sibling["target_milestone"])
        if coordinate != (plan["target"], plan["target_milestone"]) or work["lemmas"] or work["comparisons"]:
            raise ValueError("Direct settlement must prove the original target without claiming separate lemma work")
    elif (step["id"] != plan["root"] or pack["task_type"] != 10 or pack["target"] != work["plan"]
            or pack.get("approved_plan") != plan["sha256"]):
        raise ValueError("The solver used a different plan")
    if (plan["sha256"] != approval["plan_approval"]["sha256"] or work["plan_revision"] != approval["revision"]
            or work["approval"] != plan["sha256"] or work["target"] != plan["target"]
            or work["root_milestone"] != plan["root"]
            or pack["fixed_theorem"]["sha256"] != root_statement or final.get("verdict") != "accept"
            or final.get("proof_award_status") != "qualified_before_opening" or not final["kernel_replay"]["checks"]
            or root_awards[0].get("schema") != (manifest and "atlas.acceptance/1") or root_awards[0]["kernel_replay"] != final["kernel_replay"]):
        raise ValueError("Planner award differs from the registered target or solver proof")
    for name, earlier in (("approval", approval), ("completion", final)):
        if work[name+"_commitments"] != earlier["commitments"] or work.get("senior_"+name) != earlier.get("senior_commitment"):
            raise ValueError("Planner award refers to different sealed assessments")
    seals = final["commitments"] + ([final["senior_commitment"]] if final.get("senior_commitment") else [])
    compared = [v["commitment"] for v in work["comparisons"]]
    if not direct and (len(compared) != 2 or len(set(compared)) != 2 or not set(compared).issubset(seals)
            or seals[-1] not in compared or any(not v["comparison"].strip() for v in work["comparisons"])
            or final.get("plan_use") != {"approval":plan["sha256"], "comparisons":work["comparisons"]}):
        raise ValueError("Missing sealed explanations of how the approved plan was completed")

    members = [s for s in plan["steps"] if s["milestone"] != plan["root"]]
    for member, lemma in zip([] if direct else members, work["lemmas"], strict=True):
        row = db.execute("""
            SELECT r.body,v.body,p.id FROM revisions r JOIN publications p ON p.seq=r.seq
            JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision'
              AND json_extract(v.body,'$.content.target.id')=r.id
              AND json_extract(v.body,'$.content.target.revision')=r.revision
            WHERE r.id=? AND r.revision=? AND r.kind='investigation'
            """, (lemma["id"], lemma["revision"])).fetchone()
        if not row or member["milestone"] != lemma["milestone"]:
            raise ValueError("Planner award lacks an earlier accepted lemma")
        accepted = parse(row[1])["content"]["referee_round"]
        previous = parse(store.get("releases/"+row[2]+"/manifest.json"))
        matches = [a for a in accepted_as(previous) if a["result"] == pin(lemma)]
        if len(matches) != 1 or matches[0].get("contribution") != lemma.get("contribution") or accepted["approved_lemma"]["plan"] != work["plan"]:
            raise ValueError("The earlier lemma entitlement refers to a different proof")
        verify_lemma(db, parse(row[0])["content"]["milestone"], accepted, matches[0])

    expected_edges = [{**work["plan"], "type":"requires", "role":"approved plan"},
                      {**work["root"], "type":"requires", "role":"proved target"}]
    expected_edges += [{**pin(l), "type":"requires", "role":"approved lemma "+l["milestone"]} for l in work["lemmas"]]
    if (content["relations"] != expected_edges or content["sources"] != question["sources"]
            or content["authors"] != [{"name":question["mission"]["proposed_by"]["name"],"role":"proof planner"}]):
        raise ValueError("Planner attribution or source differs from the approved plan")
    if manifest is None:
        return
    contribution = digest(canonical([schema,work["plan"],work["approval"]]))
    expected = {"schema":schema,"publication":publication["release_id"],"contribution":contribution,
                "result":pin(record),"service":work,"proofs":[],"claim_sha256":digest(content["body"].encode())}
    if manifest != expected or root_awards[0]["contribution"] == contribution:
        raise ValueError("The planner's acceptance differs from the approved plan")


def outstanding_plans(db, task):
    """Find previously approved, as yet uncredited plans for this exact target."""
    original = task["target"]
    milestone = task["milestone"]
    row = db.execute("SELECT body FROM revisions WHERE id=? AND revision=?", (original["id"], original["revision"])).fetchone()
    own = parse(row[0])["content"].get("mission", {}).get("proof_plan") if row else None
    if own and milestone == own["root"]:
        original, milestone = own["target"], own["target_milestone"]
    rows = db.execute("""
        SELECT q.id,q.revision FROM revisions q
        JOIN revisions v ON v.seq=q.seq AND v.kind='review_decision'
          AND json_extract(v.body,'$.content.target.id')=q.id
          AND json_extract(v.body,'$.content.target.revision')=q.revision
        WHERE q.kind='question' AND json_extract(v.body,'$.content.referee_round.verdict')='accept'
          AND json_type(v.body,'$.content.referee_round.plan_approval')='object'
          AND json_extract(q.body,'$.content.mission.proof_plan.target.id')=?
          AND json_extract(q.body,'$.content.mission.proof_plan.target.revision')=?
          AND json_extract(q.body,'$.content.mission.proof_plan.target_milestone')=?
          AND NOT EXISTS(SELECT 1 FROM revisions c WHERE c.kind='investigation'
            AND json_extract(c.body,'$.content.completed_proof_plan.plan.id')=q.id
            AND json_extract(c.body,'$.content.completed_proof_plan.plan.revision')=q.revision)
        """, (original["id"], original["revision"], milestone))
    return {(row[0], row[1]) for row in rows}
