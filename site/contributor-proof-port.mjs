import pack from "../schemas/proof-port-pack-v1.json" with {type:"json"};
import {canonical,first,hex,insist,pin,sha,sql} from "./record.mjs";

export async function portPack(){return {body:pack,sha256:await sha(canonical(pack))};}
export async function preparePort(env,form,fields,original){
  const fixed=original.content.milestone?.pack?.body?.fixed_theorem;
  insist(fields.mode==="investigation" && !fields.new_source && !form.milestone && fixed?.profile==="standard" &&
    fixed.toolchain_image===pack.previous_image && await sha(fixed.source)===fixed.sha256,
    "Select a previously accepted, fixed standard Lean proof on 4.35.0",409);
  insist(form.port_pack_sha256===(await portPack()).sha256 && hex(form.original_proof_sha256),"Select the exact earlier proof and current port instructions",409);
  const proofs=fields.artifacts.filter(a=>a.purpose==="proof");
  insist(proofs.length===1 && fields.artifacts.length===1,"Attach just the ported Lean proof");
  const row=await first(env,`SELECT c.contribution,d.body FROM contribution_certificates c
    JOIN publications p ON p.id=c.publication AND p.archived=1
    JOIN revisions d ON d.seq=p.seq AND d.kind='review_decision'
    WHERE c.record=? AND c.revision=? AND json_extract(d.body,'$.content.target.id')=c.record
    AND json_extract(d.body,'$.content.target.revision')=c.revision`,original.id,original.revision);
  const round=row && JSON.parse(row.body).content.referee_round;
  const prior=round?.kernel_replay?.checks?.find(c=>c.solution_sha256===form.original_proof_sha256);
  insist(round?.proof_award_status==="qualified_before_opening" && round.verdict==="accept" &&
    prior?.challenge_sha256===fixed.sha256 && prior.toolchain_image===pack.previous_image &&
    prior.theorem===fixed.theorem && !prior.trusted_module_sha256 &&
    original.content.artifacts.some(a=>a.purpose==="proof" && a.sha256===prior.solution_sha256),
    "The earlier proof must have an archived qualified acceptance on the original image",409);
  return {task_type:13,original:pin(original),contribution:row.contribution,previous_solution_sha256:prior.solution_sha256,
    challenge_sha256:fixed.sha256,theorem:fixed.theorem,config_sha256:prior.config_sha256,previous_image:pack.previous_image,
    toolchain_image:pack.toolchain_image,pack_sha256:form.port_pack_sha256};
}
export async function acceptPort(env,port,receipt){
  const check=receipt?.checks?.length===1 && receipt.checks[0];
  insist(check && check.toolchain_image===port.toolchain_image && check.challenge_sha256===port.challenge_sha256 &&
    check.config_sha256===port.config_sha256 && check.theorem===port.theorem &&
    canonical(check.kernels)===canonical(["Lean","Nanoda"]),"Acceptance requires a new two-kernel replay of the original statement",409);
  await sql(env,"CREATE TABLE IF NOT EXISTS accepted_proof_ports(subject TEXT PRIMARY KEY,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))").run();
  // Earlier private backups retained the accepted record but omitted the uniqueness table.
  // Check those immutable revisions too, including when recovering a backup made by that release.
  await sql(env,`CREATE INDEX IF NOT EXISTS proof_port_history ON revisions(
    json_extract(body,'$.content.proof_port.previous_solution_sha256'),
    json_extract(body,'$.content.proof_port.challenge_sha256'),
    json_extract(body,'$.content.proof_port.toolchain_image'))
    WHERE kind='investigation' AND json_type(body,'$.content.proof_port')='object'`).run();
  const historical=await first(env,`SELECT 1 FROM revisions WHERE kind='investigation' AND json_type(body,'$.content.proof_port')='object'
    AND json_extract(body,'$.content.proof_port.previous_solution_sha256')=?
    AND json_extract(body,'$.content.proof_port.challenge_sha256')=?
    AND json_extract(body,'$.content.proof_port.toolchain_image')=? LIMIT 1`,
    port.previous_solution_sha256,port.challenge_sha256,port.toolchain_image);
  const subject=await sha(canonical([port.challenge_sha256,port.previous_solution_sha256,port.toolchain_image]));
  insist(!historical && !await first(env,"SELECT 1 FROM accepted_proof_ports WHERE subject=?",subject),"This proof already has an accepted port to this environment",409);
  return publication=>sql(env,"INSERT INTO accepted_proof_ports VALUES(?,?)",subject,publication);
}
