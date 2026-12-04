import pack from "../schemas/scientific-correction-pack-v1.json" with {type:"json"};
import {all,canonical,first,hex,insist,sha,sql,words} from "./record.mjs";

export async function scientificCorrectionPack(){
  return {body:pack,sha256:await sha(canonical(pack))};
}
const table="CREATE TABLE IF NOT EXISTS scientific_corrections(identity TEXT PRIMARY KEY,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))";

export async function prepareCorrection(env,d,report,f){
  const error=report.content.error_report;
  insist(error && d.target!=="new" && !d.milestone && f.mode==="investigation","Start the correction from an accepted scientific error report");
  const contract=await scientificCorrectionPack();
  insist(d.correction_pack===contract.sha256 && d.correction_error_sha256===error.sha256,"Read the exact confirmed error and current requirements",409);
  // Imported data with similar content cannot establish that the native panel confirmed the error.
  const native=await first(env,"SELECT 1 FROM sqlite_master WHERE name='confirmed_error_reports' AND type='table'");
  insist(native && await first(env,`SELECT 1 FROM confirmed_error_reports e JOIN publications p ON p.id=e.publication AND p.archived=1
    JOIN revisions r ON r.seq=p.seq WHERE e.identity=? AND r.id=? AND r.revision=?`,error.identity,report.id,report.revision),"The cited error must have a recoverable confirmation",409);
  insist(f.body.trim()!==error.quote.trim(),"A correction must change the disputed statement");
  const body={report:f.target,original:error.target,error_sha256:error.sha256,pack_sha256:contract.sha256,
    quote:error.quote,statement:f.body,scope:f.limits,derivation:f.method};
  const spec={...body,sha256:await sha(canonical(body))};
  await correctionAward(env,spec);return spec;
}
export function correctionAssessment(spec,d){
  insist(d.correction_sha256===spec.sha256,"Read this exact corrected statement before sealing the assessment",409);
  return {sha256:spec.sha256,verdict:d.verdict,comparison:words(d.correction_comparison,"comparison with the confirmed error and original wording",3000),
    check:words(d.correction_check,"independent check of the revised result",3000),scope:words(d.correction_scope,"changes to assumptions and scope",2000)};
}
export async function correctionAward(env,spec){
  if(!spec)return null;
  await sql(env,table).run();
  const normalize=s=>s.normalize("NFC").replace(/\s+/gu," ").trim();
  const identity=await sha(canonical([spec.report,normalize(spec.statement),normalize(spec.scope)]));
  insist(!await first(env,"SELECT 1 FROM scientific_corrections WHERE identity=?",identity),"This corrected statement and scope have already been accepted",409);
  return publication=>sql(env,"INSERT INTO scientific_corrections VALUES(?,?)",identity,publication);
}

export async function correctionsFor(env,id,revision,checkpoint,before=null){
  insist(typeof id==="string" && id.length>0 && id.length<=8000 && hex(revision),"Supply the original record and revision",422);
  insist(before===null || /^[1-9][0-9]{0,13}$/.test(before),"Invalid correction cursor",422);
  const rows=await all(env,`SELECT r.id,r.revision,r.seq,json_extract(r.body,'$.content.scientific_correction') AS correction
    FROM relations e JOIN revisions r ON r.id=e.id AND r.revision=e.revision JOIN publications p ON p.seq=r.seq AND p.archived=1
    WHERE e.target=? AND e.consumed=? AND e.type='corrects' AND r.seq<=? AND r.seq<? AND json_type(r.body,'$.content.scientific_correction')='object'
    ORDER BY r.seq DESC LIMIT 21`,id,revision,checkpoint,before===null?Number.MAX_SAFE_INTEGER:Number(before));
  const results=rows.slice(0,20).map(r=>({...r,correction:JSON.parse(r.correction)}));
  return {results,next_before:rows.length>20?results.at(-1).seq:null,checkpoint};
}
