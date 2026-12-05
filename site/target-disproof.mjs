import pack from "../schemas/target-disproof-pack-v1.json" with {type:"json"};
import {canonical,first,insist,sha,sql,words} from "./record.mjs";
import {workedValues} from "./mission-theorem.mjs";

export async function disproofPack(){return {body:pack,sha256:await sha(canonical(pack))};}

export async function prepareDisproof(env,form,fields,record) {
  const statement=record.content.formal_statement;
  insist(fields.mode==="investigation" && !fields.new_source && !form.milestone && statement,
    "Choose an accepted formal statement",409);
  const table=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='accepted_formal_statements'");
  insist(table && await first(env,`SELECT 1 FROM revisions r JOIN publications p ON p.seq=r.seq
    JOIN accepted_formal_statements a ON a.publication=p.id WHERE r.id=? AND r.revision=? AND p.archived=1`,
    record.id,record.revision),"The original statement needs a published acceptance",409);
  const current=await disproofPack();
  insist(form.disproof_pack_sha256===current.sha256,"Inspect the current disproof requirements",409);
  const values=workedValues(form.counterexample_values);
  const orig=statement.target;
  insist(!form.lean_source && !form.lean_theorem,"The declaration comes from the accepted statement",409);
  return {statement:fields.target,pack_sha256:current.sha256,attribution:words(form.counterexample_origin,"origin of the counterexample",1000),
    target:{...orig,formal_challenge:{...orig.formal_challenge,worked_values:values}}};
}

export async function acceptDisproof(env,proposal,round,reports) {
  const d=proposal.target_disproof,opening=round.proof_opening;
  const c=opening?.checks?.length===1 && opening.checks[0];
  insist(c?.worked_conclusion?.status==="refuted_at_input" && c.challenge_sha256===d.target.formal_challenge.sha256 &&
    c.fidelity_sha256===d.target.source_fidelity.sha256 && round.fidelity_confirmed && round.prior_search_confirmed,
    "This input must refute the recorded conclusion under its original assumptions",409);
  const proof=c.worked_conclusion.receipt.solution_sha256;
  const accepting=reports.filter(report=>report.verdict==="accept");
  insist(accepting.length===2 && accepting.every(report=>
    report.readback_comparison?.opening_sha256===opening.sha256 &&
    report.readback_comparison?.counterexample_sha256===proof && report.mission_review_test?.task_type===7),
    "A disproof needs two fresh source assessments of this checked counterexample",409);
  round.counterexample_sha256=proof;
  const subject=await sha(canonical([d.target.source_fidelity.sha256,c.blind_readback.declaration_sha256]));
  await sql(env,"CREATE TABLE IF NOT EXISTS accepted_target_disproofs(subject TEXT PRIMARY KEY,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))").run();
  insist(!await first(env,"SELECT 1 FROM accepted_target_disproofs WHERE subject=?",subject),"A disproof is already recorded for this statement",409);
  return publication=>sql(env,"INSERT INTO accepted_target_disproofs VALUES(?,?)",subject,publication);
}
