// A Lean proof that a fixed statement is false. The statement then goes back to be compared with the claim again.
import pack from "../schemas/target-disproof-pack-v2.json" with {type:"json"};
import {DISPROOF,disproofFiles} from "./lean-statement.mjs";
import {dropStatement} from "./formal-statement.mjs";
import {canonical,first,insist,sha,sql,words} from "./record.mjs";

export async function disproofPack(){return {body:pack,sha256:await sha(canonical(pack))};}
const fallen=`EXISTS(SELECT 1 FROM revisions d JOIN publications p ON p.seq=d.seq WHERE d.kind='investigation' AND json_extract(d.body,'$.content.target_disproof.statement.id')=?
  AND json_extract(d.body,'$.content.target_disproof.statement.revision')=?)`;

export async function prepareDisproof(env,form,fields,record){
  const statement=record.content.formal_statement;
  insist(fields.mode==="investigation" && !fields.new_source && !form.milestone && statement,"Choose an accepted formal statement",409);
  insist(await first(env,"SELECT 1 FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1 WHERE r.id=? AND r.revision=?",record.id,record.revision),"The original statement needs a published acceptance",409);
  insist(!(await first(env,"SELECT "+fallen+" AS fell",record.id,record.revision)).fell,"This statement has been disproved already",409);
  const current=await disproofPack(),fixed=statement.target.formal_challenge;
  insist(form.disproof_pack_sha256===current.sha256,"Inspect the current disproof requirements",409);
  insist(typeof form.disproof==="string" && form.disproof.trim() && form.disproof.length<=200000,"Supply the Lean proof that the statement is false");
  const files=disproofFiles(fixed.source,form.disproof.trim());
  return {file:files.solution,record:{statement:fields.target,pack_sha256:current.sha256,attribution:words(form.counterexample_origin,"origin of the counterexample",1000),
    counterexample:{theorem:DISPROOF,source:files.challenge,profile:fixed.profile,toolchain_image:fixed.toolchain_image,sha256:await sha(files.challenge)}}};
}
// What a reviewer finds when they compare the statement with the claim again.
export const meanings={claim_false:"The claim itself is false",statement_wrong:"Only the Lean statement is false. It does not say what the claim says"};
export async function disproofReview(d,form,accepting){
  const sha256=await sha(canonical(d));
  insist(form.disproof_sha256===sha256,"Inspect the exact disproof before you submit",409);
  insist(!accepting || Object.hasOwn(meanings,form.disproof_meaning),"Say what the disproof means",409);
  return {sha256,...(accepting?{meaning:form.disproof_meaning}:{}),comparison:words(form.disproof_comparison,"comparison of the statement with the claim",2400)};
}

export async function acceptDisproof(env,d,receipt,round,reports,commitments){
  insist(receipt?.checks.length===1 && receipt.checks[0].challenge_sha256===d.counterexample.sha256,"Both checkers have to accept the disproof",409);
  insist(!(await first(env,"SELECT "+fallen+" AS fell",d.statement.id,d.statement.revision)).fell,"This statement has been disproved already",409);
  const sha256=await sha(canonical(d));
  round.disproof_reviews=reports.map((report,i)=>{
    insist(report.disproof_test?.sha256===sha256,"Every reviewer must compare this statement with the claim",409);
    return {commitment:commitments[i],...report.disproof_test};
  });
  return dropStatement(env,d.statement);
}
