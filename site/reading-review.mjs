import template from "../schemas/reading-review-pack-v1.json" with {type:"json"};
import sources from "../schemas/source-passages.json" with {type:"json"};
import {all,bytes,canonical,first,insist,make,pin,sha,sql} from "./record.mjs";
import {identityMode} from "./contribution-certificates.mjs";
import {publish} from "./publication.mjs";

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
  insist(check?.sha256===input.sha256 && sources[input.file_sha256]?.paper===input.paper,"The assessment must examine the exact reading",409);
  return {paper:input.paper,file_sha256:input.file_sha256,offset:input.offset,length:bytes(input.quote).length,
    reading:proposal.source_claim?"claim":"gap",reading_sha256:input.sha256,field:proposal.field};
}

const queue=`CREATE TABLE IF NOT EXISTS reading_review_credits(
  commitment TEXT PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  reviewer TEXT NOT NULL REFERENCES desk_accounts(id), field TEXT NOT NULL, mode TEXT NOT NULL,
  paper TEXT NOT NULL, source TEXT NOT NULL, granted_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'sealed',
  publication TEXT REFERENCES publications(id))`;
const uniqueAward="CREATE UNIQUE INDEX IF NOT EXISTS reading_review_per_paper ON reading_review_credits(reviewer,paper) WHERE state='published'";
export async function prepareReadingCredits(env){
  await env.DB.batch([sql(env,queue),sql(env,uniqueAward),sql(env,"CREATE INDEX IF NOT EXISTS pending_reading_reviews ON reading_review_credits(state,granted_at)")]);
}

export function accrueReadingReview(env,draft,reviewer,source,commitment) {
  if(!source)return [];
  const mode=identityMode(env);
  if(!mode)return [];
  return [sql(env,`INSERT OR IGNORE INTO reading_review_credits(commitment,draft,revision,reviewer,field,mode,paper,source,granted_at)
    SELECT r.commitment,r.draft,r.revision,r.reviewer,f.field,f.mode,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    FROM referee_assignments r JOIN drafts d ON d.id=r.draft AND d.owner<>r.reviewer
    JOIN desk_accounts a ON a.id=r.reviewer AND a.role='reviewer' AND a.disabled=0
    JOIN referee_identity i ON i.account=r.reviewer AND i.mode=? AND i.verified_at<=r.assigned_at
    JOIN reviewer_fields f ON f.reviewer=r.reviewer AND f.mode=i.mode AND f.field=? AND f.appointed_at<=r.assigned_at
    WHERE r.draft=? AND r.revision=? AND r.reviewer=? AND r.commitment=?
    AND COALESCE(json_extract(r.body,'$.claim_test.sha256'),json_extract(r.body,'$.reading_gap_test.sha256'))=?
    AND json_extract(r.body,'$.basis') IN ('independent_person','second_model')`,
    source.paper.replace(/v[0-9]+$/,""),canonical(source),mode,source.field,draft.id,draft.nonce,reviewer,commitment,source.reading_sha256)];
}

const eligible=`FROM reading_review_credits c JOIN referee_assignments r ON r.commitment=c.commitment
  JOIN drafts d ON d.id=c.draft
  LEFT JOIN review_controls plant ON plant.owner=d.owner AND plant.revision=c.revision
  WHERE c.state='sealed' AND (d.nonce<>c.revision OR d.status IN ('accepted','closed','withdrawn','revision requested')
    OR (SELECT COUNT(commitment) FROM referee_assignments peers WHERE peers.draft=c.draft AND peers.revision=c.revision)=2)`;
const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};

export async function publishReadingCredits(env,draft=null){
  if(!identityMode(env) || !await first(env,"SELECT 1 FROM sqlite_master WHERE name='reading_review_credits'"))return;
  const rows=await all(env,`SELECT c.*,r.seat,r.body,r.salt,plant.expected `+eligible+(draft?" AND c.draft=?":"")+" ORDER BY c.granted_at,c.commitment LIMIT 16",...(draft?[draft]:[]));
  for(const row of rows){
    const assessment=JSON.parse(row.body), src=JSON.parse(row.source);
    insist((assessment.claim_test || assessment.reading_gap_test)?.sha256===src.reading_sha256,"Reading receipt differs from the sealed assessment",503);
    insist(await sha(canonical([row.draft,row.revision,row.salt,assessment]))===row.commitment,"Private reading seal differs",503);
    const prior=await first(env,"SELECT 1 FROM reading_review_credits WHERE reviewer=? AND paper=? AND state='published'",row.reviewer,row.paper);
    const blocked=row.expected && row.expected!==assessment.verdict ? "missed_control" : prior ? "paper_already_credited" : null;
    if(blocked){
      await sql(env,"UPDATE reading_review_credits SET state=? WHERE commitment=? AND state='sealed'",blocked,row.commitment).run();
      continue;
    }
    const task=3+row.seat,pack=await readingReviewPack(task);
    const key=await sha(canonical(["atlas.reading-review-scope/1",row.reviewer,row.paper]));
    const service={...src,scope:key,task_type:task,pack_sha256:pack.sha256,assessment:row.commitment,submitted_at:row.granted_at};
    const source=sources[src.file_sha256],contribution=await sha(canonical(["atlas.reading-review/1",row.commitment]));
    const href="https://arxiv.org/abs/"+src.paper;
    const content={title:"Source reading review of arXiv "+src.paper,
      body:"The assigned referee examined the "+(src.reading==="claim"?"source claim":"reported reading gap")+" and checked for earlier work on this paper. The assessment was sealed.",
      authors:[{name:assessment.credit,role:"reading referee"}],contributors:[],created_at:row.granted_at,
      sources:[{url:href,version:src.paper,locator:source.file+" at UTF-8 byte "+src.offset+", length "+src.length,correspondence:"public source of the reviewed passage"}],
      relations:[],artifacts:[],supersedes:[],licensing:"CC-BY-4.0",field:row.field,
      provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed Atlas reading assessment",tool_version:"atlas.reading-review/1",assistance:"Recorded from the assigned referee's sealed assessment."},
      method:"Independently assigned source and prior-work checks.",outcome:"A reading assessment was submitted.",
      limits:"This receipt establishes completion of the assessment. The scientific decision on the original submission is separate.",next_inference:"Consult the scientific decision if the underlying contribution is published.",reading_review:service};
    const record=await make("investigation","urn:xeroth-atlas:investigation:"+crypto.randomUUID(),content);
    await publish(env,[{r:record,base:null,status}],[],contribution,p=>[
      sql(env,"UPDATE reading_review_credits SET state='published',publication=? WHERE commitment=? AND state='sealed'",p,row.commitment),
      sql(env,`INSERT INTO contribution_certificates(contribution,account,draft,draft_revision,record,revision,publication,field,mode)
        VALUES(?,(SELECT reviewer FROM reading_review_credits WHERE commitment=? AND publication=?),?,?,?,?,?,?,?)`,
        contribution,row.commitment,p,row.draft,row.commitment,record.id,record.revision,p,row.field,row.mode)
    ],contribution);
  }
}

export async function readingServiceManifest(row,record){
  const content=record.content,s=content.reading_review;
  const source=s && sources[s.file_sha256];
  const citation=source && {url:"https://arxiv.org/abs/"+s.paper,version:s.paper,
    locator:source.file+" at UTF-8 byte "+s.offset+", length "+s.length,correspondence:"public source of the reviewed passage"};
  insist(source && Number.isSafeInteger(s.offset) && s.offset>=0 && Number.isSafeInteger(s.length) && s.length>0 &&
    s.offset+s.length<=source.size && canonical(content.sources)===canonical([citation]) &&
    content.created_at===s.submitted_at && content.provenance.snapshot===s.assessment && content.field===s.field &&
    content.authors.length===1 && content.authors[0].role==="reading referee" &&
    !content.relations.length && !content.artifacts.length && !content.supersedes.length,"Invalid reading review source or attribution",503);
  insist(s && row.draft_revision===s.assessment && s.pack_sha256===(await readingReviewPack(s.task_type)).sha256 &&
    sources[s.file_sha256]?.paper===s.paper && await sha(canonical(["atlas.reading-review/1",s.assessment]))===row.contribution,"Invalid reading service receipt",503);
  const manifest={schema:"atlas.reading-review/1",publication:row.publication,contribution:row.contribution,result:pin(record),
    service:s,sources:content.sources,proofs:[],claim_sha256:await sha(content.body)};
  const raw=canonical(manifest);
  return {manifest,bytes:raw,digest:await sha(raw),proofAwardOnHold:false};
}
