import pack from "../schemas/error-review-pack-v1.json" with {type:"json"};
import {canonical,insist,pin,sha} from "./record.mjs";
import {accrueService,errorStore,prepareServiceCredits,publishServiceCredits} from "./review-service-store.mjs";
export const errorReviewPack=async()=>({body:pack,sha256:await sha(canonical(pack))});
export const prepareErrorReviewCredits=env=>prepareServiceCredits(env,errorStore);
export const accrueErrorReview=(env,draft,reviewer,report,field,seal)=>accrueService(env,errorStore,draft,reviewer,
  {target:report.target,report_sha256:report.sha256,issue:report.identity,field},seal,report.identity,report.sha256);
const reference=target=>({...target,type:"cites",role:"scientific revision examined by the error referee"});
const check=(src,assessment)=>insist(assessment.error_test?.sha256===src.report_sha256 &&
  ["confirmed","refuted","unresolved","duplicate"].includes(assessment.error_test.outcome) &&
  ["check","alternative","prior"].every(k=>typeof assessment.error_test[k]==="string" && assessment.error_test[k].trim().length>0),
  "The signed opinion must independently test this scientific error report",503);
export const publishErrorReviewCredits=(env,draft=null)=>publishServiceCredits(env,errorStore,draft,check,async(row,assessment,src)=>{
  const scope=await sha(canonical(["atlas.error-review-scope/1",row.reviewer,src.issue]));
  const service={task_type:19,target:src.target,report_sha256:src.report_sha256,scope,field:row.field,
    assessment:row.commitment,submitted_at:row.granted_at,pack_sha256:(await errorReviewPack()).sha256};
  const contribution=await sha(canonical([pack.version,row.commitment]));
  const content={title:"Independent assessment of a scientific error report",
    body:"The assigned referee examined the reported issue against the cited scientific revision and sealed an assessment.",
    authors:[{name:assessment.credit,role:"error referee"}],contributors:[],created_at:row.granted_at,
    sources:[],relations:[reference(src.target)],artifacts:[],supersedes:[],licensing:"CC-BY-4.0",field:row.field,
    provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed error assessment",tool_version:pack.version,assistance:"Recorded from the assigned referee's sealed assessment."},
    method:"Independent check of the disputed passage, competing explanation and earlier reports.",
    outcome:"A scientific error assessment was submitted.",limits:"A service receipt establishes that the assessment was submitted. The report has its own decision.",
    next_inference:"Consult the scientific revision and any published error decision.",error_review:service};
  return {content,contribution};
});
export async function errorServiceManifest(row,record){
  const c=record.content,s=c.error_review;
  insist(s?.task_type===19 && s.pack_sha256===(await errorReviewPack()).sha256 && s.assessment===row.draft_revision &&
    c.field===s.field && c.created_at===s.submitted_at && c.provenance.snapshot===s.assessment &&
    c.authors.length===1 && c.authors[0].role==="error referee" && !c.sources.length && !c.artifacts.length && !c.supersedes.length &&
    canonical(c.relations)===canonical([reference(s.target)]) && await sha(canonical([pack.version,s.assessment]))===row.contribution,
    "Error referee receipt differs from the sealed scientific service",503);
  const manifest={schema:pack.version,publication:row.publication,contribution:row.contribution,result:pin(record),service:s,proofs:[],claim_sha256:await sha(c.body)};
  const bytes=canonical(manifest);return {manifest,bytes,digest:await sha(bytes),proofAwardOnHold:false};
}
