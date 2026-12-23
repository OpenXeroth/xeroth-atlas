import {reviewSeats} from "./paired-review.mjs";
import {canonical,external,insist,sha,words} from "./record.mjs";
import {esc} from "./views.mjs";

import gapReasons from "../schemas/gap-reasons-v1.json" with {type:"json"};
export {gapReasons};
export const gapScriptIntegrity="sha256-N8uANkD9xOtibJtPm642mt83RAPPS5246wGQVpnGaic=";
export async function gapReturn(d,milestone,fixed){
  if (!d.gap_reason) return null;
  const type=Object.hasOwn(gapReasons,d.gap_reason) ? gapReasons[d.gap_reason] : null;insist(type && milestone,"Choose one listed reason and an existing mission milestone");
  const evidence={};
  for (const [k,label] of Object.entries(type.fields)) evidence[k]=words(d["gap_"+k],label,k==="passage"?1200:3000);
  if (evidence.second_reading) insist(evidence.first_reading.toLowerCase().replace(/\s+/g," ")!==evidence.second_reading.toLowerCase().replace(/\s+/g," "),"State two materially different readings");
  if (evidence.run_url) evidence.run_url=external(evidence.run_url);
  if (evidence.locations){
    const places=[...new Set(evidence.locations.split("\n").map(x=>x.trim()).filter(Boolean).map(external))];
    insist(places.length>0 && places.length<=16,"List one to sixteen public locations");evidence.locations=places;
  }
  const body={protocol:"atlas.milestone-gap/1",reason:d.gap_reason,evidence,
    follow_up:type.follow,review_test:type.test,certificate:fixed || milestone.evidence_kind==="lean_proof"?"none_for_proving":"first_verified_gap"};
  return {...body,sha256:await sha(canonical(body))};
}
export function gapFields(previous){
  const options=Object.entries(gapReasons).map(([k,t])=>'<option value="'+k+'"'+(previous?.reason===k?" selected":"")+'>'+esc(t.label)+'</option>').join("");
  const fields=new Map(Object.values(gapReasons).flatMap(t=>Object.entries(t.fields)));
  const inputs=[...fields].map(([k,label])=>{
    const v=previous?.evidence?.[k]||"";
    return '<label data-gap-field="'+k+'">'+esc(label)+'<textarea name="gap_'+k+'" maxlength="3000">'+esc(Array.isArray(v)?v.join("\n"):v)+'</textarea></label>';
  }).join("");
  return '<details'+(previous?" open":"")+'><summary>Report why the milestone cannot be completed</summary>'+
    '<label>Reason<select id="gap-reason" name="gap_reason"><option value="">Choose a reason</option>'+options+'</select></label>'+
    '<div id="gap-inputs" data-fields="'+esc(JSON.stringify(Object.fromEntries(Object.entries(gapReasons).map(([k,t])=>[k,Object.keys(t.fields)]))))+'">'+inputs+'</div></details><script src="/gap-fields.js" integrity="'+gapScriptIntegrity+'" defer></script>';
}
export async function reviewedGap(env,draft,gap,senior){
  const rows=await env.DB.prepare(`SELECT commitment,json_extract(body,'$.gap_check.digest') AS digest
    FROM ${reviewSeats} WHERE draft=? AND revision=?`).bind(draft.id,draft.nonce).all();
  insist(rows.results.length===2 && rows.results.every(r=>r.commitment && r.digest===gap.sha256) &&
    (!senior || JSON.parse(senior.body).gap_check?.digest===gap.sha256),"Two sealed tests of this exact gap evidence are required",409);
  return {sha256:gap.sha256,reason:gap.reason,certificate:gap.certificate};
}
