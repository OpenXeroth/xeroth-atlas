import pack from "../schemas/calculator-trial-pack-v1.json" with {type:"json"};
import {canonical,first,hex,insist,sha,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS calculator_trials(draft TEXT NOT NULL REFERENCES drafts(id),
 revision TEXT NOT NULL,digest TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(draft,revision))`;
export async function calculatorPack(){return {body:pack,sha256:await sha(canonical(pack))};}
export async function prepareCalculator(form,fields){
  const artifact=fields.artifacts[0];
  insist(fields.mode==="investigation" && !form.milestone && form.calculator_pack_sha256===(await calculatorPack()).sha256,
    "Select the current calculator qualification instructions",409);
  insist(fields.artifacts.length===1 && artifact.purpose==="calculation" && artifact.bytes<=1024*1024,
    "Attach one Python calculator under 1 MiB");
  return {task_type:40,class_id:pack.class_id,casebook_sha256:pack.casebook_sha256,source_sha256:artifact.sha256,pack_sha256:form.calculator_pack_sha256};
}
export async function receiveCalculator(env,data){
  const draft=await first(env,"SELECT nonce,proposal FROM drafts WHERE id=?",data.draft);
  insist(draft && draft.nonce===data.revision,"Calculator submission changed",409);
  const spec=JSON.parse(draft.proposal).calculator;
  insist(spec && spec.class_id===data.class_id && spec.source_sha256===data.source_sha256 &&
    data.casebook_sha256===spec.casebook_sha256 && data.casebook_sha256===pack.casebook_sha256 &&
    data.image===pack.runtime_image && data.count===pack.count && Number.isInteger(data.passed) &&
    data.passed>=0 && data.passed<=data.count && typeof data.valid_output==="boolean" && (data.valid_output || data.passed===0) &&
    hex(data.program_sha256) && hex(data.driver_sha256) && hex(data.result_sha256) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(data.build),
    "Calculator receipt differs from the submitted source, private tests or approved runtime",409);
  const body=canonical(Object.fromEntries(["draft","revision","class_id","source_sha256","casebook_sha256","image","count","passed","valid_output","program_sha256","driver_sha256","result_sha256","build"].map(k=>[k,data[k]])));
  const digest=await sha(body);
  await sql(env,table).run();
  await sql(env,`INSERT INTO calculator_trials SELECT id,nonce,?,? FROM drafts WHERE id=? AND nonce=?
    AND status IN ('received','review','screening') ON CONFLICT DO NOTHING`,digest,body,data.draft,data.revision).run();
  const prior=await first(env,"SELECT digest FROM calculator_trials WHERE draft=? AND revision=?",data.draft,data.revision);
  insist(prior?.digest===digest,"A different trial is retained or the submission has closed",409);
  return {digest};
}
export async function acceptCalculator(env,draft,spec){
  await sql(env,table).run();
  const row=await first(env,"SELECT body,digest FROM calculator_trials WHERE draft=? AND revision=?",draft.id,draft.nonce);
  insist(row && await sha(row.body)===row.digest,"Acceptance awaits the private known-answer tests",409);
  const trial=JSON.parse(row.body);
  insist(trial.valid_output && trial.passed===pack.count && trial.count===pack.count && trial.source_sha256===spec.source_sha256,
    "The submitted calculator did not pass every hidden case",409);
  // This index is part of the public record schema on the writer. A restore preserves the
  // records, and recreating the index enforces the same uniqueness for historical records.
  await sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS accepted_calculator_sources ON revisions(
    json_extract(body,'$.content.calculator.class_id'),json_extract(body,'$.content.calculator.program_sha256'))
    WHERE kind='investigation' AND json_type(body,'$.content.calculator')='object'`).run();
  insist(!await first(env,`SELECT 1 FROM revisions WHERE kind='investigation' AND json_type(body,'$.content.calculator')='object'
    AND json_extract(body,'$.content.calculator.class_id')=? AND json_extract(body,'$.content.calculator.program_sha256')=?`,
    spec.class_id,trial.program_sha256),"The same calculator has already received credit for this class",409);
  return trial;
}
