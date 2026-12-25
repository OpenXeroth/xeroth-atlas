import {prerequisiteReplays} from "./proof-prerequisites.mjs";
import { comparatorFor, passed } from "./mission-theorem.mjs";
import {queueDecision} from "./science-decision.mjs";
import {canonical,first,hex,insist,sha,sql} from "./record.mjs";
const distinct=xs=>[...new Set(xs)];
// The two checkers decide on a proof of a statement that Atlas has fixed. Nobody else is asked.
export const byCheckers=f=>Boolean(f.milestone?.evidence_kind==="lean_proof" && !f.gap && f.milestone.pack?.body.fixed_theorem);
export const byCheckersSQL=d=>`COALESCE(json_extract(${d}.proposal,'$.milestone.evidence_kind')='lean_proof' AND json_type(${d}.proposal,'$.gap') IS NULL AND json_type(${d}.proposal,'$.milestone.pack.body.fixed_theorem')='object',0)`;
// Everything that the checkers run: such a proof, and Lean that a reviewer has to rely on.
export const machineChecked=f=>byCheckers(f) || f.proof_review_version===1;
const table=`CREATE TABLE IF NOT EXISTS milestone_proof_receipts(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,body TEXT NOT NULL,digest TEXT NOT NULL,
  PRIMARY KEY(draft,revision))`;
const filesOf=f=>(f.artifacts||[]).filter(a=>a.purpose==="proof").map(a=>a.sha256).sort();
function directReferences(value) {
  if (value?.schema === "atlas.direct-lean-references/1" && value.status === "unavailable" &&
      Object.keys(value).length === 2) return value;
  const fields = ["proof_theorems", "schema", "statement_definitions"];
  insist(value && canonical(Object.keys(value).sort()) === canonical(fields) &&
    value.schema === "atlas.direct-lean-references/1", "Unknown Lean reference evidence", 409);
  for (const group of [value.statement_definitions, value.proof_theorems]) {
    insist(group && canonical(Object.keys(group).sort()) === canonical(["names", "omitted"]) &&
      Number.isSafeInteger(group.omitted) && group.omitted >= 0 && Array.isArray(group.names) &&
      group.names.length <= 64 && group.names.every((name, i, all) =>
        typeof name === "string" && name.length <= 240 && /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(name) &&
        name.trim() === name && (!i || all[i - 1] < name)), "Invalid direct Lean references", 409);
  }
  return value;
}
export async function receiveProof(env,data){
  insist(typeof data.draft==="string" && hex(data.revision),"Invalid draft revision");
  const row=await first(env,"SELECT nonce,status,proposal FROM drafts WHERE id=?",data.draft);
  insist(row && row.nonce===data.revision,"Scientific draft revision changed",409);
  const f=JSON.parse(row.proposal);
  const counterexample=f.error_report?.counterexample || f.target_disproof?.counterexample;
  insist(f.target && machineChecked(f),"Nothing in this submission needs a Lean proof",409);
  const fixed=counterexample || byCheckers(f) && f.milestone.pack.body.fixed_theorem,template=f.proof_port || fixed && await comparatorFor(fixed);
  const files=filesOf(f);
  insist(files.length>0 && Array.isArray(data.results) && data.results.length===files.length &&
    distinct(files).length===files.length && data.results.every(r=>r && hex(r.solution_sha256)) &&
    canonical(data.results.map(r=>r.solution_sha256).sort())===canonical(files),"Proof attachment fingerprints differ",409);
  insist(typeof data.build==="string" && /^[a-f0-9-]{36}$/.test(data.build) && hex(data.result_sha256),"Missing proof execution identity");
  const failures=data.results.filter(r=>r.verdict && r.verdict!=="verified");
  const objections=new Set(["declarations_checked_challenge_unbound","challenge_replay_unsuccessful","no_theorems","uses_sorry","extra_axioms","build_failed","forbidden","timeout","inspection_limit","mission_challenge_unbound"]);
  insist(failures.every(r=>objections.has(r.verdict)),"Unknown proof objection",409);
  const checks=await Promise.all(data.results.filter(r=>!failures.includes(r)).map(async r=>{
    insist(passed(r,template),"Kernel receipt differs from the fixed target",409);
    return {...(Object.hasOwn(r,"direct_references") ? {direct_references:directReferences(r.direct_references)} : {}),
      theorem:r.theorem,toolchain_image:r.toolchain_image,challenge_sha256:r.challenge_sha256,solution_sha256:r.solution_sha256,
      solution_export_sha256:r.solution_export_sha256,challenge_export_sha256:r.challenge_export_sha256,config_sha256:r.config_sha256,
      trusted_module_sha256:r.trusted_module_sha256??null,kernels:["Lean","Nanoda"]};
  }));
  checks.sort((a,b)=>a.solution_sha256.localeCompare(b.solution_sha256));
  const comparisons=await prerequisiteReplays(env,f,checks,data.prerequisite_replays);
  const body=canonical({...(comparisons.length ? {prerequisite_replays:comparisons} : {}),build:data.build,result_sha256:data.result_sha256,target:f.target,...(f.proof_port ? {proof_port:await sha(canonical(f.proof_port))} : f.target_disproof ? {disproof:f.target_disproof.statement} : counterexample ? {error_report:f.error_report.sha256} : {milestone:f.milestone.id}),checks,
    ...(failures.length ? {objections:failures.map(r=>({file:r.solution_sha256,verdict:r.verdict,...(r.detail?{detail:String(r.detail).slice(-1500)}:{})}))} : {})});
  const digest=await sha(body);
  await sql(env,table).run();
  await sql(env,`INSERT INTO milestone_proof_receipts(draft,revision,body,digest) SELECT id,nonce,?,? FROM drafts
    WHERE id=? AND nonce=? AND status IN ('received','screening','review') ON CONFLICT DO NOTHING`,body,digest,data.draft,data.revision).run();
  const stored=await first(env,"SELECT digest FROM milestone_proof_receipts WHERE draft=? AND revision=?",data.draft,data.revision);
  insist(stored?.digest===digest,"A different proof run is already retained or the revision has closed",409);
  // A refused file goes straight back to its author. A proof of a fixed statement needs nobody else to be accepted.
  if(failures.length || byCheckers(f))await queueDecision(env,data.draft,data.revision,failures.length?"unproved":"proved");
  return {digest};
}
const verdicts={mission_challenge_unbound:"Atlas has not fixed a statement for this step",declarations_checked_challenge_unbound:"Atlas has not fixed a statement for this step",
  no_theorems:"it holds no theorem",build_failed:"Lean could not read it",inspection_limit:"it was too large to inspect",
  uses_sorry:"it still contains sorry",extra_axioms:"it uses an axiom beyond Lean's standard three",forbidden:"it uses a command that is not accepted",timeout:"it took longer than the time allowed",
  challenge_replay_unsuccessful:"Lean does not accept it as a proof of the fixed statement"};
// What the checkers found wrong, in words for the author.
export async function proofFault(env,draft){
  const row=await first(env,"SELECT body FROM milestone_proof_receipts WHERE draft=? AND revision=?",draft.id,draft.nonce);
  return JSON.parse(row.body).objections.map(o=>"The proof in file "+o.file.slice(0,12)+" was not accepted: "+(verdicts[o.verdict]||o.verdict.replaceAll("_"," "))+"."+(o.detail?"\n"+o.detail:"")).join("\n\n");
}
export async function requiredProof(env,draft,proposal){
  const files=filesOf(proposal);
  if(!machineChecked(proposal))return null;
  insist(files.length,"A Lean proof has to be attached",409);
  await sql(env,table).run();
  const stored=await first(env,"SELECT body,digest FROM milestone_proof_receipts WHERE draft=? AND revision=?",draft.id,draft.nonce);
  insist(stored && await sha(stored.body)===stored.digest,"Both checkers have to replay the proof first",409);
  const evidence=JSON.parse(stored.body);
  insist(!evidence.objections?.length,"Proof replay reported "+(evidence.objections||[]).map(x=>x.verdict).join(", "),409);
  insist(canonical(evidence.checks.map(r=>r.solution_sha256).sort())===canonical(files),"Kernel receipt does not cover the submitted proofs",409);
  return evidence;
}

export async function reviewedProofDigest(env, draft, proposal, supplied) {
  if (proposal.proof_review_version !== 1) return null;
  const receipt = await requiredProof(env, draft, proposal);
  insist(receipt, "A proof assessment requires a retained kernel receipt", 409);
  const digest = await sha(canonical(receipt));
  insist(supplied === digest, "Read the current two-kernel receipt before accepting this proof", 409);
  return digest;
}
