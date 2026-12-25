import {formalTargets} from "./formal-statement.mjs";
import {tested} from "./statement-checks.mjs";
import fidelityPack from "../schemas/fidelity-review-pack-v2.json" with {type:"json"};
import proposalPack from "../schemas/proposal-review-pack-v1.json" with {type:"json"};
import milestonePack from "../schemas/milestone-review-pack-v1.json" with {type:"json"};
import {canonical, hex, insist, sha, words} from "./record.mjs";
import {accrueService, missionStore, publishServiceCredits, sealedServiceManifest} from "./review-service-store.mjs";

// Before the task-pack field existed, first submissions already committed to
// all proposal fields. Reuse that commitment only in the private review view.
// Never add a modern proposal pack to the submission or its publication.
const text=x=>typeof x==="string" && x.trim().length>0;
const list=x=>Array.isArray(x) && x.length>0 && x.every(text);
export async function reviewView(row){
  const p=JSON.parse(row.proposal);
  if(p.mode!=="mission" || Object.hasOwn(p,"proposal_pack_sha256") ||
    Object.hasOwn(p,"mission_referee_pack") || p.milestone || p.proof_plan)return p;
  const o=p.opportunity, search=o?.prior_work_search;
  if(![p.title,p.body,p.field,p.target?.id,o?.importance,o?.review_criteria,o?.classification_basis,
      o?.distinguishing_result,o?.first_action,o?.deliverable,o?.resources,o?.limits,
      search?.searched_at,search?.scope,search?.conclusion].every(text) ||
    !hex(p.target.revision) || !text(o.opportunity_class) || ![o.known_results,o.prerequisites,search.sources,search.queries].every(list) ||
    (o.attempts!=null && !Array.isArray(o.attempts)) || (p.related!=null && !Array.isArray(p.related)) ||
    !Array.isArray(p.milestones) || p.milestones.length<2 ||
    !p.milestones.every((m,i)=>m?.id==="m"+(i+1) && [m.title,m.task,m.done_when].every(text) && list(m.evidence)) ||
    !hex(row.nonce) || await sha(canonical(p))!==row.nonce)return p;
  return {...p,mission_referee_pack:1,proposal_pack_sha256:row.nonce,original_proposal:true};
}

export const originalTerms="This proposal predates separate task packs. Its submission fingerprint binds the original question, cited record revision, prior search, criteria and milestone tests. Assess whether the proposed work is well posed and checkable. The requested results are future work.";
export const missionTask = p => p.mode === "mission" && p.proposal_pack_sha256 ? 24 :
  p.milestone?.pack && !p.gap ? 26 : null;
const packs = {7:fidelityPack, 24:proposalPack, 26:milestonePack};
export async function missionReviewPack(task) {
  const body = packs[task];
  return {body, sha256:await sha(canonical(body))};
}

async function fidelityReviewInput(p, d, opening) {
  const milestone=formalTargets(p).find(m=>m.id===d.fidelity_milestone);
  const check=opening?.checks.find(c=>c.milestone===d.fidelity_milestone);
  const passage=milestone?.source_fidelity;
  insist((p.formal_statement || p.mode==="mission" && passage) && milestone && tested(check) && check.challenge_sha256===milestone.formal_challenge?.sha256 && d.readback_sha256===opening.sha256,
    "A fidelity assessment requires the exact tested statement, what it stands for and its blind reading",409);
  const pack=(await missionReviewPack(7)).sha256;
  insist(d.fidelity_pack===pack,"Read the current fidelity review instructions",409);
  // A verified passage of the paper, or the words of a mission step.
  const stands=passage ? {paper:passage.paper,passage_sha256:passage.sha256} : {mission:p.formal_statement.claim,milestone:milestone.id,words_sha256:p.formal_statement.claim_sha256};
  const reference={...stands,challenge_sha256:check.challenge_sha256,
    declaration_sha256:check.blind_readback.declaration_sha256,readback_sha256:await sha(canonical(check.blind_readback))};
  const subject=await sha(canonical([fidelityPack.version,stands,reference.declaration_sha256]));
  const test={task_type:7,subject,pack,milestone:milestone.id,opening_sha256:opening.sha256,reference,
    assumptions:words(d.fidelity_assumptions,"comparison of assumptions and quantifiers",2400),
    conclusion:words(d.fidelity_conclusion,"comparison of conclusions and scope",2400),
    comparison:words(d.source_comparison,"comparison with the blind reading",2400)};
  return {test,source:{task_type:7,field:p.field,subject,pack,reference}};
}

export async function missionReviewInput(p, d, opening=null) {
  const mission=await ordinaryMissionReview(p,d);
  if(!d.fidelity_milestone){
    insist(!p.formal_statement || !opening || d.verdict==="reject","Compare the fixed statement with what it stands for before accepting it",409);
    return mission;
  }
  const fidelity=await fidelityReviewInput(p,d,opening);
  if(mission)fidelity.test.mission_assessment=mission.test;
  return fidelity;
}

async function ordinaryMissionReview(p,d) {
  const task = missionTask(p);
  if (!task || (!p.mission_referee_pack && !d.review_milestone)) return null;
  const proposal = task === 24;
  const pack = proposal ? p.proposal_pack_sha256 : p.milestone.pack.sha256;
  insist(d.review_input_pack === pack, "Inspect the current mission task pack", 409, {code:"pack_sha256_changed",field:"pack_sha256",limit:null});
  const milestone = proposal ? p.milestones.find(m => m.id === d.review_milestone) : p.milestone;
  insist(milestone && d.review_milestone === milestone.id, "Choose a milestone from this submission", 409, {code:"milestone_unknown",field:"milestone",limit:null});
  const search = p.opportunity?.prior_work_search;
  if (proposal) insist(search.sources.includes(d.review_prior_source) && search.queries.includes(d.review_prior_query),
    "Identify the cited source and search query you checked", 409, {code:"prior_work_unknown",field:search.sources.includes(d.review_prior_source) ? "prior_query" : "prior_source",limit:null});
  const work = proposal ? [p.target,p.body,p.milestones] :
    [p.target,milestone.id,milestone.evidence_kind,p.body,p.method,p.source,p.locator,(p.artifacts||[]).map(f=>f.sha256)];
  const subject = await sha(canonical(["atlas.mission-review-input/1",task,work]));
  const test = {task_type:task,subject,pack, milestone:milestone.id,
    criterion:proposal ? milestone.done_when : milestone.pack.body.completion_test,
    ...(proposal ? {prior_source:d.review_prior_source,prior_query:d.review_prior_query} : {})};
  return {test,source:{task_type:task,subject,field:p.field,pack,...(proposal ? {} : {target:p.target})}};
}
export const accrueMissionReview = (env,draft,referee,source,seal) =>
  accrueService(env,missionStore,draft,referee,source,seal,source.subject,source.subject);
const edges = s => s.target ? [{...s.target,type:"cites",role:"mission containing the reviewed milestone"}] : [];
export const publishMissionReviews = (env,draft=null) => publishServiceCredits(env,missionStore,draft,(s,a)=>{
  const test=a.mission_review_test;
  insist(test?.subject===s.subject && test.pack===s.pack && test.task_type===s.task_type && test.milestone,
    "Mission referee service differs from its sealed examination",503);
  if(s.task_type===7) {
    insist(canonical(test.reference)===canonical(s.reference) && test.assumptions && test.conclusion &&
      test.comparison===a.readback_comparison?.source_comparison && test.opening_sha256===a.readback_comparison?.opening_sha256,
      "Fidelity review differs from its sealed comparison",503);
  } else {
    insist(test.criterion && (s.task_type!==24 || test.prior_source && test.prior_query),
      "The mission assessment is incomplete",503);
  }
},async(row,assessment,s)=>{
  const pack=await missionReviewPack(s.task_type);
  const service={task_type:s.task_type,scope:await sha(canonical([pack.body.version,row.reviewer,s.subject])),
    field:row.field,assessment:row.commitment,submitted_at:row.granted_at,pack_sha256:pack.sha256,...(s.target?{target:s.target}:{}),...(s.reference?{reference:s.reference}:{})};
  const content={title:pack.body.title,body:pack.body.receipt,authors:[{name:assessment.credit,role:s.task_type===7?"statement fidelity referee":"mission referee"}],contributors:[],
    created_at:row.granted_at,sources:[],relations:edges(s),artifacts:[],supersedes:[],licensing:"CC-BY-4.0",field:row.field,
    provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed mission assessment",tool_version:pack.body.version,
      assistance:"Recorded from the assigned referee's sealed assessment."},method:pack.body.requirements[0],
    outcome:"The referee completed the assessment.",limits:"The reviewed submission has a separate scientific decision.",
    next_inference:"Examine the mission and its published decisions when available.",mission_review:service};
  return {content,contribution:await sha(canonical([pack.body.version,row.commitment]))};
});
export async function missionServiceManifest(row,record) {
  const s=record.content.mission_review;
  insist(packs[s.task_type] && Boolean(s.target)===(s.task_type===26) && Boolean(s.reference)===(s.task_type===7),"Invalid mission review scope",503);
  return sealedServiceManifest(row,record,packs[s.task_type],s,s.task_type===7?"statement fidelity referee":"mission referee",edges(s));
}
