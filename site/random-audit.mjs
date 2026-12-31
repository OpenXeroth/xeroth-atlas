import {mayAudit,auditPermission} from "./paired-review.mjs";
import {phaseField,founder} from "./founding-review.mjs";
import pack from "../schemas/random-audit-pack-v1.json" with {type:"json"};
import {demand,all,canonical,first,hex,insist,make,now,pin,sha,sql,words} from "./record.mjs";
import {publicAcceptance} from "./acceptance-manifest.mjs";
import {publish} from "./publication.mjs";
import archivePack from "../schemas/random-audit-pack-v2.json" with {type:"json"};
import {reviewEligibility} from "./referee-eligibility.mjs";
import {reviewMode,identityMode,prepareCertificates} from "./contribution-certificates.mjs";
import {prepareRounds} from "./referee-round.mjs";
import {noPairHold} from "./referee-draws.mjs";
import {broadSQL,isReferee} from "./referee-fields.mjs";

export const auditPack=async env=>{
  const body=env && reviewMode(env)==="human" ? archivePack : pack;
  return {body,sha256:await sha(canonical(body))};
};
const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};
const relation=target=>({...target,type:"cites",role:"randomly selected accepted contribution"});
async function prepare(env){
  await prepareCertificates(env);
  await sql(env,`CREATE TABLE IF NOT EXISTS random_audits(
    id TEXT PRIMARY KEY,auditor TEXT NOT NULL REFERENCES desk_accounts(id),subject TEXT NOT NULL REFERENCES contribution_certificates(contribution),
    checkpoint INTEGER NOT NULL,pool TEXT NOT NULL,eligible INTEGER NOT NULL,position INTEGER NOT NULL,opened TEXT NOT NULL,
    retired TEXT,report TEXT,digest TEXT UNIQUE,submitted TEXT,publication TEXT UNIQUE REFERENCES publications(id),UNIQUE(auditor,subject))`).run();
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE name='one_current_random_audit'")){
    const columns=await all(env,"PRAGMA table_info(random_audits)");
    const updates=[];
    if(!columns.some(c=>c.name==="retired"))updates.push(sql(env,"ALTER TABLE random_audits ADD COLUMN retired TEXT"));
    updates.push(sql(env,"CREATE UNIQUE INDEX IF NOT EXISTS one_current_random_audit ON random_audits(auditor) WHERE submitted IS NULL AND retired IS NULL"),
      sql(env,"DROP INDEX IF EXISTS one_open_random_audit"));
    try{await env.DB.batch(updates);}catch(error){
      if(!await first(env,"SELECT 1 FROM sqlite_master WHERE name='one_current_random_audit'"))throw error;
    }
  }
}
function reviewer(a){insist(isReferee(a) && !a.agentTarget,"Sign in as a qualified field referee",403);}
const subject=`SELECT b.id,b.subject,b.checkpoint,b.pool,b.eligible,b.position,b.opened,b.report,b.digest,b.submitted,b.publication,
  c.draft,c.field,c.mode,c.record,c.revision,a.credit FROM random_audits b
  JOIN contribution_certificates c ON c.contribution=b.subject JOIN desk_accounts a ON a.id=b.auditor`;
async function auditOpinions(env,row){
  // Follow only the immutable chain of this assignment when the selected item is itself an audit.
  const base=await first(env,`WITH RECURSIVE lineage(subject) AS (
    SELECT ? UNION SELECT json_extract(v.body,'$.content.random_audit.subject')
    FROM lineage l JOIN contribution_certificates c ON c.contribution=l.subject
    JOIN revisions v ON v.id=c.record AND v.revision=c.revision WHERE json_type(v.body,'$.content.random_audit.subject')='text'
  ) SELECT c.draft,c.draft_revision FROM lineage l JOIN contribution_certificates c ON c.contribution=l.subject
    JOIN revisions v ON v.id=c.record AND v.revision=c.revision WHERE json_type(v.body,'$.content.random_audit') IS NULL LIMIT 1`,row.subject);
  if(!base)return [];
  const data=await all(env,`SELECT draft,revision,salt,body,commitment FROM referee_assignments WHERE draft=? AND commitment IS NOT NULL AND (revision=? OR commitment=?)
    UNION ALL SELECT draft,revision,salt,body,commitment FROM senior_reviews WHERE draft=? AND commitment IS NOT NULL AND (revision=? OR commitment=?)`,
    base.draft,base.draft_revision,base.draft_revision,base.draft,base.draft_revision,base.draft_revision);
  const opinions=[];
  for(const item of data){
    const r=JSON.parse(item.body);
    insist(await sha(canonical([item.draft,item.revision,item.salt,r]))===item.commitment,"The saved assessment differs from the sealed commitment",503);
    const opinion={commitment:item.commitment,verdict:r.verdict,reason:r.reason,inspected:r.inspected};
    if(r.error_test)opinion.error_test={outcome:r.error_test.outcome,check:r.error_test.check,alternative:r.error_test.alternative,prior:r.error_test.prior};
    opinions.push(opinion);
  }
  return opinions.sort((a,b)=>a.commitment.localeCompare(b.commitment));
}
// Referee certificates identify an opinion by its commitment, while result certificates identify a draft revision.
// A fellow panel member must be excluded in both cases, including when a previous audit is the subject.
const notRecused=`NOT EXISTS(SELECT 1 FROM review_recusals x WHERE x.draft=d.id AND x.reviewer=i.account)`;
const independentAuditor=`NOT EXISTS(SELECT 1 FROM referee_assignments r WHERE r.draft=c.draft AND r.reviewer=i.account AND r.commitment IS NOT NULL)
  AND ${notRecused}
  AND NOT EXISTS(SELECT 1 FROM senior_reviews r WHERE r.draft=c.draft AND r.reviewer=i.account AND r.commitment IS NOT NULL)
  AND NOT EXISTS(WITH RECURSIVE ancestry(contribution) AS (
    SELECT c.contribution UNION SELECT previous.subject FROM ancestry l
      JOIN contribution_certificates parent ON parent.contribution=l.contribution
      JOIN random_audits previous ON previous.publication=parent.publication
  ) SELECT 1 FROM ancestry l JOIN contribution_certificates participant ON participant.contribution=l.contribution
    WHERE participant.account=i.account OR NOT ${noPairHold("participant.account","i.account")})`;
// Recheck a field appointment and holds whenever confidential evidence is opened or released.
const eligibleAssignment=`EXISTS(
  SELECT 1 FROM contribution_certificates c
  JOIN referee_identity i ON i.account=random_audits.auditor AND i.mode=c.mode AND i.verified_at IS NOT NULL
  JOIN reviewer_fields f ON f.reviewer=i.account AND f.mode=i.mode AND f.field=${broadSQL("c.field")}
  JOIN drafts d ON d.id=c.draft
  WHERE c.contribution=random_audits.subject AND c.mode=? AND c.account<>i.account AND d.owner<>i.account
  AND ${noPairHold("c.account","i.account")} AND ${noPairHold("d.owner","i.account")}
  AND ${independentAuditor}
  AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=i.account AND h.cleared_score IS NULL))`;
// Human-mode results are identified by their archived publication, not an entitlement.
async function prepareArchived(env){
  await prepareRounds(env);
  await env.DB.batch([sql(env,`CREATE TABLE IF NOT EXISTS archived_audits(
    id TEXT PRIMARY KEY,auditor TEXT NOT NULL REFERENCES desk_accounts(id),subject TEXT NOT NULL REFERENCES publications(id),
    checkpoint INTEGER NOT NULL,eligible INTEGER NOT NULL,position INTEGER NOT NULL,opened TEXT NOT NULL,
    retired TEXT,publication TEXT UNIQUE REFERENCES publications(id),UNIQUE(auditor,subject))`),
    sql(env,"CREATE UNIQUE INDEX IF NOT EXISTS current_archived_audit ON archived_audits(auditor) WHERE publication IS NULL AND retired IS NULL")]);
}
const participated=`(d.owner=a.id OR EXISTS(SELECT 1 FROM referee_assignments s WHERE s.draft=d.id AND s.reviewer=a.id)
  OR EXISTS(SELECT 1 FROM senior_reviews s WHERE s.draft=d.id AND s.reviewer=a.id))`;
const eligibleResults=`JOIN publications p ON p.id=d.publication AND p.archived=1
  JOIN revisions v ON v.seq=p.seq AND v.kind='review_decision'
  JOIN revisions r ON r.seq=p.seq AND r.id=json_extract(v.body,'$.content.target.id')
    AND r.revision=json_extract(v.body,'$.content.target.revision') AND r.kind='investigation'
  JOIN desk_accounts a ON a.id=? AND a.disabled=0 AND a.role IN ('reviewer','contributor')
  JOIN ${reviewEligibility("human")} i ON i.account=a.id AND i.mode='human'
  JOIN reviewer_fields f ON f.reviewer=a.id AND f.mode=i.mode AND f.field=${phaseField}
  WHERE d.status='accepted' AND json_extract(v.body,'$.content.referee_round.revision')=d.nonce
    AND json_extract(v.body,'$.content.referee_round.verdict')='accept'
    AND json_array_length(v.body,'$.content.referee_round.commitments')=2
    AND NOT EXISTS(SELECT 1 FROM review_controls ctl WHERE ctl.owner=d.owner AND ctl.revision=d.nonce)
    AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=a.id AND h.cleared_score IS NULL)
    AND ${notRecused}
    AND ${noPairHold("d.owner","a.id")} AND (NOT ${participated} OR a.id=${founder})`;
const candidates="FROM drafts d "+eligibleResults;
const stillEligible=`EXISTS(SELECT 1 ${candidates} AND p.id=archived_audits.subject AND p.seq<=archived_audits.checkpoint)`;
async function archivedAssignment(env,a){
  const row=await first(env,`SELECT b.*,p.payload,p.seq,r.body AS result,v.body AS decision,f.field,${participated} AS involved
    FROM archived_audits b JOIN drafts d ON d.publication=b.subject ${eligibleResults}
    AND b.auditor=a.id AND b.publication IS NULL AND b.retired IS NULL AND p.seq<=b.checkpoint`,a.id);
  if(!row)return {assignment:null};
  const file=await env.ARCHIVE.get("releases/"+row.subject+"/manifest.json");
  insist(file,"The assigned release is missing from the archive",503);
  const raw=await file.text(),m=JSON.parse(raw);
  insist(canonical(m)===raw && m.release_id===row.subject && m.through_publication===row.seq &&
    canonical(m.event)===row.payload && await sha(row.payload)===row.subject,"Assigned release changed",503);
  const result=JSON.parse(row.result),decision=JSON.parse(row.decision);
  for(const r of [result,decision]){
    const hash=await sha(canonical(r));
    insist(m.event.changes.some(c=>c.id===r.id && c.record===r.revision && c.envelope_sha256===hash),"Assigned record changed",503);
  }
  return {assignment:{id:row.id,subject:row.subject,target:pin(result),decision:pin(decision),field:row.field,
    manifest_sha256:await sha(raw),checkpoint:row.checkpoint,pool:"all_acceptances",eligible:row.eligible,
    position:row.position,opened:row.opened,self_audit:Boolean(row.involved)},opinions:[]};
}
async function drawArchived(env,a){
  await sql(env,"UPDATE archived_audits SET retired=? WHERE auditor=? AND publication IS NULL AND retired IS NULL AND NOT "+stillEligible,now(),a.id,a.id).run();
  const {seq}=await first(env,"SELECT coalesce(max(seq),0) seq FROM publications WHERE archived=1");
  const pool=candidates+` AND p.seq<=? AND NOT EXISTS(SELECT 1 FROM archived_audits b WHERE b.subject=p.id AND b.auditor=a.id
    AND (b.publication IS NOT NULL OR b.retired IS NULL))`;
  const {n}=await first(env,"SELECT count(*) n "+pool,a.id,seq);
  if(n){
    const position=randomIndex(n);
    await sql(env,`INSERT OR IGNORE INTO archived_audits(id,auditor,subject,checkpoint,eligible,position,opened)
      SELECT ?,a.id,p.id,?,?,?,? ${pool} AND (SELECT count(*) ${pool})=? ORDER BY p.id LIMIT 1 OFFSET ?
      ON CONFLICT(auditor,subject) DO UPDATE SET retired=NULL,checkpoint=excluded.checkpoint,position=excluded.position,
      eligible=excluded.eligible,opened=excluded.opened WHERE retired IS NOT NULL AND publication IS NULL`,
      crypto.randomUUID(),seq,n,position,now(),a.id,seq,a.id,seq,n,position).run();
  }
  return archivedAssignment(env,a);
}
async function submitArchived(env,a,d){
  if(a.agentKey)insist(await auditPermission(env,a),"Audit permission revoked",403);
  const prior=await first(env,`SELECT v.body FROM archived_audits b JOIN publications p ON b.publication=p.id
    JOIN revisions v ON v.seq=p.seq AND json_extract(v.body,'$.content.random_audit.assignment')=b.id
    WHERE b.auditor=? AND b.id=?`,a.id,d.assignment);
  if(prior){
    const record=JSON.parse(prior.body),audit=record.content.random_audit,fields=auditFields(d);
    demand(d.licence==="yes" && audit.subject===d.subject && audit.manifest_sha256===d.manifest_sha256 &&
      audit.target.revision===d.revision && audit.self_audit===(d.independent!=="yes") &&
      Object.keys(fields).every(k=>audit[k]===fields[k]),"audit_already_published","assignment",null,409);
    return {record:record.id,revision:record.revision};
  }
  const {assignment:r}=await archivedAssignment(env,a);
  insist(r && r.id===d.assignment && r.subject===d.subject && r.manifest_sha256===d.manifest_sha256 && r.target.revision===d.revision,
    "Inspect your assigned revision and acceptance",409);
  demand(r.self_audit===(d.independent!=="yes"),"audit_independence_mismatch","independent",null,422);
  insist(d.licence==="yes","Confirm publication under CC BY 4.0",422);
  const {id,field,...data}=r;
  const audit={task_type:34,assignment:id,...data,pack_sha256:(await auditPack(env)).sha256,...auditFields(d)};
  const digest=await sha(canonical(audit));
  const {credit}=await first(env,"SELECT credit FROM desk_accounts WHERE id=?",a.id);
  const record=await auditRecord({field,credit,id,digest,submitted:now()},audit,archivePack);
  const release=await publish(env,[{r:record,base:null,status}],[],digest,p=>[
    sql(env,`UPDATE archived_audits SET publication=?,subject=CASE WHEN publication IS NULL AND retired IS NULL
      AND ${stillEligible} ${a.agentKey?"AND "+mayAudit():""} THEN subject END WHERE id=? AND auditor=?`,
      p,a.id,...(a.agentKey?[a.id,a.agentKey]:[]),id,a.id)]);
  return first(env,"SELECT v.id AS record,v.revision FROM revisions v JOIN publications p USING(seq) WHERE p.id=? AND v.id=?",release,record.id);
}

export async function currentAudit(env,a){
  reviewer(a);
  if(reviewMode(env)==="human"){
    await prepareArchived(env);
    return archivedAssignment(env,a);
  }
  await prepare(env);
  const row=await first(env,subject+" WHERE b.auditor=? AND b.submitted IS NULL AND b.retired IS NULL",a.id);
  if(!row)return {assignment:null};
  if(!await first(env,"SELECT 1 FROM random_audits WHERE id=? AND "+eligibleAssignment,row.id,identityMode(env)))return {assignment:null};
  const accepted=await publicAcceptance(env,row.subject);
  return {assignment:{id:row.id,subject:row.subject,field:row.field,target:{id:row.record,revision:row.revision},manifest_sha256:accepted.digest,
    checkpoint:row.checkpoint,pool:row.pool,eligible:row.eligible,position:row.position},opinions:await auditOpinions(env,row)};
}

// Rejection sampling gives each eligible index equal probability, even if the pool is not a power of two.
function randomIndex(count){
  insist(Number.isSafeInteger(count) && count>0 && count<=2**32,"Audit sampling range unavailable",503);
  const limit=Math.floor(2**32/count)*count,buffer=new Uint32Array(1);
  do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
  return buffer[0]%count;
}
export async function drawAudit(env,a,d){
  reviewer(a);insist(!d.subject && !d.target && !d.pool && !d.position,"Atlas selects the audited item",422);
  const current=await currentAudit(env,a);if(current.assignment)return current;
  if(reviewMode(env)==="human")return drawArchived(env,a);
  await prepareRounds(env);
  const mode=identityMode(env);
  await sql(env,"UPDATE random_audits SET retired=? WHERE auditor=? AND submitted IS NULL AND retired IS NULL AND NOT "+eligibleAssignment,now(),a.id,mode).run();
  const cp=await first(env,"SELECT coalesce(max(seq),0) AS seq FROM publications WHERE archived=1");
  let pool=randomIndex(5)===0?"earlier_audits":"all_acceptances";
  const eligible=`FROM contribution_certificates c JOIN publications p ON p.id=c.publication AND p.archived=1
    JOIN referee_identity i ON i.account=? AND i.mode=c.mode AND i.verified_at IS NOT NULL
    JOIN reviewer_fields f ON f.reviewer=i.account AND f.mode=i.mode AND f.field=${broadSQL("c.field")}
    JOIN drafts d ON d.id=c.draft
    WHERE c.mode=? AND p.seq<=? AND c.account<>i.account AND d.owner<>i.account AND ${noPairHold("c.account","i.account")} AND ${noPairHold("d.owner","i.account")}
    AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=i.account AND h.cleared_score IS NULL)
    AND ${independentAuditor}
    AND NOT EXISTS(SELECT 1 FROM random_audits b WHERE b.auditor=i.account AND b.subject=c.contribution)`;
  const args=[a.id,mode,cp.seq];
  const filter=() => eligible+(pool==="earlier_audits"?" AND EXISTS(SELECT 1 FROM random_audits earlier WHERE earlier.publication=c.publication)":"");
  let {n}=await first(env,"SELECT count(*) AS n "+filter(),...args);
  if(!n && pool==="earlier_audits"){pool="all_acceptances";({n}=await first(env,"SELECT count(*) AS n "+filter(),...args));}
  if(!n)return current;
  const position=randomIndex(n);
  await sql(env,`INSERT OR IGNORE INTO random_audits(id,auditor,subject,checkpoint,pool,eligible,position,opened)
    SELECT ?,?,c.contribution,?,?,?,?,? ${filter()} AND (SELECT count(*) ${filter()})=? ORDER BY c.contribution LIMIT 1 OFFSET ?`,
    crypto.randomUUID(),a.id,cp.seq,pool,n,position,now(),...args,...args,n,position).run();
  return currentAudit(env,a);
}

function auditFields(d){
  insist(["supported","challenge_warranted","insufficient_evidence"].includes(d.outcome),"Choose the result of the audit",422);
  return {evidence:words(d.audit_evidence,"exact source or artefact inspected",2400,"audit_evidence"),method:words(d.audit_method,"check performed",2400,"audit_method"),
    outcome:d.outcome,finding:words(d.audit_finding,"observed result",3000,"audit_finding"),limits:words(d.audit_limits,"limits of this audit",2000,"audit_limits"),disclosure:words(d.disclosure,"assistance and independence",1200,"disclosure")};
}
async function auditRecord(row,audit,protocol){
  const content={title:(audit.self_audit?"Self-audit":"Audit")+" of an accepted "+row.field+" contribution",body:audit.finding,method:audit.method,limits:audit.limits,outcome:audit.outcome,
    next_inference:audit.outcome==="challenge_warranted"?"Examine the objection through the scientific challenge route.":"Consult the evidence and limits of the audit.",
    authors:[{name:row.credit,role:"scientific auditor"}],contributors:[],created_at:row.submitted,artifacts:[],sources:[],relations:[relation(audit.target)],supersedes:[],
    licensing:"CC-BY-4.0",field:row.field,provenance:{origin:"native_atlas",snapshot:row.digest,locator:"Random audit of an archived contribution",tool_version:protocol.version,assistance:audit.disclosure},
    random_audit:audit};
  return make("investigation","urn:xeroth-atlas:investigation:"+row.id,content);
}
export async function submitAudit(env,a,d){
  reviewer(a);
  if(reviewMode(env)==="human"){
    await prepareArchived(env);
    return submitArchived(env,a,d);
  }
  await prepare(env);
  const row=await first(env,subject+" WHERE b.id=? AND b.auditor=?",d.assignment,a.id);
  insist(row && row.subject===d.subject,"Use your own assigned acceptance",409);
  const source=await publicAcceptance(env,row.subject);
  insist(source.digest===d.manifest_sha256 && row.revision===d.revision,"Inspect the exact record and acceptance",409);
  insist(d.licence==="yes" && d.independent==="yes","Confirm release of the report and independence from the original work",422);
  const report={task_type:34,assignment:row.id,subject:row.subject,target:{id:row.record,revision:row.revision},manifest_sha256:source.digest,
    checkpoint:row.checkpoint,pool:row.pool,eligible:row.eligible,position:row.position,opened:row.opened,pack_sha256:(await auditPack()).sha256,
    ...auditFields(d)};
  const body=canonical(report),digest=await sha(body);
  if(!row.submitted){
    await sql(env,`UPDATE random_audits SET report=?,digest=?,submitted=? WHERE id=? AND auditor=? AND submitted IS NULL AND retired IS NULL
      AND ${eligibleAssignment}`,body,digest,now(),row.id,a.id,identityMode(env)).run();
  }
  const stored=await first(env,"SELECT digest FROM random_audits WHERE id=?",row.id);
  insist(stored.digest===digest,"The audit changed or the field appointment is unavailable",409);
  await publishAudits(env,row.id);
  const award=await first(env,`SELECT c.contribution,c.record,c.revision FROM random_audits r JOIN contribution_certificates c ON c.publication=r.publication
    WHERE r.id=?`,row.id);
  insist(award,"The submitted audit awaits publication",503);return award;
}
export async function publishAudits(env,id=null){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE name='random_audits' AND type='table'"))return;
  const rows=await all(env,subject+" WHERE b.submitted IS NOT NULL AND b.publication IS NULL AND (? IS NULL OR b.id=?) ORDER BY b.rowid LIMIT 8",id,id);
  for(const row of rows){
    const audit=JSON.parse(row.report),claim=await sha(canonical([pack.version,row.digest]));
    insist(row.digest===await sha(canonical(audit)),"Submitted report changed",503);
    const r=await auditRecord(row,audit,pack);
    await publish(env,[{r,base:null,status}],[],claim,p=>[
      sql(env,"UPDATE random_audits SET publication=? WHERE id=? AND publication IS NULL",p,row.id),
      sql(env,`INSERT INTO contribution_certificates(contribution,account,draft,draft_revision,record,revision,publication,field,mode)
        SELECT ?,auditor,?,?,?,?,?,?,? FROM random_audits WHERE id=? AND publication=?`,claim,row.draft,row.digest,r.id,r.revision,p,row.field,row.mode,row.id,p)
    ],claim);
  }
}
export async function auditManifest(row,r){
  const c=r.content,s=c.random_audit,path=await auditPack(),digest=await sha(canonical(s));
  insist(s.pack_sha256===path.sha256 && s.task_type===34 && hex(s.manifest_sha256) && s.position>=0 && s.position<s.eligible &&
    c.body===s.finding && c.method===s.method && c.limits===s.limits && c.outcome===s.outcome && c.provenance.snapshot===digest &&
    canonical(c.relations)===canonical([relation(s.target)]) && digest===row.draft_revision && row.contribution===await sha(canonical([pack.version,digest])),
    "Audit and entitlement differ",503);
  const manifest={schema:pack.version,publication:row.publication,contribution:row.contribution,result:pin(r),service:s,proofs:[],claim_sha256:await sha(c.body)};
  const bytes=canonical(manifest);return {manifest,bytes,digest:await sha(bytes)};
}
