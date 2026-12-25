import {prerequisiteReplays} from "./proof-prerequisites.mjs";
import { comparatorFor } from "./mission-theorem.mjs";
import benford from "../examples/benford-replay/receipt.json" with {type:"json"};
import heavyLimit from "../examples/g2-mathlib-replay/receipt.json" with {type:"json"};
import {canonical,first,hex,insist,sha,sql} from "./record.mjs";
const challenges=new Map([benford,heavyLimit].map(r=>[r.challenge_sha256,r]));
const distinct=xs=>[...new Set(xs)];
export async function challengeOf(mission,proposal){
  const milestone=mission.content.mission?.milestones?.find(m=>m.id===proposal.milestone?.id);
  if(!milestone)return null;
  if(milestone.formal_challenge)return comparatorFor(milestone.formal_challenge);
  return legacyChallenge(milestone);
}
export function legacyChallenge(milestone){
  const pins=distinct([...String(milestone.task+"\n"+milestone.done_when).matchAll(/https:\/\/atlas\.xeroth\.ai\/checks\/lean\/challenges\/([a-f0-9]{64})(?![\w/])/g)].map(m=>m[1]));
  return pins.length===1?challenges.get(pins[0])||null:null;
}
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
  const counterexample=f.error_report?.counterexample;
  insist(f.target && (f.milestone || f.proof_port || counterexample),"Nothing in this submission needs a Lean proof",409);
  const prior=await first(env,"SELECT body FROM revisions WHERE id=? AND revision=?",f.target.id,f.target.revision);
  const template=f.proof_port || (counterexample ? await comparatorFor(counterexample) : prior && await challengeOf(JSON.parse(prior.body),f));

  const files=filesOf(f);
  insist(files.length>0 && Array.isArray(data.results) && data.results.length===files.length &&
    distinct(files).length===files.length && data.results.every(r=>r && hex(r.solution_sha256)) &&
    canonical(data.results.map(r=>r.solution_sha256).sort())===canonical(files),"Proof attachment fingerprints differ",409);
  insist(typeof data.build==="string" && /^[a-f0-9-]{36}$/.test(data.build) && hex(data.result_sha256),"Missing proof execution identity");
  const failures=data.results.filter(r=>r.verdict && r.verdict!=="verified");
  const objections=new Set(["declarations_checked_challenge_unbound","challenge_replay_unsuccessful","no_theorems","uses_sorry","extra_axioms","build_failed","forbidden","timeout","inspection_limit","mission_challenge_unbound"]);
  insist(failures.every(r=>objections.has(r.verdict)),"Unknown proof objection",409);
  const checks=await Promise.all(data.results.filter(r=>!failures.includes(r)).map(async r=>{
    insist(template,"The fixed milestone has no supported challenge",409);
    insist(r.state==="checked" && r.challenge_sha256===template.challenge_sha256 && r.theorem===template.theorem &&
      r.toolchain_image===template.toolchain_image && hex(r.challenge_export_sha256) && (!template.challenge_export_sha256 || r.challenge_export_sha256===template.challenge_export_sha256) &&
      r.config_sha256===template.config_sha256 && (r.trusted_module_sha256??null)===(template.trusted_module_sha256??null) &&
      hex(r.solution_export_sha256) && canonical(r.kernels)===canonical(["Lean","Nanoda"]),"Kernel receipt differs from the fixed target",409);
    let automation;
    if (r.automation) {
      const a=r.automation;
      insist(a.method==="atlas.standard-automation/1" && ["closed","unestablished"].includes(a.status),"Unknown automation result",409);
      automation={method:a.method,status:a.status};
      if (a.status==="closed") {
        insist(typeof a.source==="string" && a.source.length<=20000 && await sha(a.source)===a.solution_sha256 &&
          hex(a.solution_export_sha256),"Missing independently checked automatic proof",409);
        Object.assign(automation,{source:a.source,solution_sha256:a.solution_sha256,solution_export_sha256:a.solution_export_sha256});
      }
    }
    return {...(Object.hasOwn(r,"direct_references") ? {direct_references:directReferences(r.direct_references)} : {}),
      ...(automation ? {automation} : {}),theorem:r.theorem,toolchain_image:r.toolchain_image,challenge_sha256:r.challenge_sha256,solution_sha256:r.solution_sha256,
      solution_export_sha256:r.solution_export_sha256,challenge_export_sha256:r.challenge_export_sha256,config_sha256:r.config_sha256,
      trusted_module_sha256:r.trusted_module_sha256??null,kernels:["Lean","Nanoda"]};
  }));
  checks.sort((a,b)=>a.solution_sha256.localeCompare(b.solution_sha256));
  const comparisons=await prerequisiteReplays(env,f,checks,data.prerequisite_replays);
  const body=canonical({...(comparisons.length ? {prerequisite_replays:comparisons} : {}),build:data.build,result_sha256:data.result_sha256,target:f.target,...(f.proof_port ? {proof_port:f.proof_port.contribution} : counterexample ? {error_report:f.error_report.sha256} : {milestone:f.milestone.id}),checks,
    ...(failures.length ? {objections:failures.map(r=>({file:r.solution_sha256,verdict:r.verdict}))} : {})});
  const digest=await sha(body);
  await sql(env,table).run();
  await sql(env,`INSERT INTO milestone_proof_receipts(draft,revision,body,digest) SELECT id,nonce,?,? FROM drafts
    WHERE id=? AND nonce=? AND status IN ('received','screening','review') ON CONFLICT DO NOTHING`,body,digest,data.draft,data.revision).run();
  const stored=await first(env,"SELECT digest FROM milestone_proof_receipts WHERE draft=? AND revision=?",data.draft,data.revision);
  insist(stored?.digest===digest,"A different proof run is already retained or the revision has closed",409);
  return {digest};
}
export async function requiredProof(env,draft,proposal){
  const files=filesOf(proposal);
  if(!files.length && proposal.milestone?.evidence_kind!=="lean_proof")return null;
  insist(files.length,"The milestone requires a proof attachment",409);
  await sql(env,table).run();
  const stored=await first(env,"SELECT body,digest FROM milestone_proof_receipts WHERE draft=? AND revision=?",draft.id,draft.nonce);
  insist(stored && await sha(stored.body)===stored.digest,"Acceptance awaits a successful two-kernel replay of the fixed milestone",409);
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
