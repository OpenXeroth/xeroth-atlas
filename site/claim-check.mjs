import {all,insist,pin} from "./record.mjs";

// The statement comes from published bytes, never from a volunteer's form.
export function statements(r){
  const c=r.content;
  if(c.opportunity?.known_results?.length)return c.opportunity.known_results;
  if(c.source_claim?.statement)return [c.source_claim.statement];
  if(r.kind==="source"){
    const statement=/^statement: (.+)$/m.exec(c.body)?.[1];
    if(statement)return [statement];
  }
  if(r.kind==="investigation" && !c.claim_check && c.body?.length<=8000)return [c.body];
  return [];
}
export const outcomes=["supports","qualifies","contradicts"];
export function checkClaim(r,d){
  const number=Number(d.claim_number),statement=statements(r)[number-1];
  insist(!d.milestone && d.mode!=="correction" && d.target!=="new","Check one public claim as a separate investigation",422);
  insist(Number.isSafeInteger(number) && number>0 && isClaim(statement),"Choose an existing claim on this revision",422);
  insist(outcomes.includes(d.claim_outcome),"Say how the evidence bears on this claim",422);
  return {target:pin(r),number,statement,outcome:d.claim_outcome};
}
export const checkURL=(r,n)=>"/contribute?"+new URLSearchParams({record:r.id,revision:r.revision,task_type:"claim_check",claim_number:n});
export async function checkList(env,r){
  const items=statements(r);
  if(!items.length)return [];
  // Only published checks for this exact revision. A revision to the parent
  // must never silently inherit a check of the old wording.
  const checks=await all(env,`SELECT v.id,v.revision,v.title,
    json_extract(v.body,'$.content.claim_check.number') AS number,
    json_extract(v.body,'$.content.claim_check.outcome') AS outcome
    FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision
    JOIN publications p ON p.seq=v.seq AND p.archived=1
    WHERE e.target=? AND e.consumed=? AND e.type='explores'
    AND json_extract(v.body,'$.content.claim_check.target.id')=?
    AND json_extract(v.body,'$.content.claim_check.target.revision')=? ORDER BY v.seq DESC`,
    r.id,r.revision,r.id,r.revision);
  return items.flatMap((statement,i)=>isClaim(statement) ?
    [{number:i+1,statement,submit_url:checkURL(r,i+1),checks:checks.filter(c=>c.number===i+1)}] : []);
}
export function isClaim(s){
  return typeof s==="string" && s.trim().length>0 && s.length<=8000 && !/^[\w.-]+\.(?:py|lean|m|jl|r|sage) [a-f0-9]{64} /i.test(s);
}
