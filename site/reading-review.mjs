import {verifiedSource} from "./source-authority.mjs";
import template from "../schemas/reading-review-pack-v1.json" with {type:"json"};
import sources from "../schemas/source-passages.json" with {type:"json"};
import {bytes,canonical,insist,pin,sha} from "./record.mjs";
import {accrueService,prepareServiceCredits,publishServiceCredits,readingStore} from "./review-service-store.mjs";

export async function readingReviewPack(task) {
  insist(task===3 || task===4,"Select reading referee task 3 or 4");
  const body={...template,task_type:task};
  return {body,sha256:await sha(canonical(body))};
}

// The claim or gap fingerprint in the salted assessment binds these public source coordinates.
export function readingReviewed(proposal,assessment) {
  const input=proposal.source_claim || proposal.reading_gap;
  if(!input)return null;
  const check=proposal.source_claim ? assessment.claim_test : assessment.reading_gap_test;
  const attestation=proposal.source_passage?.attestation;
  const source=attestation?.source || sources[input.file_sha256];
  insist(check?.sha256===input.sha256 && source?.paper===input.paper,"The assessment must examine the exact reading",409);
  return {...(attestation?{attestation}:{}),paper:input.paper,file_sha256:input.file_sha256,offset:input.offset,length:bytes(input.quote).length,
    reading:proposal.source_claim?"claim":"gap",reading_sha256:input.sha256,field:proposal.field};
}

export const prepareReadingCredits=env=>prepareServiceCredits(env,readingStore);
export const accrueReadingReview=(env,draft,reviewer,src,seal)=>src ?
  accrueService(env,readingStore,draft,reviewer,src,seal,src.paper.replace(/v[0-9]+$/,""),src.reading_sha256) : [];
export const publishReadingCredits=(env,draft=null)=>publishServiceCredits(env,readingStore,draft,
  (src,assessment)=>insist((assessment.claim_test || assessment.reading_gap_test)?.sha256===src.reading_sha256,"Reading receipt differs from the sealed assessment",503),
  readingService);
async function readingService(row,assessment,src){
  const task=3+row.seat,pack=await readingReviewPack(task);
  const key=await sha(canonical(["atlas.reading-review-scope/1",row.reviewer,row.paper]));
  const service={...src,scope:key,task_type:task,pack_sha256:pack.sha256,assessment:row.commitment,submitted_at:row.granted_at};
  const source=src.attestation ? await verifiedSource(src.attestation,src.file_sha256) : sources[src.file_sha256],contribution=await sha(canonical(["atlas.reading-review/1",row.commitment]));
  const href="https://arxiv.org/abs/"+src.paper;
  const content={title:"Source reading review of arXiv "+src.paper,
    body:"The assigned referee examined the "+(src.reading==="claim"?"source claim":"reported reading gap")+" and checked for earlier work on this paper. The assessment was sealed.",
    authors:[{name:assessment.credit,role:"reading referee"}],contributors:[],created_at:row.granted_at,
    sources:[{url:href,version:src.paper,locator:source.file+" at UTF-8 byte "+src.offset+", length "+src.length,correspondence:"public source of the reviewed passage"}],
    relations:[],artifacts:[],supersedes:[],licensing:"CC-BY-4.0",field:row.field,
    provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed Atlas reading assessment",tool_version:"atlas.reading-review/1",assistance:"Recorded from the assigned referee's sealed assessment."},
    method:"Independently assigned source and prior-work checks.",outcome:"A reading assessment was submitted.",
    limits:"This receipt establishes completion of the assessment. The scientific decision on the original submission is separate.",next_inference:"Consult the scientific decision if the underlying contribution is published.",reading_review:service};
  return {content,contribution};
}

export async function readingServiceManifest(row,record){
  const content=record.content,s=content.reading_review;
  const source=s?.attestation ? await verifiedSource(s.attestation,s.file_sha256) : s && sources[s.file_sha256];
  const citation=source && {url:"https://arxiv.org/abs/"+s.paper,version:s.paper,
    locator:source.file+" at UTF-8 byte "+s.offset+", length "+s.length,correspondence:"public source of the reviewed passage"};
  insist(source && Number.isSafeInteger(s.offset) && s.offset>=0 && Number.isSafeInteger(s.length) && s.length>0 &&
    s.offset+s.length<=source.size && canonical(content.sources)===canonical([citation]) &&
    content.created_at===s.submitted_at && content.provenance.snapshot===s.assessment && content.field===s.field &&
    content.authors.length===1 && content.authors[0].role==="reading referee" &&
    !content.relations.length && !content.artifacts.length && !content.supersedes.length,"Invalid reading review source or attribution",503);
  insist(s && row.draft_revision===s.assessment && s.pack_sha256===(await readingReviewPack(s.task_type)).sha256 &&
    source?.paper===s.paper && await sha(canonical(["atlas.reading-review/1",s.assessment]))===row.contribution,"Invalid reading service receipt",503);
  const manifest={schema:"atlas.reading-review/1",publication:row.publication,contribution:row.contribution,result:pin(record),
    service:s,sources:content.sources,proofs:[],claim_sha256:await sha(content.body)};
  const raw=canonical(manifest);
  return {manifest,bytes:raw,digest:await sha(raw),proofAwardOnHold:false};
}
