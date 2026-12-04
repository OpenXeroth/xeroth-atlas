import pack from "../schemas/measurement-pack-v1.json" with {type:"json"};
import {all,bytes,canonical,external,first,insist,sha,sql,words} from "./record.mjs";
import {esc,field,hidden} from "./views.mjs";

export async function measurementPack() {
  return {body:pack,sha256:await sha(canonical(pack))};
}

const inputs = [
  ["quote","Exact passage giving the prediction",2000],
  ["quantity","Measured quantity",160],["unit","Common unit",120],
  ["prediction","Predicted value",50],["low","Reported lower endpoint",50],["high","Reported upper endpoint",50],
  ["uncertainty","Meaning of the interval, including its coverage if known",1000],
  ["regime","Conditions in which the observation and prediction apply",1400],
  ["dataset","External dataset URL",2000],["version","Dataset version or accession",300],
  ["origin","Who collected the observations, where and when",1400],
  ["independence","Why the observations are independent of the prediction",1800]
];
const checks = [
  ["provenance","Identify the data origin, release and exact report passage you verified"],
  ["comparison","Check the quantity, units, regime and interval against both sources"],
  ["independence","Assess data independence, shared inputs and material limitations"]
];
const sourceFields = ["body","statement","scope","outcome","conclusion"];
const ledger = "CREATE TABLE IF NOT EXISTS measurement_comparisons(identity TEXT PRIMARY KEY, publication TEXT UNIQUE NOT NULL REFERENCES publications(id))";

function fixed(raw) {
    insist(/^-?(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/.test(raw),"Use a decimal with up to eighteen places on either side of the point");
    const [whole,fraction=""] = raw.replace(/^-/,"").split(".");
    return BigInt(whole+fraction.padEnd(18,"0")) * (raw.startsWith("-") ? -1n : 1n);
}

export function intervalOutcome(prediction,low,high) {
  const p=fixed(prediction), l=fixed(low), h=fixed(high);
  insist(l<h,"Give an increasing measurement interval");
  return p<l || p>h ? "outside_reported_interval" : "inside_reported_interval";
}
export async function prepareMeasurement(env,d,target,fields) {
  insist(d.target!=="new" && !d.milestone && fields.mode==="investigation","Choose an existing revision for the measurement comparison");
  const current=await measurementPack();
  insist(d.measurement_pack===current.sha256,"Use the current measurement pack",409);
  const data=Object.fromEntries(inputs.map(([key,label,size])=>[key,words(d["measurement_"+key],label,size)]));
  data.dataset=external(data.dataset);
  const sourceField=d.measurement_field;
  const source=target.content[sourceField];
  insist(sourceFields.includes(sourceField) && typeof source==="string","Select the field containing the prediction");
  const at=source.indexOf(data.quote);
  insist(at>=0 && source.indexOf(data.quote,at+1)<0,"Quote one unique passage from the fixed prediction");
  const body={...data,field:sourceField,offset:bytes(source.slice(0,at)).length,target:fields.target,
    report:fields.source,locator:fields.locator,pack_sha256:current.sha256,
    outcome:intervalOutcome(data.prediction,data.low,data.high)};
  await measurementAward(env,body);
  return {...body,sha256:await sha(canonical(body))};
}
export async function measurementAward(env,spec) {
  if(!spec)return null;
  const identityOf = m => sha(canonical([m.target,m.dataset,m.version,m.quantity.normalize("NFC").trim().toLowerCase(),fixed(m.prediction).toString()]));
  const identity=await identityOf(spec);
  await sql(env,ledger).run();
  // Private pilot receipts used the passage offset in their deduplication key.
  // Re-key prior results for this revision from their immutable published content.
  const prior=await all(env,`SELECT mc.identity,mc.publication,json_extract(r.body,'$.content.measurement') AS evidence
    FROM relations dep JOIN revisions r ON r.id=dep.id AND r.revision=dep.revision
    JOIN publications p ON p.seq=r.seq JOIN measurement_comparisons mc ON mc.publication=p.id
    WHERE dep.target=? AND dep.consumed=? AND dep.type='explores' AND json_type(r.body,'$.content.measurement')='object'`,spec.target.id,spec.target.revision);
  for(const row of prior){
    const key=await identityOf(JSON.parse(row.evidence));
    if(row.identity!==key)await sql(env,"UPDATE measurement_comparisons SET identity=? WHERE publication=? AND identity=?",key,row.publication,row.identity).run();
  }
  insist(!await first(env,"SELECT 1 FROM measurement_comparisons WHERE identity=?",identity),"This measurement comparison already has an accepted contribution",409);
  return publication=>sql(env,"INSERT INTO measurement_comparisons VALUES(?,?)",identity,publication);
}
export function measurementReview(spec,d) {
  insist(d.measurement_sha256===spec.sha256,"Read the exact measurement and prediction",409);
  return {sha256:spec.sha256,verdict:d.verdict,...Object.fromEntries(checks.map(([k,l])=>[k,words(d["measure_review_"+k],l,2000)]))};
}
export function measurementReviews(spec,reports,commitments) {
  return reports.map((report,i)=>{
    const review=report.measurement_test;
    insist(review?.sha256===spec.sha256 && review.verdict===report.verdict,"Each referee must check the measurement, source and data independence",409);
    return {commitment:commitments[i],...review};
  });
}
export async function measurementForm(record,old,selected) {
  if(!record)return "";
  return '<details'+(selected?' open':'')+'><summary>Match a prediction to independent data</summary><label><input type="radio" name="task_type" value="16"'+(selected?' checked':'')+'> Submit a measurement comparison</label>'+
    hidden("measurement_pack",(await measurementPack()).sha256)+(record.content.field?"":field("measure_research_field","Research field",false,"",false))+
    '<p>Use the evidence URL and its locator for the published measurement report. Enter scalar values in the same unit.</p>'+
    '<label>Prediction field<select name="measurement_field">'+sourceFields.filter(k=>typeof record.content[k]==="string").map(k=>'<option'+(old?.field===k?' selected':'')+'>'+esc(k)+'</option>').join("")+'</select></label>'+
    inputs.map(([k,l,size])=>field("measurement_"+k,l,size>300,old?.[k]||"",false)).join("")+'</details>';
}
export function measurementReviewForm(spec) {
  return hidden("measurement_sha256",spec.sha256)+checks.map(([k,l])=>field("measure_review_"+k,l,true,"",false)).join("");
}
