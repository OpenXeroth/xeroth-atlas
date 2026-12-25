// The tests of a statement before anybody may prove it: a reading by someone who has not seen the claim, and an example in
// which every assumption holds. The site makes the same texts again and compares the fingerprints with what the checker ran.
import {checkSearch,existingNativeProof} from "./existing-proof.mjs";
import {blindContributorPack} from "./blind-contributor.mjs";
import {EXAMPLE,blindText,exampleFiles} from "./lean-statement.mjs";
import {comparatorFor,passed,receiptOf} from "./mission-theorem.mjs";
import {canonical,first,hex,insist,sha} from "./record.mjs";
import {checkSourcePassage} from "./source-passage.mjs";

export const buildId=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const exampleProtocol="atlas.lean-example/1",readingProtocol="atlas.blind-reading/2",parts=["assumptions","conclusion","limits","reading"];

export async function sourceFidelity(raw){
  if(!raw)return null;
  insist(typeof raw==="string" && raw.length<=20000,"Supply a source passage receipt of at most 20 KB");
  let receipt;
  try{receipt=JSON.parse(raw);}catch{insist(false,"The source passage receipt must be JSON");}
  const match=await checkSourcePassage(receipt);
  return {paper:match.paper,file:match.file,offset:receipt.offset,quote:receipt.quote,receipt,sha256:await sha(canonical(receipt))};
}

export async function checkedExample(w,fixed){
  insist(w?.protocol===exampleProtocol && ["verified","unverified"].includes(w.status) && buildId.test(w.build) && hex(w.result_sha256),"The worked example has no result from the checker",409);
  const files=exampleFiles(fixed.source,fixed.example),made={challenge_sha256:await sha(files.challenge),solution_sha256:await sha(files.solution)};
  insist(Object.entries(made).every(([k,v])=>w[k]===v),"The checker ran another example than the one supplied",409);
  const result={protocol:exampleProtocol,status:w.status,...made,build:w.build,result_sha256:w.result_sha256};
  if(w.status==="unverified")return {...result,detail:String(w.detail||"").slice(-1500)};
  const target=await comparatorFor({theorem:EXAMPLE,source:files.challenge,sha256:made.challenge_sha256,profile:fixed.profile,toolchain_image:fixed.toolchain_image});
  insist(passed(w.receipt,target) && w.receipt.solution_sha256===made.solution_sha256,"The worked example lacks its receipt from both checkers",409);
  return {...result,receipt:receiptOf(w.receipt)};
}

export async function checkedReading(r,source){
  const declaration=blindText(source),declaration_sha256=await sha(declaration),{sha256}=await blindContributorPack();
  insist(r?.protocol===readingProtocol && ["read","unusable_response"].includes(r.status) && typeof r.model==="string" && r.model.trim() && r.model.length<=120,"The blind reading is incomplete",409);
  insist(r.declaration_sha256===declaration_sha256 && r.instructions_sha256===sha256,"The blind reading is of another statement, or was made under other instructions",409);
  const result={protocol:readingProtocol,model:r.model,status:r.status,declaration,declaration_sha256,instructions_sha256:sha256};
  if(r.status!=="read")return result;
  insist(r.report && canonical(Object.keys(r.report).sort())===canonical(parts) && parts.every(k=>typeof r.report[k]==="string" && r.report[k].trim() && r.report[k].length<=2400),"The blind reading is incomplete",409);
  return {...result,report:r.report};
}
export const needsComparison=checks=>Boolean(checks?.some(c=>c.blind_readback?.status==="read"));
// Nobody proves a statement before these have passed.
export const tested=c=>c?.status==="closure_unestablished" && hex(c.challenge_export_sha256) && c.worked_instance?.status==="verified" && c.blind_readback?.status==="read" && Boolean(c.prior_search);

// Whether somebody has already proved this statement, here or under other names in another mission.
export const provedBefore=async(env,fixed)=>existingNativeProof(env,{challenge_sha256:fixed.sha256,blind_readback:{declaration_sha256:await sha(blindText(fixed.source))}});
// The decision that fixed the statement of a step: the one on the mission, or a later one on the statement alone.
export async function priorQualification(env,proposal){
  const step=proposal.milestone,statement=step.pack?.body.statement || proposal.target;
  const row=await first(env,`SELECT q.body AS record,d.body AS decision FROM revisions q JOIN revisions d ON d.seq=q.seq
    AND d.kind='review_decision' AND json_extract(d.body,'$.content.target.id')=q.id AND json_extract(d.body,'$.content.target.revision')=q.revision
    WHERE q.id=? AND q.revision=?`,statement.id,statement.revision);
  if(!row)return null;
  const {mission,formal_statement:own}=JSON.parse(row.record).content,round=JSON.parse(row.decision).content.referee_round,opening=round?.proof_opening;
  const item=own ? own.target : mission?.milestones.find(m=>m.id===step.id),c=opening?.checks.find(x=>x.milestone===item?.id);
  if(!tested(c) || !round.fidelity_confirmed || !round.prior_search_confirmed || c.challenge_sha256!==item.formal_challenge.sha256 || await sha(canonical(opening.checks))!==opening.sha256)return null;
  checkSearch(c.prior_search);
  insist(!await existingNativeProof(env,c),"A checked proof already exists in the Atlas register. Link that decision.",409);
  return {statement:{id:statement.id,revision:statement.revision},opening_sha256:opening.sha256,challenge_sha256:c.challenge_sha256,declaration_sha256:c.blind_readback.declaration_sha256,
    worked_proof_sha256:c.worked_instance.receipt.solution_sha256,prior_search_sha256:await sha(canonical(c.prior_search))};
}
