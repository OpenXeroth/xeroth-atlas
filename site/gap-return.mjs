import {canonical,external,insist,sha,words} from "./record.mjs";
import {esc} from "./views.mjs";

export const gapReasons={
  ambiguous_source:{label:"The passage permits two different statements",fields:{passage:"Exact passage",first_reading:"First reading",second_reading:"Second reading"},test:"Show that both readings fit the quoted passage and give different statements.",follow:"Request clarification of the passage"},
  missing_premise:{label:"A step, definition or condition is missing",fields:{passage:"Exact passage",missing:"Missing step, definition or condition",searches:"Locations searched in the paper and its cited sources"},test:"Inspect the paper and cited sources for the stated missing item.",follow:"Locate the missing premise or obtain clarification"},
  missing_library:{label:"A Lean definition or lemma is missing",fields:{statement:"Required Lean statement",lean_query:"Lean library search to rerun",atlas_query:"Atlas search to rerun"},test:"Rerun both library searches and test whether an existing definition or result suffices.",follow:"Supply the missing Lean definition or lemma"},
  missing_material:{label:"Required code or data is unavailable",fields:{missing:"Required code or data",locations:"Public locations searched, one URL per line",observations:"What was present or missing at each location"},test:"Check the named release locations and whether available files suffice for the task.",follow:"Locate and verify the required code or data"},
  resource_limit:{label:"The run reached a stated task limit",fields:{limit:"Published limit and its location",log:"Run log excerpt showing the limit reached",run_url:"Versioned run or log URL"},test:"Compare the retained run log with the limit stated by the task.",follow:"Reproduce the resource limit or supply a method within it"},
};
export async function gapReturn(d,milestone,fixed){
  if (!d.gap_reason) return null;
  const type=gapReasons[d.gap_reason];insist(type && milestone,"Choose one listed reason and an existing mission milestone");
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
    '<div id="gap-inputs" data-fields="'+esc(JSON.stringify(Object.fromEntries(Object.entries(gapReasons).map(([k,t])=>[k,Object.keys(t.fields)]))))+'">'+inputs+'</div></details><script src="/gap-fields.js" defer></script>';
}
export async function reviewedGap(env,draft,gap,senior){
  const rows=await env.DB.prepare(`SELECT commitment,json_extract(body,'$.gap_check.digest') AS digest
    FROM referee_assignments WHERE draft=? AND revision=?`).bind(draft.id,draft.nonce).all();
  insist(rows.results.length===2 && rows.results.every(r=>r.commitment && r.digest===gap.sha256) &&
    (!senior || JSON.parse(senior.body).gap_check?.digest===gap.sha256),"Two sealed tests of this exact gap evidence are required",409);
  return {sha256:gap.sha256,reason:gap.reason,certificate:gap.certificate};
}
