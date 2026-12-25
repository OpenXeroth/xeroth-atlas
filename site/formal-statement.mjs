// The Lean statement of a paper's claim or of one step of a mission. It is a contribution of its own, accepted before anybody proves it.
import pack from "../schemas/formal-statement-pack-v2.json" with {type:"json"};
import {all,canonical,demand,first,insist,sha,sql} from "./record.mjs";
import {fixedTheorem} from "./mission-theorem.mjs";
import {inTurn} from "./revision-loop.mjs";
import {statementFault} from "./proof-opening.mjs";
import {sourceFidelity,tested} from "./statement-checks.mjs";

export async function statementPack(){
  return {body:pack,sha256:await sha(canonical(pack))};
}
export function formalTargets(proposal){
  if(proposal.formal_statement)return [proposal.formal_statement.target];
  return proposal.mode==="mission" ? proposal.milestones||[] : [];
}
// What a proof of the step will say about definitions in other records.
export const linked=step=>(step.links||[]).map(l=>"Once it is proved, Atlas records that the definition is "+(l.type==="equivalent_to" ? "the same as" : "a special case of")+" the one in "+l.id+", revision "+l.revision+".");
// What a statement stands for, in words: the passage of the paper, or the step of the mission.
export async function standsFor(env,statement){
  const passage=statement.target.source_fidelity;
  if(passage)return ["It stands for this passage of "+passage.paper+" ("+passage.file+", byte "+passage.offset+"):",passage.quote];
  const row=await first(env,"SELECT body FROM revisions WHERE id=? AND revision=?",statement.claim.id,statement.claim.revision),q=JSON.parse(row.body).content;
  const step=q.mission.milestones.find(m=>m.id===statement.target.id);
  return ["It stands for step "+step.id+" of the mission “"+q.title+"”: "+step.title,"The step: "+step.task,"Done when: "+step.done_when,...linked(step),"The mission: "+q.body];
}
// Each Lean statement of a submission with its tests, for the people and assistants who review it.
export async function statementReport(env,p,checks){
  const lines=[];
  if(p.target_disproof){
    const {id,revision}=p.target_disproof.statement,row=await first(env,"SELECT body FROM revisions WHERE id=? AND revision=?",id,revision),of=JSON.parse(row.body).content.formal_statement;
    lines.push("","THE STATEMENT THAT IS DISPROVED "+of.target.formal_challenge.theorem,of.target.formal_challenge.source,"",...await standsFor(env,of),"",
      "The attached file is a Lean proof that this statement is false. An accept needs both checkers to have accepted it, so the proof is not in question. What you judge is whether the statement says what it stands for. If it does, the claim itself is false. If it does not, only the statement was wrong.",
      "Who found it, as the author says: "+p.target_disproof.attribution);
  }
  for(const target of formalTargets(p)){
    const fixed=target.formal_challenge,c=checks?.find(x=>x.milestone===target.id);
    if(!fixed || !c)continue;
    lines.push("","THE LEAN STATEMENT "+fixed.theorem,fixed.source,"",
      ...(p.formal_statement ? await standsFor(env,p.formal_statement) : ["It stands for step "+target.id+": "+target.title,"The step: "+target.task,"Done when: "+target.done_when,...linked(target)]));
    const fault=statementFault(c),read=c.blind_readback;
    if(fault){lines.push("","IT FAILED A TEST. "+fault);continue;}
    if(c.worked_instance)lines.push("","THE WORKED EXAMPLE. Both checkers accept it as a proof that every assumption can hold at once, also those behind \"there is\" and behind the file's own definitions:",fixed.example);
    if(read)lines.push("","THE BLIND READING. "+read.model+" saw only this text and was asked what it states:",read.declaration,
      ...(read.report ? ["Reading: "+read.report.reading,"Assumptions: "+read.report.assumptions,"Conclusion: "+read.report.conclusion,"Limits: "+read.report.limits] : ["It gave no usable reading."]));
    lines.push("","Lean's standard tactics do not prove the statement.");
    if(c.prior_search)lines.push("EARLIER PROOFS UNDER A SIMILAR NAME, in Formalpedia at "+c.prior_search.snapshot.slice(0,12)+":",
      ...c.prior_search.results.map(r=>"- "+r.query+": "+(r.matches.map(m=>m.name+" ("+m.status+")").join(", ")||"none")));
  }
  return lines;
}
// The words of a step. A statement holds for these words only.
export const stepWords=step=>sha(canonical([step.task,step.done_when]));
const table=`CREATE TABLE IF NOT EXISTS step_statements(mission TEXT NOT NULL,milestone TEXT NOT NULL,words TEXT NOT NULL,
  publication TEXT PRIMARY KEY REFERENCES publications(id),disproof TEXT REFERENCES publications(id))`;
const standing="CREATE UNIQUE INDEX IF NOT EXISTS one_statement_per_step ON step_statements(mission,milestone,words) WHERE disproof IS NULL";
const prepare=env=>env.DB.batch([sql(env,table),sql(env,standing)]);

// The accepted statement of each step of a mission that has one of its own.
export async function statementsOf(env,q){
  const found=new Map();
  if(q?.kind!=="question" || !q.content.mission || !env.DB || !await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='step_statements'"))return found;
  for(const row of await all(env,`SELECT r.id,r.revision,s.words,json_extract(r.body,'$.content.formal_statement.target') AS target FROM step_statements s
    JOIN publications p ON p.id=s.publication AND p.archived=1 JOIN revisions r ON r.seq=p.seq AND json_type(r.body,'$.content.formal_statement')='object' WHERE s.mission=? AND s.disproof IS NULL`,q.id)){
    const target=JSON.parse(row.target),step=q.content.mission.milestones.find(m=>m.id===target.id);
    if(step && !step.formal_challenge && row.words===await stepWords(step))found.set(step.id,{formal_challenge:target.formal_challenge,statement:{id:row.id,revision:row.revision}});
  }
  return found;
}

export async function formalStatement(env,form,fields,record){
  insist(fields.mode==="investigation" && !fields.new_source && !form.milestone,"Choose the claim or the mission step that the statement is for",409);
  const current=await statementPack();
  insist(current.sha256===form.statement_pack_sha256,"Use the current statement instructions",409);
  const formal=await fixedTheorem(form.lean_theorem?.trim(),form.lean_source,form.lean_environment||"standard",form.lean_example||"");
  if(record.kind==="question"){
    const step=record.content.mission?.milestones.find(m=>m.id===form.statement_milestone);
    demand(step,"milestone_unknown","statement_milestone",null,409);
    insist(step.evidence.includes("lean_proof") && !step.formal_challenge,"This step needs no statement of its own",409);
    insist(!(await statementsOf(env,record)).has(step.id),"The statement of this step is fixed already. It can be proved or disproved.",409);
    insist(!await first(env,`SELECT 1 FROM drafts d WHERE d.id<>? AND json_extract(d.proposal,'$.formal_statement.claim.id')=? AND json_extract(d.proposal,'$.formal_statement.target.id')=? AND ${await inTurn(env,"d")}`,form.revise||"",record.id,step.id),
      "Another statement of this step is waiting for its reviews. If it is not accepted, the step opens again.",409);
    return {claim:fields.target,claim_sha256:await stepWords(step),pack_sha256:current.sha256,target:{id:step.id,formal_challenge:formal}};
  }
  const claim=record.content.source_claim;
  insist(claim && fields.source_passage_sha256===claim.receipt_sha256,"Choose the recorded paper claim and attach its exact original passage",409);
  const passage=await sourceFidelity(form.source_passage);
  insist(claim.paper===passage.paper && claim.quote===passage.quote && claim.offset===passage.offset,"The passage differs from the accepted claim",409);
  return {claim:fields.target,claim_sha256:claim.sha256,pack_sha256:current.sha256,target:{id:"claim",formal_challenge:formal,source_fidelity:passage}};
}

export async function acceptFormalStatement(env,statement,round){
  const checked=round.proof_opening?.checks;
  insist(round.fidelity_confirmed && round.prior_search_confirmed && checked?.length===1 && tested(checked[0]) && checked[0].challenge_sha256===statement.target.formal_challenge.sha256,
    "The fixed statement needs a passed fidelity assessment and a checked example",409);
  if(!statement.target.source_fidelity){
    await prepare(env);
    const step=[statement.claim.id,statement.target.id,statement.claim_sha256];
    insist(!await statedBefore(env,statement),"Another statement of this step was accepted first",409);
    return publication=>sql(env,"INSERT INTO step_statements(mission,milestone,words,publication) VALUES(?,?,?,?)",...step,publication);
  }
  const subject=await sha(canonical([statement.claim_sha256,checked[0].blind_readback.declaration_sha256]));
  await sql(env,"CREATE TABLE IF NOT EXISTS accepted_formal_statements(subject TEXT PRIMARY KEY,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))").run();
  insist(!await first(env,"SELECT 1 FROM accepted_formal_statements WHERE subject=?",subject),"An equivalent statement of this claim was already accepted",409);
  return publication=>sql(env,"INSERT INTO accepted_formal_statements(subject,publication) VALUES(?,?)",subject,publication);
}
// The steps of a mission whose statement is waiting for its reviews, or is with its author.
export async function statementsInTurn(env,mission){
  return new Set((await all(env,`SELECT json_extract(d.proposal,'$.formal_statement.target.id') AS step FROM drafts d
    WHERE json_extract(d.proposal,'$.formal_statement.claim.id')=? AND ${await inTurn(env,"d")}`,mission)).map(r=>r.step));
}
// Whether another statement of the same step was accepted first.
export async function statedBefore(env,statement){
  return !statement.target.source_fidelity && Boolean(await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='step_statements'")) &&
    Boolean(await first(env,"SELECT 1 FROM step_statements WHERE mission=? AND milestone=? AND words=? AND disproof IS NULL",statement.claim.id,statement.target.id,statement.claim_sha256));
}
// A disproved statement no longer stands, and its step can be stated again.
export async function dropStatement(env,statement){
  await prepare(env);
  return publication=>sql(env,"UPDATE step_statements SET disproof=? WHERE publication=(SELECT p.id FROM publications p JOIN revisions r ON r.seq=p.seq WHERE r.id=? AND r.revision=?)",publication,statement.id,statement.revision);
}
