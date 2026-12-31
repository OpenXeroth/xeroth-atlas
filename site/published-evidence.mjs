// Some results were published before two referees had read them. They go through the ordinary review: first the evidence
// for missions, one step at a time and in the order the steps need each other, then results about a source on its own.
// Acceptance publishes a new revision of the same record with the decision beside it. A confirmed fault is shown on the
// result and reopens the question it answered. What was made or reviewed under instructions that turned out to be weak
// takes the same way.
import {completionsSQL} from "./completions.mjs";
import {milestonesOf} from "./missions.mjs";
import {splitResult} from "./open-question.mjs";
import {attachmentLimits} from "./assisted-milestone.mjs";
import {stage,stagedAttachment} from "./attachments.mjs";
import {founder,plainSQL,preparePhase,reviewedAgainSQL} from "./founding-review.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {weakFor,weakSQL,weakTable} from "./instructions.mjs";
import {correctionsMade} from "./review-report.mjs";
import {brokenBy} from "./accepted-work.mjs";
import {restsOnError,turnedAway} from "./mission-award-limits.mjs";
import {all,canonical,first,insist,now,sha,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS offered_evidence(
  record TEXT NOT NULL, revision TEXT NOT NULL, mission TEXT NOT NULL, milestone TEXT NOT NULL,
  draft TEXT, problem TEXT, offered TEXT NOT NULL, PRIMARY KEY(record,revision))`;
// A revision is offered once. One that passed its reviews and was turned away because another answer held the step is
// offered again when no other answer counts there. So is one whose earlier step fell while it was under review. An answer that has just been accepted counts once it is archived.
// One that referees returned to an account which its owner no longer uses is offered again from the account that is in use.
// Until this day everyone with an account was the founder, so a public name says whose work it was. Later it says nothing.
const foundersOnly="2026-12-22";
const offeredBefore=`EXISTS(SELECT 1 FROM offered_evidence o LEFT JOIN drafts d ON d.id=o.draft WHERE o.record=r.id AND o.revision=r.revision
  AND NOT (d.status IS 'revision requested' AND json_extract(r.body,'$.content.created_at')<'${foundersOnly}' AND EXISTS(SELECT 1 FROM desk_accounts x JOIN desk_accounts f ON f.credit=x.credit AND f.id<>x.id AND f.disabled=0 AND f.role='contributor' WHERE x.id=d.owner AND f.id=${founder}))
  AND NOT (d.status IS 'withdrawn' AND d.feedback IN ('${turnedAway}','${restsOnError}') AND NOT EXISTS(SELECT 1 FROM publications u WHERE u.archived=0)
    AND NOT EXISTS(SELECT 1 FROM (${completionsSQL}) c WHERE c.target=e.target AND c.milestone=json_extract(r.body,'$.content.milestone.id') AND c.id<>r.id)))`;
const lastOffer="(SELECT o.draft FROM offered_evidence o WHERE o.record=r.id AND o.revision=r.revision) AS again";

// A step waits until every earlier step that it relies on counts, and while a fault that was just confirmed may not be archived yet.
async function waits(env,row,step){
  if(!step?.depends_on?.length)return false;
  if(await first(env,"SELECT 1 FROM publications WHERE archived=0 LIMIT 1"))return true;
  const done=new Set((await all(env,`SELECT DISTINCT milestone FROM (${completionsSQL}) WHERE target=? AND consumed=?`,row.mission,row.mission_revision)).map(r=>r.milestone));
  return step.depends_on.some(id=>!done.has(id));
}
export async function offerPublishedEvidence(env,prepared){
  if(reviewMode(env)!=="human")return;
  await sql(env,table).run();
  const waiting=await all(env,`SELECT r.id,r.revision,r.body,p.id AS publication,q.id AS mission,q.revision AS mission_revision,q.body AS question,
      json_extract(r.body,'$.content.milestone.id') AS step,e.type,${lastOffer}
    FROM relations e JOIN heads h ON h.id=e.id AND h.revision=e.revision JOIN revisions r ON r.id=e.id AND r.revision=e.revision AND r.kind='investigation'
      JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN heads m ON m.id=e.target AND m.revision=e.consumed JOIN revisions q ON q.id=m.id AND q.revision=m.revision AND q.kind='question'
    WHERE e.type IN ('explores','answers') AND e.role='revision investigated' AND json_type(r.body,'$.content.milestone')='object' AND json_type(r.body,'$.content.gap') IS NULL
      AND NOT ${offeredBefore}
      AND NOT EXISTS(SELECT 1 FROM offered_evidence o JOIN drafts d ON d.id=o.draft WHERE o.mission=e.target AND d.status IN ('received','screening','review'))
      AND NOT EXISTS(SELECT 1 FROM (${completionsSQL}) c WHERE c.target=e.target AND c.consumed=e.consumed AND c.milestone=json_extract(r.body,'$.content.milestone.id'))
    ORDER BY r.seq,r.id`);
  for(const row of waiting){
    const step=milestonesOf(JSON.parse(row.question)).find(m=>m.id===row.step);
    if(!step?.evidence.length || await waits(env,row,step))continue;
    // One at a time. The next pass offers the next one.
    return offer(env,row,step,prepared);
  }
  const alone=await first(env,`SELECT r.id,r.revision,r.body,p.id AS publication,e.target AS mission,e.consumed AS mission_revision,'' AS step,e.type,${lastOffer}
    FROM revisions r JOIN heads h ON h.id=r.id AND h.revision=r.revision JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN relations e ON e.id=r.id AND e.revision=r.revision AND e.type='explores' AND e.role='revision investigated'
      JOIN revisions s ON s.id=e.target AND s.revision=e.consumed AND s.kind='source'
    WHERE r.kind='investigation' AND ${plainSQL("r")}
      AND NOT ${offeredBefore}
      AND NOT EXISTS(SELECT 1 FROM offered_evidence o JOIN drafts d ON d.id=o.draft WHERE o.milestone='' AND d.status IN ('received','screening','review'))
      AND NOT EXISTS(SELECT 1 FROM revisions v WHERE v.seq=r.seq AND v.kind='review_decision' AND json_extract(v.body,'$.content.referee_round.verdict')='accept')
    ORDER BY r.seq,r.id LIMIT 1`);
  if(alone)return offer(env,alone,null,prepared);
  await sql(env,weakTable).run();
  // A step that does not count has been dealt with above, when its turn came.
  const weakened=await all(env,`SELECT r.id,r.revision,r.body,p.id AS publication,e.target AS mission,e.consumed AS mission_revision,COALESCE(json_extract(r.body,'$.content.milestone.id'),'') AS step,e.type,${lastOffer},1 AS marked,q.body AS question
    FROM weak_instructions w JOIN revisions r ON r.kind='investigation' AND ${weakSQL("r","w")}
      JOIN heads h ON h.id=r.id AND h.revision=r.revision JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN relations e ON e.id=r.id AND e.revision=r.revision AND e.type IN ('explores','answers') AND e.role='revision investigated'
      LEFT JOIN revisions q ON q.id=e.target AND q.revision=e.consumed AND q.kind='question'
    WHERE ${reviewedAgainSQL("r")}
      AND (json_type(r.body,'$.content.milestone') IS NULL OR EXISTS(SELECT 1 FROM (${completionsSQL}) c WHERE c.id=r.id AND c.revision=r.revision))
      AND NOT ${offeredBefore}
      AND NOT EXISTS(SELECT 1 FROM offered_evidence o JOIN drafts d ON d.id=o.draft WHERE o.mission=e.target AND o.milestone=COALESCE(json_extract(r.body,'$.content.milestone.id'),'') AND d.status IN ('received','screening','review'))
    ORDER BY r.seq,r.id`);
  for(const weak of weakened){
    const step=weak.step ? milestonesOf(JSON.parse(weak.question)).find(m=>m.id===weak.step) : null;
    if(await waits(env,weak,step))continue;
    return offer(env,weak,step,prepared);
  }
}
export const buildsOnRole="earlier result this evidence builds on";
// The text of a submission in the form of a record, and what its author named beside it: earlier results, a verified passage
// and a numerical check. The record keeps the earlier results as well, and earlier offers did not pass them on.
const asRecord=p=>({title:p.title,body:p.body,method:p.method,limits:p.limits,next_inference:p.next_inference,milestone:p.milestone,job:p.job,artifacts:p.artifacts||[],
  provenance:{assistance:p.assistance},sources:[{url:p.source,locator:p.locator}]});
const leftOut=p=>Object.fromEntries(["source_passage","numerical_input"].filter(k=>p[k]).map(k=>[k,p[k]]));
const namedBeside=(p,record)=>({builds_on:(p.builds_on || record.relations.filter(e=>e.role===buildsOnRole)).map(x=>x.id).join("\n"),source_passage:p.source_passage ? JSON.stringify(p.source_passage) : "",
  ...Object.fromEntries(Object.entries(p.numerical_input||{}).map(([k,v])=>["numeric_"+k,v]))});
async function offer(env,row,step,prepared){
  const keep=(draft,problem)=>sql(env,"INSERT INTO offered_evidence VALUES(?,?,?,?,?,?,?) ON CONFLICT(record,revision) DO UPDATE SET draft=excluded.draft,problem=excluded.problem,offered=excluded.offered WHERE offered_evidence.draft IS ?",row.id,row.revision,row.mission,row.step,draft,problem,now(),row.again);
  try{
    // An earlier offer may have been a corrected version. Its text and files come from that submission.
    const before=row.again ? await first(env,"SELECT owner,proposal,status FROM drafts WHERE id=?",row.again) : null;
    const sent=before || await first(env,"SELECT owner,proposal FROM drafts WHERE publication=?",row.publication);
    const original=before && await first(env,`WITH RECURSIVE offers(id) AS (SELECT ? UNION SELECT json_extract(d.proposal,'$.republishes.again') FROM offers JOIN drafts d ON d.id=offers.id)
      SELECT proposal FROM drafts WHERE publication=? AND NOT EXISTS(SELECT 1 FROM draft_versions v JOIN offers ON v.draft=offers.id)`,row.again,row.publication);
    // Offers made before 28 December left out the passage and the numerical check that the author had given. Once an
    // author has changed an offer, the offers after it keep what the author left.
    const was=sent && {...(original ? leftOut(JSON.parse(original.proposal)) : {}),...JSON.parse(sent.proposal)},record=JSON.parse(row.body).content,c=before ? asRecord(was) : record;
    await preparePhase(env);
    // The founder may hold more than one account in the same name. The one appointed as a referee is theirs to contribute from.
    const holders=await all(env,`SELECT id,id=${founder} AS founding FROM desk_accounts WHERE credit=? AND disabled=0 AND role='contributor'
      ORDER BY id=${founder} DESC LIMIT 2`,record.authors[0]?.name);
    insist(sent || holders.length===1 || holders[0]?.founding,"No single account holds this contributor's name");
    const a=await first(env,"SELECT id,credit,role FROM desk_accounts WHERE id=?",!sent || holders[0]?.founding && record.created_at<foundersOnly ? holders[0].id : sent.owner);
    const {learned,finding}=splitResult(c.body),files={};
    for(const [i,x] of c.artifacts.filter(x=>attachmentLimits.purposes.includes(x.purpose)).entries()){
      const stored=before || await env.ARCHIVE.get("objects/sha256/"+x.sha256.slice(0,2)+"/"+x.sha256);
      insist(stored,"An archived file did not open",503);
      files["attachment"+(i+1)+"_purpose"]=x.purpose;
      files["attachment"+(i+1)+"_text"]=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(before ? await stagedAttachment(env,before.owner,x) : await stored.arrayBuffer());
    }
    const kind=c.milestone?.evidence_kind,assistance=c.provenance.assistance;
    const {fields,files:held}=await prepared(env,c.job ? {mode:"investigation",task_type:"50",target:"new",job:JSON.stringify({task:c.job.id,inputs_sha256:c.job.inputs_sha256,answer:c.job.answer}),...(learned?{learned}:{}),assistance,...files} : {target:row.mission,revision:row.mission_revision,
      ...(step?{milestone:row.step,evidence_kind:step.evidence.includes(kind)?kind:step.evidence[0]}:{}),title:c.title,...(learned?{learned}:{}),finding,method:c.method,limits:c.limits,next:c.next_inference,
      evidence:c.sources[0].url,locator:c.sources[0].locator,assistance,field:record.field,...namedBeside(was||{},record),...files},a,c.job ? {again:c.job} : false);
    for(const k of ["reported_ai","author_models","sources_opened"])if(was?.[k])fields[k]=was[k];
    // The new offer holds the sentences that were corrected in the earlier one, and is reviewed as a whole. So who corrected them is among its models.
    // Both lists name a model once and have to stay in step. The record publishes author_models.
    for(const by of correctionsMade(was?.text_correction).flatMap(c=>c.corrected_by||[]))
      if(!fields.reported_ai?.some(m=>m.model===by.model)){
        fields.reported_ai=[...(fields.reported_ai||[]),by];
        if(Array.isArray(fields.author_models) && !fields.author_models.includes(by.model))fields.author_models=[...fields.author_models,by.model];
      }
    // Both marks can be on one result, and a step whose report was set aside can have lost its place since.
    const report=await weakFor(env,row.id,row.revision,"report"),marks={report,weak:row.marked ? await weakFor(env,row.id,row.revision,"instructions") : null};
    fields.republishes={id:row.id,revision:row.revision,type:row.type,...(marks.weak?{weak:marks.weak.because,under:marks.weak.sha256}:row.marked?{earlier:"set_aside"}:await whatBecameOf(env,row,before?.status)),...(marks.report?{set_aside:{report:marks.report.sha256,because:marks.report.because}}:{}),...(row.again?{again:row.again}:{})};
    const id=crypto.randomUUID();
    await stage(env,a.id,held);
    await env.DB.batch([sql(env,"INSERT INTO drafts(id,owner,contact,nonce,proposal,status) VALUES(?,?,'',?,?,'received')",id,a.id,await sha(canonical(fields)),canonical(fields)),keep(id,null)]);
  }catch(error){
    // A fault of storage is tried again. A published result that today's rules refuse is kept, with the reason, for the admin page.
    if(!error.status || error.status>=500){console.error("Published evidence could not be offered and will be tried again:",error.message);return;}
    await keep(null,String(error.code || error.message).slice(0,300)).run();
  }
}

// What became of the version that a new one replaces. The referees are told, and the record keeps it as the reason. It is
// settled when the review is offered, because both reports are written on one text.
const earlier={
  unread:{pack:"This result is already on the public record, and no referee has accepted it. Hold it to the same test as new work.",
    reason:"Two reports accept this evidence. The earlier revision was published before referees had read it."},
  passed:{pack:"This result is already on the public record. The text below was accepted in review before, and its acceptance was not published. Hold it to the same test as new work.",
    reason:"Two reports accept this evidence. The earlier revision was published before referees had read it."},
  returned:{pack:"This result is already on the public record. Referees read the text below before and returned it to its author with objections. Hold it to the same test as new work.",
    reason:"Two reports accept this evidence. The earlier revision was published before referees had read it."},
  error:{pack:"This result was accepted before, in this version or an earlier one. An error in it, or in something it relied on, was confirmed later, and the text below may still contain it. Hold it to the same test as new work.",
    reason:"Two reports accept this version. The earlier revision had been accepted, and an error in it, or in something it relied on, was confirmed later."},
  set_aside:{pack:"This result is already on the public record. Hold it to the same test as new work.",reason:"Two new reports accept it."},
  dependent:{pack:"This result was accepted before, in this version or an earlier one. An error was then confirmed in an earlier step that it relies on. Hold it to the same test as new work.",
    reason:"Two new reports accept this evidence. The earlier revision had been accepted, and an error was then confirmed in an earlier step that it relies on."},
};
export function earlierVersion({earlier:kind="unread",found=[]}){
  const {pack,reason}=earlier[kind];
  return {pack:pack+(found.length ? " Open what was confirmed with get_record: "+found.map(f=>f.id+" revision "+f.revision).join(", ")+"." : ""),reason};
}
async function whatBecameOf(env,{id,revision},before){
  if(!await first(env,`SELECT 1 FROM revisions r JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision' WHERE r.id=? AND r.revision=?
    AND json_extract(v.body,'$.content.target.id')=r.id AND json_extract(v.body,'$.content.target.revision')=r.revision
    AND json_extract(v.body,'$.content.referee_round.verdict')='accept'`,id,revision))return before ? {earlier:before==="withdrawn" ? "passed" : "returned"} : {};
  const found=await all(env,brokenBy,id,revision);
  return found.length ? {earlier:"error",found:found.map(f=>({id:f.id,revision:f.revision}))} : {earlier:"dependent"};
}
