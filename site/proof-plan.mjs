import {canonical,first,insist,pin,sha,sql} from "./record.mjs";
import {priorQualification} from "./worked-instance.mjs";

// A separately proposed plan fixes a decomposition of a previously opened target.
// The original target and all member statements must still be open on approval.
export async function proposedProofPlan(env,anchor,milestones,form) {
  if(!form.plan_target && !form.plan_root)return null;
  const original=anchor.content.mission?.milestones.find(m=>m.id===form.plan_target);
  const root=milestones.find(m=>m.id===form.plan_root);
  insist(original?.formal_challenge?.profile==="standard" && root?.formal_challenge?.sha256===original.formal_challenge.sha256,
    "The final milestone must reproduce the exact already opened Lean statement",409);
  insist(milestones.every(m=>m.formal_challenge?.profile==="standard" && m.source_fidelity && m.formal_challenge.worked_values),
    "Each plan milestone needs a fixed Lean statement, a source passage and a worked input",422);
  const members=new Map(milestones.map(m=>[m.id,m]));
  const reached=new Set();
  const visiting=new Set();
  function visit(id){
    if(reached.has(id))return;
    insist(members.has(id) && !visiting.has(id),"Invalid formal dependency graph",422);
    visiting.add(id);
    for(const dep of members.get(id).depends_on || [])visit(dep);
    visiting.delete(id);
    reached.add(id);
  }
  visit(root.id);
  insist(reached.size===members.size && members.size>1 &&
    new Set(milestones.map(m=>m.formal_challenge.sha256)).size===members.size,
    "Each distinct lemma must feed into the final target through the declared prerequisites",422);
  const target=pin(anchor);
  const qualified=await priorQualification(env,{target,milestone:{id:original.id}});
  insist(qualified,"The original target needs its published source comparison, worked input and prior-proof search",409);
  const submitted=await first(env,`SELECT 1 FROM drafts WHERE status IN ('received','review','screening','accepted')
    AND json_extract(proposal,'$.target.id')=? AND json_extract(proposal,'$.target.revision')=?
    AND json_extract(proposal,'$.milestone.id')=? AND json_extract(proposal,'$.milestone.evidence_kind')='lean_proof'
    AND json_type(proposal,'$.gap') IS NULL LIMIT 1`,target.id,target.revision,original.id);
  insist(!submitted,"The target already has a submitted proof. A new plan cannot claim that work.",409);
  const body={target,target_milestone:original.id,root:root.id,opening_sha256:qualified.opening_sha256,
    steps:milestones.map(m=>({milestone:m.id,theorem:m.formal_challenge.theorem,statement:m.formal_challenge.sha256,
      depends_on:m.depends_on || []}))};
  const digest=await sha(canonical(body));
  insist(!await first(env,`SELECT 1 FROM revisions WHERE kind='question' AND
    json_extract(body,'$.content.mission.proof_plan.sha256')=? LIMIT 1`,digest),
    "This plan is already registered",409);
  return {...body,sha256:digest};
}

export async function guardPlanPublication(env){
  await sql(env,`CREATE INDEX IF NOT EXISTS plans_by_original_target ON revisions(
    json_extract(body,'$.content.mission.proof_plan.target.id'),json_extract(body,'$.content.mission.proof_plan.target.revision'),
    json_extract(body,'$.content.mission.proof_plan.target_milestone')) WHERE kind='question' AND json_type(body,'$.content.mission.proof_plan')='object'`).run();
  // Recheck the signed target inside the same write transaction that publishes a plan.
  await sql(env,`CREATE TRIGGER IF NOT EXISTS prospective_distinct_proof_plan BEFORE INSERT ON revisions
    WHEN NEW.kind='question' AND json_type(NEW.body,'$.content.mission.proof_plan')='object'
      AND NOT EXISTS(SELECT 1 FROM revisions q WHERE q.id=NEW.id AND q.kind='question'
        AND json_extract(q.body,'$.content.mission.proof_plan.sha256')=json_extract(NEW.body,'$.content.mission.proof_plan.sha256'))
    BEGIN SELECT RAISE(ABORT,'This plan is already registered') WHERE EXISTS(
      SELECT 1 FROM revisions q WHERE q.kind='question' AND
      json_extract(q.body,'$.content.mission.proof_plan.sha256')=json_extract(NEW.body,'$.content.mission.proof_plan.sha256'));
    SELECT RAISE(ABORT,'An earlier proof submission already exists for this plan target') WHERE EXISTS(
      SELECT 1 FROM drafts d WHERE d.status IN ('received','review','screening','accepted')
        AND json_extract(d.proposal,'$.target.id')=json_extract(NEW.body,'$.content.mission.proof_plan.target.id')
        AND json_extract(d.proposal,'$.target.revision')=json_extract(NEW.body,'$.content.mission.proof_plan.target.revision')
        AND json_extract(d.proposal,'$.milestone.id')=json_extract(NEW.body,'$.content.mission.proof_plan.target_milestone')
        AND json_extract(d.proposal,'$.milestone.evidence_kind')='lean_proof' AND json_type(d.proposal,'$.gap') IS NULL); END`).run();
  await sql(env,"DROP TRIGGER IF EXISTS prospective_proof_plan").run();
}

export function checkPlanApproval(plan,opening,round,actor,owner){
  insist(actor.role==="editor" && actor.id!==owner,"A different Xeroth editor must approve the proof plan",403);
  insist(round.fidelity_confirmed && round.prior_search_confirmed && opening?.checks.length===plan.steps.length,
    "The referees must compare the sources and prior proofs for this entire plan",409);
  const declarations=new Set();
  for(const s of plan.steps){
    const c=opening.checks.find(v=>v.milestone===s.milestone);
    insist(c?.challenge_sha256===s.statement && c.status==="closure_unestablished" && c.worked_instance?.status==="verified" &&
      c.worked_conclusion?.status==="holds" && c.blind_readback?.status==="read" && c.prior_search && !c.prior_search.native_proof,
      "Every plan statement must pass the prospective formal opening checks",409);
    declarations.add(c.blind_readback.declaration_sha256);
  }
  insist(declarations.size===plan.steps.length,"Renaming one statement does not create a new lemma",409);
}

export async function publishedLemma(env,pack) {
  const target=pack.target;
  const row=await first(env,`SELECT q.body,v.body AS decision FROM revisions q JOIN publications p ON p.seq=q.seq AND p.archived=1
    JOIN revisions v ON v.seq=q.seq AND v.kind='review_decision'
    AND json_extract(v.body,'$.content.target.id')=q.id AND json_extract(v.body,'$.content.target.revision')=q.revision
    WHERE q.kind='question' AND q.id=? AND q.revision=?`,target.id,target.revision);
  const plan=row && JSON.parse(row.body).content.mission?.proof_plan;
  const round=row && JSON.parse(row.decision).content.referee_round;
  const member=plan?.steps.find(s=>s.milestone===pack.milestone);
  insist(plan && round?.plan_approval?.sha256===plan.sha256 && round.plan_approval.opening_sha256===round.proof_opening?.sha256 &&
    round.verdict==="accept" && member && member.milestone!==plan.root && member.statement===pack.fixed_theorem?.sha256 &&
    pack.approved_plan===plan.sha256 && pack.plan_root===plan.root,"This lemma has no prior archived approval on the fixed plan",409);
  return {plan:target,approval:plan.sha256,milestone:member.milestone,statement:member.statement};
}
