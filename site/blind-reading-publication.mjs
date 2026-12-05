import {all,canonical,first,insist,make,pin,sha,sql} from "./record.mjs";
import {publish} from "./publication.mjs";
import {blindContributorPack} from "./blind-contributor.mjs";

const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};
const relation=review=>({...review,type:"cites",role:"fidelity assessment that used the independent translation"});
export async function publishBlindReadings(env){
 if((await first(env,"SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('blind_contributor_readings','mission_review_credits')")).n!==2)return;
 const pack=await blindContributorPack();
 const rows=await all(env,`SELECT b.*,a.credit,c.field,c.mode,r.id AS review_id,r.revision AS review_revision,r.body AS review_record
  FROM blind_contributor_readings b JOIN desk_accounts a ON a.id=b.reader
  JOIN mission_review_credits c ON c.draft=b.draft AND c.revision=b.revision AND c.state='published'
  JOIN publications p ON p.id=c.publication JOIN revisions r ON r.seq=p.seq
  WHERE b.publication IS NULL AND b.digest=json_extract(r.body,'$.content.mission_review.reference.contributor_reading_sha256')
  AND b.reader<>c.reviewer ORDER BY p.seq LIMIT 32`);
 for(const row of rows){
  const review={id:row.review_id,revision:row.review_revision},r=JSON.parse(row.review_record).content.mission_review;
  insist(r.task_type===7 && r.reference.declaration_sha256===row.declaration_sha && row.declaration_sha===await sha(row.declaration) &&
    row.digest===await sha(row.report),"The sealed referee record differs from the submitted blind reading",503);
  const claim=await sha(canonical([pack.body.version,row.digest]));
  const service={task_type:6,pack_sha256:pack.sha256,declaration:row.declaration,report:JSON.parse(row.report),report_sha256:row.digest,review,submitted_at:row.submitted};
  const content={title:"Independent reading of a Lean declaration",body:service.report.reading,authors:[{name:row.credit,role:"blind reader"}],contributors:[],
   created_at:row.submitted,sources:[],relations:[relation(review)],artifacts:[],supersedes:[],licensing:"CC-BY-4.0",field:row.field,
   provenance:{origin:"native_atlas",snapshot:row.digest,locator:"Anonymous declaration assigned by Atlas",tool_version:pack.body.version,assistance:service.report.disclosure},
   method:"The contributor received the anonymous declaration and disclosed any assistance.",outcome:service.report.conclusion,
   limits:service.report.limits,next_inference:"Follow the fidelity assessment to see how the translation was used.",blind_contributor_reading:service};
  const record=await make("investigation","urn:xeroth-atlas:investigation:"+crypto.randomUUID(),content);
  await publish(env,[{r:record,base:null,status}],[],claim,p=>[
    sql(env,"UPDATE blind_contributor_readings SET publication=? WHERE token=? AND publication IS NULL",p,row.token),
    sql(env,`INSERT INTO contribution_certificates(contribution,account,draft,draft_revision,record,revision,publication,field,mode)
      SELECT ?,reader,draft,digest,?,?,?,?,? FROM blind_contributor_readings WHERE token=? AND publication=?`,
      claim,record.id,record.revision,p,row.field,row.mode,row.token,p)
  ],claim);
 }
}
export async function blindReadingManifest(row,record){
 const c=record.content,s=c.blind_contributor_reading,pack=await blindContributorPack();
 insist(s.task_type===6 && s.pack_sha256===pack.sha256 && s.report_sha256===row.draft_revision &&
  s.report_sha256===await sha(canonical(s.report)) && s.report.declaration_sha256===await sha(s.declaration) &&
  row.contribution===await sha(canonical([pack.body.version,s.report_sha256])) && c.authors.length===1 && c.authors[0].role==="blind reader" &&
  canonical(c.relations)===canonical([relation(s.review)]) && c.created_at===s.submitted_at && c.provenance.snapshot===s.report_sha256 &&
  c.body===s.report.reading && c.outcome===s.report.conclusion,"The contribution differs from the blind reading used in review",503);
 const manifest={schema:pack.body.version,publication:row.publication,contribution:row.contribution,result:pin(record),service:s,proofs:[],claim_sha256:await sha(c.body)};
 const bytes=canonical(manifest);return {manifest,bytes,digest:await sha(bytes),proofAwardOnHold:false};
}
