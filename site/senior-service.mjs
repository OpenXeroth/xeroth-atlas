import {reviewSeats} from "./paired-review.mjs";
import pack from "../schemas/senior-review-pack-v1.json" with {type:"json"};
import {all,canonical,first,hex,insist,sha} from "./record.mjs";
import {accrueService,prepareServiceCredits,publishServiceCredits,sealedServiceManifest,seniorStore} from "./review-service-store.mjs";
export const seniorReviewPack=async()=>({body:pack,sha256:await sha(canonical(pack))});
export async function seniorCreditStatements(env,draft,reviewer,seal){
  const seat=await first(env,"SELECT field FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=?",draft.id,draft.nonce,reviewer);
  insist(seat,"You do not hold the senior assignment for this revision",409);
  const peers=await all(env,`SELECT reviewer,commitment,json_extract(body,'$.assistant_review.assistant') assistant,json_extract(body,'$.verdict') verdict
    FROM ${reviewSeats} WHERE draft=? AND revision=? ORDER BY seat`,draft.id,draft.nonce);
  insist(peers.length===2 && (new Set(peers.map(p=>p.reviewer)).size===2 || (peers[0].assistant==="Claude" && peers[1].assistant==="Codex")) && peers.every(p=>hex(p.commitment) && p.reviewer!==reviewer) &&
    peers.some(p=>p.verdict==="accept") && peers.some(p=>p.verdict==="reject"),"The two initial seats must seal opposite verdicts before adjudication",409);
  const key=await sha(canonical(["atlas.senior-split/1",draft.id,draft.nonce]));
  const source={field:seat.field,scope:key,ordinary_assessments:peers.map(p=>p.commitment)};
  await prepareServiceCredits(env,seniorStore);
  return accrueService(env,seniorStore,draft,reviewer,source,seal,key,draft.nonce);
}
const check=(src,body)=>insist(src.ordinary_assessments.length===2 && new Set(src.ordinary_assessments).size===2 &&
  src.ordinary_assessments.every(hex) && ["accept","reject"].includes(body.verdict) && body.reason?.trim(),
  "The senior receipt requires two prior seals and a reasoned independent decision",503);
export const publishSeniorCredits=(env,draft=null)=>publishServiceCredits(env,seniorStore,draft,check,async(row,assessment,src)=>{
  const service={...src,assessment:row.commitment,task_type:27,submitted_at:row.granted_at,pack_sha256:(await seniorReviewPack()).sha256};
  const contribution=await sha(canonical([pack.version,row.commitment]));
  const content={field:row.field,title:"Senior adjudication of a split scientific review",
    body:"Two sealed reviews reached different verdicts. The appointed senior referee examined both opinions and submitted a decision.",
    authors:[{name:assessment.credit,role:"senior referee"}],contributors:[],created_at:row.granted_at,sources:[],relations:[],artifacts:[],supersedes:[],licensing:"CC-BY-4.0",
    provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed senior adjudication",tool_version:pack.version,assistance:"Recorded from the assigned senior referee's sealed decision."},
    method:"Independent adjudication of two differing sealed opinions on one revision.",outcome:"The disagreement received a senior decision.",
    limits:"The scientific outcome and the private reasons belong to the underlying review.",next_inference:"Consult the scientific decision if the result is published.",senior_review:service};
  return {content,contribution};
});
export async function seniorServiceManifest(row,record){
  const s=record.content.senior_review;
  insist(s?.ordinary_assessments.length===2 && new Set([s.assessment,...s.ordinary_assessments]).size===3 &&
    s.ordinary_assessments.every(hex),"Senior adjudication needs three distinct sealed opinions",503);
  return sealedServiceManifest(row,record,pack,s,"senior referee",[]);
}
