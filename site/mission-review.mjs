import proposalPack from "../schemas/proposal-review-pack-v1.json" with {type:"json"};
import milestonePack from "../schemas/milestone-review-pack-v1.json" with {type:"json"};
import {canonical, insist, sha, words} from "./record.mjs";
import {accrueService, missionStore, publishServiceCredits, sealedServiceManifest} from "./review-service-store.mjs";

export const missionTask = p => p.mode === "mission" && p.proposal_pack_sha256 ? 24 :
  p.milestone?.pack && !p.gap ? 26 : null;
const packs = {24:proposalPack, 26:milestonePack};
export async function missionReviewPack(task) {
  const body = packs[task];
  return {body, sha256:await sha(canonical(body))};
}

export async function missionReviewInput(p, d) {
  const task = missionTask(p);
  if (!task || (!p.mission_referee_pack && !d.review_milestone)) return null;
  const proposal = task === 24;
  const pack = proposal ? p.proposal_pack_sha256 : p.milestone.pack.sha256;
  insist(d.review_input_pack === pack, "Inspect the current mission task pack", 409);
  const milestone = proposal ? p.milestones.find(m => m.id === d.review_milestone) : p.milestone;
  insist(milestone && d.review_milestone === milestone.id, "Choose a milestone from this submission", 409);
  const search = p.opportunity?.prior_work_search;
  if (proposal) insist(search.sources.includes(d.review_prior_source) && search.queries.includes(d.review_prior_query),
    "Identify the cited source and search query you checked", 409);
  const work = proposal ? [p.target,p.body,p.milestones] :
    [p.target,milestone.id,milestone.evidence_kind,p.body,p.method,p.source,p.locator,(p.artifacts||[]).map(f=>f.sha256)];
  const subject = await sha(canonical(["atlas.mission-review-input/1",task,work]));
  const test = {task_type:task,subject,pack, milestone:milestone.id,
    criterion:proposal ? milestone.done_when : milestone.pack.body.completion_test,
    check:words(d.review_independent_check,"independent check of the fixed completion test",3000),
    outcome:words(d.review_observation,"observed result and its effect on your verdict",3000),
    ...(proposal ? {prior_source:d.review_prior_source,prior_query:d.review_prior_query} : {})};
  return {test,source:{task_type:task,subject,field:p.field,pack,...(proposal ? {} : {target:p.target})}};
}
export const accrueMissionReview = (env,draft,referee,source,seal) =>
  accrueService(env,missionStore,draft,referee,source,seal,source.subject,source.subject);
const edges = s => s.target ? [{...s.target,type:"cites",role:"mission containing the reviewed milestone"}] : [];
export const publishMissionReviews = (env,draft=null) => publishServiceCredits(env,missionStore,draft,(s,a)=>{
  const test=a.mission_review_test;
  insist(test?.subject===s.subject && test.pack===s.pack && test.task_type===s.task_type &&
    test.milestone && test.criterion && test.check && test.outcome && (s.task_type!==24 || test.prior_source && test.prior_query),
    "Mission referee service differs from its sealed examination",503);
},async(row,assessment,s)=>{
  const pack=await missionReviewPack(s.task_type);
  const service={task_type:s.task_type,scope:await sha(canonical([pack.body.version,row.reviewer,s.subject])),
    field:row.field,assessment:row.commitment,submitted_at:row.granted_at,pack_sha256:pack.sha256,...(s.target?{target:s.target}:{})};
  const content={title:pack.body.title,body:pack.body.receipt,authors:[{name:assessment.credit,role:"mission referee"}],contributors:[],
    created_at:row.granted_at,sources:[],relations:edges(s),artifacts:[],supersedes:[],licensing:"CC-BY-4.0",field:row.field,
    provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed mission assessment",tool_version:pack.body.version,
      assistance:"Recorded from the assigned referee's sealed assessment."},method:pack.body.requirements[0],
    outcome:"The referee completed the assessment.",limits:"The reviewed submission has a separate scientific decision.",
    next_inference:"Examine the mission and its published decisions when available.",mission_review:service};
  return {content,contribution:await sha(canonical([pack.body.version,row.commitment]))};
});
export async function missionServiceManifest(row,record) {
  const s=record.content.mission_review;
  insist(packs[s.task_type] && Boolean(s.target)===(s.task_type===26),"Invalid mission review scope",503);
  return sealedServiceManifest(row,record,packs[s.task_type],s,"mission referee",edges(s));
}
