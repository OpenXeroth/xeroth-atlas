// Some evidence was published before two referees had read it. It goes through the ordinary review, one step of a mission
// at a time and in the order the steps need each other. Acceptance publishes a new revision of the same record with the
// decision beside it. A confirmed fault reopens the question.
import {completionsSQL} from "./completions.mjs";
import {milestonesOf} from "./missions.mjs";
import {splitResult} from "./open-question.mjs";
import {attachmentLimits} from "./assisted-milestone.mjs";
import {stage} from "./attachments.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {all,canonical,first,insist,now,sha,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS offered_evidence(
  record TEXT NOT NULL, revision TEXT NOT NULL, mission TEXT NOT NULL, milestone TEXT NOT NULL,
  draft TEXT, problem TEXT, offered TEXT NOT NULL, PRIMARY KEY(record,revision))`;

export async function offerPublishedEvidence(env,prepared){
  if(reviewMode(env)!=="human")return;
  await sql(env,table).run();
  const waiting=await all(env,`SELECT r.id,r.revision,r.body,p.id AS publication,q.id AS mission,q.revision AS mission_revision,q.body AS question,
      json_extract(r.body,'$.content.milestone.id') AS step,e.type
    FROM relations e JOIN heads h ON h.id=e.id AND h.revision=e.revision JOIN revisions r ON r.id=e.id AND r.revision=e.revision AND r.kind='investigation'
      JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN heads m ON m.id=e.target AND m.revision=e.consumed JOIN revisions q ON q.id=m.id AND q.revision=m.revision AND q.kind='question'
    WHERE e.type IN ('explores','answers') AND e.role='revision investigated' AND json_type(r.body,'$.content.milestone')='object' AND json_type(r.body,'$.content.gap') IS NULL
      AND NOT EXISTS(SELECT 1 FROM offered_evidence o WHERE o.record=r.id AND o.revision=r.revision)
      AND NOT EXISTS(SELECT 1 FROM offered_evidence o JOIN drafts d ON d.id=o.draft WHERE o.mission=e.target AND d.status IN ('received','screening','review'))
      AND NOT EXISTS(SELECT 1 FROM (${completionsSQL}) c WHERE c.target=e.target AND c.consumed=e.consumed AND c.milestone=json_extract(r.body,'$.content.milestone.id'))
    ORDER BY r.seq,r.id`);
  for(const row of waiting){
    const step=milestonesOf(JSON.parse(row.question)).find(m=>m.id===row.step);
    const done=new Set((await all(env,`SELECT DISTINCT milestone FROM (${completionsSQL}) WHERE target=? AND consumed=?`,row.mission,row.mission_revision)).map(r=>r.milestone));
    if(!step?.evidence.length || (step.depends_on||[]).some(id=>!done.has(id)))continue;
    // One at a time. The next pass offers the next one.
    return offer(env,row,step,prepared);
  }
}
async function offer(env,row,step,prepared){
  const keep=(draft,problem)=>sql(env,"INSERT OR IGNORE INTO offered_evidence VALUES(?,?,?,?,?,?,?)",row.id,row.revision,row.mission,row.step,draft,problem,now());
  try{
    const c=JSON.parse(row.body).content;
    const sent=await first(env,"SELECT owner,proposal FROM drafts WHERE publication=?",row.publication);
    const named=sent ? [] : await all(env,"SELECT id FROM desk_accounts WHERE credit=? AND disabled=0 LIMIT 2",c.authors[0]?.name);
    insist(sent || named.length===1,"No single account holds this contributor's name");
    const a=await first(env,"SELECT id,credit,role FROM desk_accounts WHERE id=?",sent?.owner || named[0].id),was=sent && JSON.parse(sent.proposal);
    const {learned,finding}=splitResult(c.body),files={};
    for(const [i,x] of c.artifacts.filter(x=>attachmentLimits.purposes.includes(x.purpose)).entries()){
      const stored=await env.ARCHIVE.get("objects/sha256/"+x.sha256.slice(0,2)+"/"+x.sha256);
      insist(stored,"An archived file did not open",503);
      files["attachment"+(i+1)+"_purpose"]=x.purpose;
      files["attachment"+(i+1)+"_text"]=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(await stored.arrayBuffer());
    }
    const kind=c.milestone.evidence_kind;
    const {fields,files:held}=await prepared(env,{target:row.mission,revision:row.mission_revision,milestone:row.step,
      evidence_kind:step.evidence.includes(kind)?kind:step.evidence[0],title:c.title,...(learned?{learned}:{}),finding,method:c.method,limits:c.limits,next:c.next_inference,
      evidence:c.sources[0].url,locator:c.sources[0].locator,assistance:c.provenance.assistance,...files},a);
    for(const k of ["reported_ai","author_models"])if(was?.[k])fields[k]=was[k];
    fields.republishes={id:row.id,revision:row.revision,type:row.type};
    const id=crypto.randomUUID();
    await stage(env,a.id,held);
    await env.DB.batch([sql(env,"INSERT INTO drafts(id,owner,contact,nonce,proposal,status) VALUES(?,?,'',?,?,'received')",id,a.id,await sha(canonical(fields)),canonical(fields)),keep(id,null)]);
  }catch(error){
    // A fault of storage is tried again. A published result that today's rules refuse is kept, with the reason, for the admin page.
    if(!error.status || error.status>=500){console.error("Published evidence could not be offered and will be tried again:",error.message);return;}
    await keep(null,String(error.code || error.message).slice(0,300)).run();
  }
}
