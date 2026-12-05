import pack from "../schemas/merged-document-pack-v1.json" with {type:"json"};
import {canonical,first,insist,make,pin,sha,sql} from "./record.mjs";
import {identityMode,prepareCertificates} from "./contribution-certificates.mjs";
import {linkedGitHub} from "./github-account.mjs";
import {mergedDocument} from "./merged-document.mjs";
import {publish} from "./publication.mjs";

const schema=pack.version;
export async function documentPack(){return {body:pack,sha256:await sha(canonical(pack))};}
const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};
export async function documentManifest(row,r){
  const c=r.content,e=c.merged_document;
  const digest=await sha(canonical(e)),id=await sha(canonical([schema,e.repository_id,e.github_id,e.path,e.blob]));
  insist(id===row.contribution && digest===row.draft_revision && c.provenance.snapshot===digest && e.task_type===41 &&
    e.changes.length>0 && c.created_at===e.merged_at,"The merged work differs from its entitlement",503);
  const manifest={schema,publication:row.publication,contribution:id,result:pin(r),service:e,proofs:[],claim_sha256:await sha(c.body)};
  const bytes=canonical(manifest);return {manifest,bytes,digest:await sha(bytes)};
}
async function prepare(env){
  await prepareCertificates(env);
  await env.DB.batch([sql(env,`CREATE TABLE IF NOT EXISTS merged_document_awards(
    contribution TEXT PRIMARY KEY REFERENCES contribution_certificates(contribution),github_id INTEGER NOT NULL,
    pull INTEGER NOT NULL,path TEXT NOT NULL,blob TEXT NOT NULL,month TEXT NOT NULL,UNIQUE(github_id,pull,path),UNIQUE(github_id,path,blob))`),
    sql(env,`CREATE TRIGGER IF NOT EXISTS merged_document_limit BEFORE INSERT ON merged_document_awards WHEN
      (SELECT count(*) FROM merged_document_awards WHERE github_id=NEW.github_id AND month=NEW.month)>=4
      BEGIN SELECT RAISE(ABORT,'Four merged documents already credited for this month'); END`)]);
}
export async function claimDocument(env,a,d){
  const {linked}=await linkedGitHub(env,a);
  insist(linked,"Link your own GitHub account first",403);
  const mode=identityMode(env);insist(mode,"Certificate issuance is closed on this installation",409);
  insist(d.licence==="yes","Confirm public attribution of the merged work");
  await prepare(env);
  const number=Number(d.pull),path=d.path;
  const lookup=()=>first(env,`SELECT c.contribution,c.record,c.revision FROM contribution_certificates c JOIN merged_document_awards doc
    ON doc.contribution=c.contribution WHERE c.account=? AND doc.github_id=? AND doc.pull=? AND doc.path=?`,a.id,linked.github_id,number,path);
  const prior=await lookup();if(prior)return prior;
  const {evidence:e,digest,bytes}=await mergedDocument(env,number,path,linked.github_id);
  const month=e.merged_at.slice(0,7),usage=await first(env,"SELECT count(*) AS n FROM merged_document_awards WHERE github_id=? AND month=?",e.github_id,month);
  insist(usage.n<4,"Four documents merged in this calendar month have already earned credit",409);
  const id=await sha(canonical([schema,e.repository_id,e.github_id,e.path,e.blob]));
  insist(!await first(env,"SELECT 1 FROM merged_document_awards WHERE contribution=?",id),"These same merged document bytes were already credited",409);
  const source="https://github.com/"+e.repository+"/blob/"+e.merge+"/"+e.path;
  const object="objects/sha256/"+e.sha256.slice(0,2)+"/"+e.sha256;
  await env.STAGING.put(object,bytes);
  const artifact={purpose:"explanation",media_type:"text/markdown",bytes:e.bytes,sha256:e.sha256,license:"CC-BY-4.0",url:env.NATIVE_ORIGIN+"/"+object};
  const content={title:"Merged Atlas documentation: "+e.path,body:"Pull request #"+e.pull+" merged the documented change to "+e.path+".",
    authors:[{name:a.credit,role:"document contributor"}],contributors:[],created_at:e.merged_at,artifacts:[artifact],sources:[],relations:[],supersedes:[],field:"Atlas software",
    method:"Atlas checked the merged Git blob and the contributor’s commits affecting the document.",outcome:"merged",
    limits:"This records a merged documentation contribution. Scientific claims in the document require their own evidence.",
    next_inference:"Inspect the merged document and its attributed changes.",licensing:"CC-BY-4.0",
    provenance:{origin:"native_atlas",snapshot:digest,locator:source,tool_version:schema,assistance:"Attributed from the merged repository history and linked GitHub account."},merged_document:e};
  const draft=crypto.randomUUID(),r=await make("investigation","urn:xeroth-atlas:investigation:"+draft,content);
  const proposal={mode:"investigation",target:pin(r),title:content.title,body:content.body,method:content.method,limits:content.limits,
    next_inference:content.next_inference,source,locator:e.path,credit:a.credit,field:content.field,artifacts:[],merged_document:e};
  try{
    await publish(env,[{r,base:null,status}],[],id,p=>[
      sql(env,"INSERT INTO drafts(id,owner,contact,nonce,proposal,status,publication) VALUES(?,?,'',?,?,'accepted',?)",draft,a.id,digest,canonical(proposal),p),
      sql(env,"INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)",id,a.id,draft,digest,r.id,r.revision,p,content.field,mode),
      sql(env,"INSERT INTO merged_document_awards VALUES(?,?,?,?,?,?)",id,e.github_id,number,path,e.blob,month)
    ],id);
  }catch(error){
    const committed=await lookup();if(committed)return committed;
    if(String(error).includes("Four merged documents"))insist(false,"Four documents merged in this calendar month have already earned credit",409);
    throw error;
  }
  return lookup();
}
