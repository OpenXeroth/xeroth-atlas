import {canonical,first,insist,make,pin,sha,sql,words} from "./record.mjs";
import {identityMode,prepareCertificates} from "./contribution-certificates.mjs";
import {linkedGitHub} from "./github-account.mjs";
import {publish} from "./publication.mjs";
import {inspectPullReview} from "./pull-review.mjs";

const schema="atlas.maintainer-review/1";
const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};
const identity=e=>sha(canonical([schema,e.repository_id,e.pull,e.reviewer,e.reviewed_commit]));
async function prepare(env){
  await prepareCertificates(env);
  await env.DB.batch([sql(env,`CREATE TABLE IF NOT EXISTS maintainer_appointments(
    seq INTEGER PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts(id),github_id INTEGER NOT NULL,
    active INTEGER NOT NULL,related TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL)`),
    sql(env,`CREATE TABLE IF NOT EXISTS maintainer_review_awards(
    contribution TEXT PRIMARY KEY REFERENCES contribution_certificates(contribution),review INTEGER NOT NULL UNIQUE,pull INTEGER NOT NULL,
    appointment INTEGER NOT NULL REFERENCES maintainer_appointments(seq))`)]);
}
export async function appointMaintainer(env,data){
  await prepare(env);
  const {linked}=await linkedGitHub(env,{id:data.account});
  insist(linked,"The maintainer must first link their personal GitHub account",409);
  insist(typeof data.active==="boolean" && Array.isArray(data.related_github_ids) &&
    data.related_github_ids.every(n=>Number.isSafeInteger(n)&&n>0),"Supply the appointment state and known linked GitHub IDs");
  const ids=[...new Set(data.related_github_ids)].sort((a,b)=>a-b),reason=words(data.reason,"appointment reason",1000);
  const args=[data.account,linked.github_id,Number(data.active),canonical(ids),reason];
  const previous=await first(env,"SELECT * FROM maintainer_appointments WHERE owner=? ORDER BY seq DESC LIMIT 1",data.account);
  if(previous?.active===args[2] && previous.related===args[3] && previous.reason===reason)return {seq:previous.seq,at:previous.at};
  return first(env,`INSERT INTO maintainer_appointments(owner,github_id,active,related,reason,at)
    VALUES(?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) RETURNING seq,at`,...args);
}
export async function maintainerManifest(row,r){
  const e=r.content.maintainer_review,id=await identity(e);
  insist(e.task_type===38 && e.participants?.includes(e.submitter) && !e.participants.includes(e.reviewer) &&
    await sha(canonical(e.written))===e.written_sha256 && e.written.inline.length===e.inline_comments && await sha(e.written.body)===e.body_sha256 &&
    id===row.contribution && row.draft_revision===await sha(canonical(e)) && r.content.provenance.snapshot===row.draft_revision &&
    Date.parse(e.appointed_at)<=Date.parse(e.submitted_at),"The reviewed commit or maintainer observation differs from the entitlement",503);
  const manifest={schema,publication:row.publication,contribution:id,result:pin(r),service:e,proofs:[],claim_sha256:await sha(r.content.body)};
  const bytes=canonical(manifest);return {manifest,bytes,digest:await sha(bytes)};
}
export async function claimMaintainerReview(env,a,d){
  const {linked}=await linkedGitHub(env,a);insist(linked,"Link your own GitHub account first",403);
  const mode=identityMode(env);insist(mode,"Certificate issuance is closed on this installation",409);
  insist(d.licence==="yes","Confirm public attribution of your submitted review");
  const review=Number(d.review),pull=Number(d.pull);
  await prepare(env);
  const prior=()=>first(env,`SELECT c.contribution,c.record,c.revision FROM contribution_certificates c JOIN maintainer_review_awards m
    ON m.contribution=c.contribution WHERE c.account=? AND m.review=? AND m.pull=?`,a.id,review,pull);
  const before=await prior();if(before)return before;
  const checked=await inspectPullReview(env,pull,review),e=checked.evidence;
  insist(linked.github_id===e.reviewer,"This review belongs to a different GitHub account",403);
  insist(checked.status==="attributed",checked.status==="self_review"?"A maintainer cannot earn credit for reviewing their own work":"The reviewed commit and all its contributors must be independently identifiable",409);
  const at=new Date(e.submitted_at).toISOString();
  const appointment=await first(env,"SELECT * FROM maintainer_appointments WHERE owner=? AND at<=? ORDER BY seq DESC LIMIT 1",a.id,at);
  const current=await first(env,"SELECT * FROM maintainer_appointments WHERE owner=? ORDER BY seq DESC LIMIT 1",a.id);
  insist(appointment?.active && current && appointment.github_id===e.reviewer,"No maintainer appointment covered the submission time",403);
  const conflicts=new Set([...JSON.parse(appointment.related),...JSON.parse(current.related)]);
  insist(!e.participants.some(n=>conflicts.has(n)),"The pull request includes a linked account's work",409);
  e.task_type=38;e.appointed_at=appointment.at;e.written=checked.written;
  insist(new TextEncoder().encode(canonical(e.written)).length<=2*1024*1024,"The written review exceeds the Atlas receipt size limit",422);
  const digest=await sha(canonical(e)),id=await identity(e);
  insist(!await first(env,"SELECT 1 FROM maintainer_review_awards WHERE contribution=?",id),"This reviewer's work on that commit was already credited",409);
  const source="https://github.com/"+e.repository+"/pull/"+pull+"#pullrequestreview-"+review;
  const body="GitHub recorded a "+e.state.toLowerCase().replaceAll("_"," ")+" review of commit "+e.reviewed_commit+" on pull request #"+pull+".";
  const content={title:"Maintainer review of Atlas pull request #"+pull,body,authors:[{name:a.credit,role:"maintainer reviewer"}],contributors:[],created_at:e.submitted_at,
    artifacts:[],sources:[],relations:[],supersedes:[],field:"Atlas software",method:"Verified the submitted review, reviewed commit, contributors and dated appointment.",
    outcome:"submitted",limits:"The entitlement covers this maintainer's submitted review.",next_inference:"Read the original review and inspect the reviewed commit.",licensing:"CC-BY-4.0",
    provenance:{origin:"native_atlas",snapshot:digest,locator:source,tool_version:schema,assistance:"Attributed using the linked GitHub account and the original review."},maintainer_review:e};
  const draft=crypto.randomUUID(),r=await make("investigation","urn:xeroth-atlas:investigation:"+draft,content);
  const proposal={mode:"investigation",target:pin(r),title:content.title,body,method:content.method,limits:content.limits,next_inference:content.next_inference,source,locator:e.reviewed_commit,credit:a.credit,field:content.field,artifacts:[],maintainer_review:e};
  try{
    await publish(env,[{r,base:null,status}],[],id,p=>[
      sql(env,"INSERT INTO drafts(id,owner,contact,nonce,proposal,status,publication) VALUES(?,?,'',?,?,'accepted',?)",draft,a.id,digest,canonical(proposal),p),
      sql(env,"INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)",id,a.id,draft,digest,r.id,r.revision,p,content.field,mode),
      sql(env,`INSERT INTO maintainer_review_awards VALUES(?,?,?,(SELECT ? WHERE
        (SELECT max(seq) FROM maintainer_appointments WHERE owner=?)=?))`,id,review,pull,appointment.seq,a.id,current.seq)
    ],id);
  }catch(error){const found=await prior();if(found)return found;throw error;}
  return prior();
}
