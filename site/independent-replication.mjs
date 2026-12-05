import pack from "../schemas/independent-replication-pack-v1.json" with {type:"json"};
import {canonical,external,first,hex,insist,sha,sql,words} from "./record.mjs";
import {intervalOutcome} from "./measurement.mjs";
import {esc,field,hidden} from "./views.mjs";

export async function replicationPack(){
  return {body:pack,sha256:await sha(canonical(pack))};
}

const inputs=[
  ["dataset","Permanent URL for the released replication data",2000],
  ["version","Data release, generation or accession",300],
  ["data_sha256","SHA-256 of the exact data file",64],
  ["origin","Who made the observations, where and when",1400],
  ["contribution","What you personally contributed to this replication",1800],
  ["independence","Compare the two teams, observations and shared inputs",1800],
  ["low","Lower endpoint in the original unit",50],
  ["high","Upper endpoint in the original unit",50],
  ["uncertainty","Coverage, interval construction and its applicability",1400]
];

export async function prepareReplication(env,form,fields,original,account){
  const prior=original.content.measurement;
  insist(prior && fields.mode==="investigation" && !fields.new_source && !form.milestone,
    "Choose the archived measurement comparison that you repeated",422);
  const contract=await replicationPack();
  insist(form.replication_pack===contract.sha256 && form.replication_own==="yes",
    "Read the current requirements and confirm your own contribution",422);
  const accepted=await first(env,`SELECT c.contribution,c.account FROM contribution_certificates c
    JOIN publications p ON p.id=c.publication AND p.archived=1 WHERE c.record=? AND c.revision=?`,
    original.id,original.revision);
  insist(accepted && accepted.account!==account.id,"A replication requires a different contributor and a previously accepted result",409);
  const data=Object.fromEntries(inputs.map(([key,label,size])=>[key,words(form["replication_"+key],label,size)]));
  data.dataset=external(data.dataset);
  insist(hex(data.data_sha256),"Supply the SHA-256 of the data file that the referees can retrieve",422);
  insist(data.dataset!==prior.dataset || data.version!==prior.version,"The source data release is the same as the original",409);
  const outcome=intervalOutcome(prior.prediction,data.low,data.high);
  const body={...data,original:fields.target,original_contribution:accepted.contribution,original_measurement:prior.sha256,
    prediction:prior.prediction,unit:prior.unit,quantity:prior.quantity,regime:prior.regime,original_outcome:prior.outcome,
    outcome,comparison:outcome===prior.outcome?"same_disposition":"changed_disposition",
    report:fields.source,locator:fields.locator,method:fields.method,pack_sha256:contract.sha256};
  return {...body,sha256:await sha(canonical(body))};
}

export function replicationReview(spec,form){
  insist(form.replication_sha256===spec.sha256,"Check this exact replication",409);
  const observed=words(form.replication_observed_sha256,"data digest you observed",64);
  insist(hex(observed),"Enter the SHA-256 that you calculated",422);
  const independence=form.replication_independence_check;
  insist(["independent","overlap","uncertain"].includes(independence),"Classify independence",422);
  const low=words(form.replication_verified_low,"independently verified lower endpoint",50);
  const high=words(form.replication_verified_high,"independently verified upper endpoint",50);
  intervalOutcome(spec.prediction,low,high);
  const normalized=v=>v.replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"").replace(/^-0$/,"0");
  if(form.verdict==="accept")insist(observed===spec.data_sha256 && independence==="independent" &&
    normalized(low)===normalized(spec.low) && normalized(high)===normalized(spec.high),
    "Acceptance requires matched data, independently verified endpoints and confirmed independence",409);
  return {sha256:spec.sha256,verdict:form.verdict,observed_sha256:observed,low,high,independence,
    provenance:words(form.replication_provenance,"data and team provenance checked",2000),
    recomputation:words(form.replication_recomputation,"independent interval and method check",2000)};
}

export async function acceptReplication(env,spec,round,reports,seals){
  insist(reports.length===seals.length && reports.every(r=>r.replication_test?.sha256===spec.sha256 && r.replication_test.verdict===r.verdict),
    "Every referee must examine this replication",409);
  const positive=reports.filter(r=>r.verdict==="accept");
  insist(positive.length>=2 && positive.every(r=>r.replication_test.observed_sha256===spec.data_sha256 && r.replication_test.independence==="independent"),
    "Two sealed checks of data and independence are required",409);
  round.replication_reviews=reports.map((r,i)=>({commitment:seals[i],...r.replication_test}));
  await sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS independent_replication_data ON revisions(
    json_extract(body,'$.content.replication.original.id'),json_extract(body,'$.content.replication.original.revision'),
    json_extract(body,'$.content.replication.data_sha256')) WHERE kind='investigation' AND json_type(body,'$.content.replication')='object'`).run();
  await sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS independent_replication_release ON revisions(
    json_extract(body,'$.content.replication.original.id'),json_extract(body,'$.content.replication.original.revision'),
    json_extract(body,'$.content.replication.dataset'),json_extract(body,'$.content.replication.version'))
    WHERE kind='investigation' AND json_type(body,'$.content.replication')='object'`).run();
  const repeat=await first(env,`SELECT 1 FROM revisions WHERE kind='investigation' AND json_type(body,'$.content.replication')='object'
    AND json_extract(body,'$.content.replication.original.id')=? AND json_extract(body,'$.content.replication.original.revision')=?
    AND (json_extract(body,'$.content.replication.data_sha256')=? OR (json_extract(body,'$.content.replication.dataset')=?
    AND json_extract(body,'$.content.replication.version')=?))`,spec.original.id,spec.original.revision,spec.data_sha256,spec.dataset,spec.version);
  insist(!repeat,"These observations have already earned a replication award for the original revision",409);
}

export async function replicationForm(record,old,selected){
  const m=record?.content.measurement;
  if(!m)return "";
  return '<details'+(selected?' open':'')+'><summary>Replicate this measurement comparison</summary><label><input type="radio" name="task_type" value="32"'+(selected?' checked':'')+'> Submit an independent replication</label>'+
    hidden("replication_pack",(await replicationPack()).sha256)+'<p>'+esc(m.quantity)+' · '+esc(m.unit)+' · '+esc(m.regime)+'</p>'+
    inputs.map(([k,label,size])=>field("replication_"+k,label,size>300,old?.[k]||"",false)).join("")+
    '<label><input type="checkbox" name="replication_own" value="yes"> I performed the contribution described above and have disclosed any overlap.</label></details>';
}

export function replicationReviewForm(spec){
  return hidden("replication_sha256",spec.sha256)+field("replication_observed_sha256","SHA-256 calculated from the lodged data",false,"",false)+
    '<label>Independence of teams and observations<select name="replication_independence_check"><option value="">Choose</option><option value="independent">Confirmed</option><option value="overlap">Material overlap</option><option value="uncertain">Unresolved</option></select></label>'+
    field("replication_verified_low","Lower endpoint from your check",false,"",false)+field("replication_verified_high","Upper endpoint from your check",false,"",false)+
    field("replication_provenance","Which release and team information did you verify?",true,"",false)+
    field("replication_recomputation","How did you independently check the interval and assumptions?",true,"",false);
}
