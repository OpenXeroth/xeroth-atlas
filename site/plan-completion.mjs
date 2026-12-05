import {all,canonical,first,insist,make,pin,sha,sql} from "./record.mjs";

const schema="atlas.completed-proof-plan/1";
export async function completedPlanManifest(row,record) {
  const work=record.content.completed_proof_plan;
  insist(work.task_type===9 && work.plan_revision===row.draft_revision &&
    row.contribution===await sha(canonical([schema,work.plan,work.approval])),"Planner entitlement differs from the approved plan",503);
  const manifest={schema,publication:row.publication,contribution:row.contribution,result:pin(record),
    service:work,proofs:[],claim_sha256:await sha(record.content.body)};
  const bytes=canonical(manifest);
  return {manifest,bytes,digest:await sha(bytes),proofAwardOnHold:false};
}

export async function completedPlan(env,mission,result,round,mode) {
  const plan=mission.content.mission?.proof_plan;
  if(!plan || result.content.milestone?.id!==plan.root || round.proof_award_status!=="qualified_before_opening")return null;
  const accepted=await first(env,`SELECT draft.id,draft.owner,draft.nonce,decision.body FROM revisions q
    JOIN publications p ON p.seq=q.seq AND p.archived=1
    JOIN reviewed_proof_awards hold ON hold.publication=p.id AND hold.reason='approved_plan_target_open'
    JOIN drafts draft ON draft.id=hold.draft AND draft.status='accepted' AND draft.owner=hold.researcher
    JOIN revisions decision ON decision.seq=q.seq AND decision.kind='review_decision'
      AND json_extract(decision.body,'$.content.target.id')=q.id AND json_extract(decision.body,'$.content.target.revision')=q.revision
    WHERE q.id=? AND q.revision=?`,mission.id,mission.revision);
  const approval=accepted && JSON.parse(accepted.body).content.referee_round;
  insist(approval?.plan_approval?.sha256===plan.sha256,"The original editor approval and planner attribution must be recoverable",409);
  if (await first(env,"SELECT 1 FROM contribution_certificates WHERE draft=? AND draft_revision=?",accepted.id,accepted.nonce)) return null;
  const lemmas=[];
  for(const step of plan.steps.filter(s=>s.milestone!==plan.root)){
    const row=await first(env,`SELECT r.id,r.revision,c.contribution FROM relations e
      JOIN revisions r ON r.id=e.id AND r.revision=e.revision AND r.kind='investigation'
      JOIN publications p ON p.seq=r.seq AND p.archived=1 JOIN contribution_certificates c ON c.publication=p.id AND c.record=r.id AND c.revision=r.revision
      JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision' AND json_extract(v.body,'$.content.target.id')=r.id
        AND json_extract(v.body,'$.content.target.revision')=r.revision
      WHERE e.target=? AND e.consumed=? AND e.type IN ('answers','explores') AND e.role='revision investigated'
        AND json_extract(v.body,'$.content.referee_round.approved_lemma.approval')=? AND json_extract(v.body,'$.content.referee_round.approved_lemma.statement')=?
        AND json_extract(v.body,'$.content.referee_round.proof_award_status')='qualified_before_opening'
        AND json_extract(r.body,'$.content.milestone.id')=?`,mission.id,mission.revision,plan.sha256,step.statement,step.milestone);
    insist(row,"The approved plan awaits the independently accepted proof of "+step.milestone,409);
    lemmas.push({milestone:step.milestone,...row});
  }
  insist(round.plan_use?.approval===plan.sha256 && round.plan_use.comparisons.length===2,
    "Two accepting referees must explain how the proof completes this plan",409);
  const work={task_type:9,plan:pin(mission),plan_revision:accepted.nonce,approval:plan.sha256,target:plan.target,
    root:pin(result),root_milestone:plan.root,lemmas,approval_commitments:approval.commitments,
    completion_commitments:round.commitments,comparisons:round.plan_use.comparisons,
    ...(round.senior_commitment ? {senior_completion:round.senior_commitment} : {}),
    ...(approval.senior_commitment ? {senior_approval:approval.senior_commitment} : {})};
  return attributedPlan(env,mission,result,accepted,work,mode);
}

async function attributedPlan(env,mission,result,accepted,work,mode) {
  const plan=mission.content.mission.proof_plan,lemmas=work.lemmas;
  const direct=work.basis==="original_target";
  const contribution=await sha(canonical([schema,work.plan,work.approval]));
  const content={title:"Completed proof plan for "+mission.content.title,body:direct ? "The original target of this previously approved plan received a qualified proof." : "The fixed target and all "+lemmas.length+" constituent lemmas have qualified proof acceptances.",
    authors:[{name:mission.content.mission.proposed_by.name,role:"proof planner"}],contributors:[],field:mission.content.field,
    created_at:result.content.created_at,sources:mission.content.sources,artifacts:[],supersedes:[],licensing:"CC-BY-4.0",
    relations:[{...pin(mission),type:"requires",role:"approved plan"},{...pin(result),type:"requires",role:"proved target"},
      ...lemmas.map(l=>({...pin(l),type:"requires",role:"approved lemma "+l.milestone}))],
    method:direct ? "The archived approval predates the solver’s proof of the exact original statement." : "The editor approved the plan before proof. Two accepting referees examined the completed derivation.",
    outcome:"The registered final statement passed both kernels.",limits:"The approval applies to these exact statements and revisions.",
    next_inference:"Inspect the individual proofs and their source comparisons.",
    provenance:{origin:"native_atlas",snapshot:plan.sha256,locator:mission.id,tool_version:schema,assistance:"See the original plan and individually attributed proofs."},completed_proof_plan:work};
  const r=await make("investigation","urn:xeroth-atlas:investigation:"+crypto.randomUUID(),content);
  return {r,contribution,write:publication=>sql(env,`INSERT INTO contribution_certificates
    (contribution,account,draft,draft_revision,record,revision,publication,field,mode) VALUES(?,?,?,?,?,?,?,?,?)`,
    contribution,accepted.owner,accepted.id,accepted.nonce,r.id,r.revision,publication,content.field,mode)};
}

// An author may submit the proof on the original mission or on a different approved plan.
// The approval fixes the target. Proving it settles the planner without claiming use
// or independent acceptance of any unsubmitted lemma.
export async function completedPlans(env,mission,result,round,mode) {
  if (round.proof_award_status!=="qualified_before_opening") return [];
  const own=await completedPlan(env,mission,result,round,mode);
  const step=result.content.milestone;
  const plan=mission.content.mission?.proof_plan;
  const planRoot=plan && step.id===plan.root;
  const original=planRoot ? plan.target : pin(mission);
  const targetStep=planRoot ? plan.target_milestone : step.id;
  if (!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='reviewed_proof_awards'")) return own ? [own] : [];
  const others=await all(env,`SELECT q.body AS question,v.body AS decision,d.id,d.owner,d.nonce
    FROM revisions q JOIN publications p ON p.seq=q.seq AND p.archived=1
    JOIN reviewed_proof_awards hold ON hold.publication=p.id AND hold.reason='approved_plan_target_open'
    JOIN drafts d ON d.id=hold.draft AND d.status='accepted' AND d.owner=hold.researcher
    JOIN revisions v ON v.seq=q.seq AND v.kind='review_decision'
      AND json_extract(v.body,'$.content.target.id')=q.id AND json_extract(v.body,'$.content.target.revision')=q.revision
    WHERE q.kind='question' AND json_type(q.body,'$.content.mission.proof_plan')='object'
      AND json_extract(q.body,'$.content.mission.proof_plan.target.id')=?
      AND json_extract(q.body,'$.content.mission.proof_plan.target.revision')=?
      AND json_extract(q.body,'$.content.mission.proof_plan.target_milestone')=? AND q.id<>?
      AND NOT EXISTS(SELECT 1 FROM contribution_certificates c WHERE c.draft=d.id AND c.draft_revision=d.nonce)
    ORDER BY q.seq,q.id`,original.id,original.revision,targetStep,mission.id);
  const credits=own ? [own] : [];
  for(const stored of others){
    const question=JSON.parse(stored.question), plan=question.content.mission.proof_plan;
    const approval=JSON.parse(stored.decision).content.referee_round;
    insist(approval.verdict==="accept" && approval.plan_approval?.sha256===plan.sha256 &&
      plan.steps.find(s=>s.milestone===plan.root)?.statement===step.pack.body.fixed_theorem?.sha256,
      "The earlier plan must specify this exact proved target",409);
    const work={task_type:9,basis:"original_target",plan:pin(question),plan_revision:stored.nonce,
      approval:plan.sha256,target:original,root:pin(result),root_milestone:plan.root,lemmas:[],comparisons:[],
      approval_commitments:approval.commitments,completion_commitments:round.commitments,
      ...(round.senior_commitment ? {senior_completion:round.senior_commitment} : {}),
      ...(approval.senior_commitment ? {senior_approval:approval.senior_commitment} : {})};
    credits.push(await attributedPlan(env,question,result,stored,work,mode));
  }
  return credits;
}
