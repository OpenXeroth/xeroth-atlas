// A fault that the deciding reviewers confirmed in submitted work. The work stays private and its author is not named.
// What is published is what the next person at the same step needs: the objections, the evidence for each and who found them.
import {reviewSeats} from "./paired-review.mjs";
import {foundIn} from "./accepted-work.mjs";
import {allowedText} from "./import-publication.mjs";
import {all,edge,first,make,now,pin,sha,sql} from "./record.mjs";
import {publish} from "./publication.mjs";
import {answerRecorded,dispositionSQL,questionReview,reviewJoin} from "./question-review.mjs";

const table=`CREATE TABLE IF NOT EXISTS confirmed_faults(
  draft TEXT NOT NULL, revision TEXT NOT NULL, publication TEXT, note TEXT, PRIMARY KEY(draft,revision))`;
// Whoever submitted before faults were published had been told that work not accepted stays private. Their versions are left out for good.
async function prepare(env){
  await sql(env,table).run();
  if(await first(env,"SELECT 1 FROM confirmed_faults WHERE draft=''"))return;
  await env.DB.batch([
    sql(env,"INSERT OR IGNORE INTO confirmed_faults SELECT id,nonce,NULL,'submitted before faults were published' FROM drafts"),
    sql(env,"INSERT OR IGNORE INTO confirmed_faults SELECT draft,nonce,NULL,'submitted before faults were published' FROM draft_versions"),
    sql(env,"INSERT OR IGNORE INTO confirmed_faults VALUES('','',NULL,?)",now())]);
}
// Two matching rejections settle the work, or one rejection and a ruling.
const rejecting=`(SELECT draft,revision,seat,reviewer,commitment,body FROM ${reviewSeats} WHERE commitment IS NOT NULL AND json_extract(body,'$.verdict')='reject'
  UNION ALL SELECT draft,revision,2,reviewer,commitment,body FROM senior_reviews WHERE commitment IS NOT NULL AND json_extract(body,'$.verdict')='reject')`;
const text=r=>[r.reason,...Object.values(r.probes||{})].join("\n");

export async function publishFaults(env,targetOf){
  const tables=new Set((await all(env,"SELECT name FROM sqlite_master WHERE type='table'")).map(t=>t.name));
  if(!["drafts","draft_versions"].every(t=>tables.has(t)))return;
  await prepare(env);
  if(!["referee_companions","senior_reviews","review_controls"].every(t=>tables.has(t)))return;
  const settled=await all(env,`SELECT x.id,x.nonce,x.proposal,x.owner FROM (
      SELECT id,owner,nonce,proposal FROM drafts WHERE status IN ('revision requested','closed')
      UNION ALL SELECT v.draft,d.owner,v.nonce,v.proposal FROM draft_versions v JOIN drafts d ON d.id=v.draft) x
    WHERE NOT EXISTS(SELECT 1 FROM confirmed_faults f WHERE f.draft=x.id AND f.revision=x.nonce)
      AND NOT EXISTS(SELECT 1 FROM review_controls c WHERE c.owner=x.owner AND c.revision=x.nonce)
      AND (SELECT COUNT(*) FROM ${rejecting} WHERE draft=x.id AND revision=x.nonce)=2
    ORDER BY x.id LIMIT 8`);
  for(const row of settled){
    try{
      const {changes,note}=await faultRecord(env,row,targetOf);
      if(note)await sql(env,"INSERT OR IGNORE INTO confirmed_faults VALUES(?,?,NULL,?)",row.id,row.nonce,note).run();
      else await publish(env,changes,[],await sha("fault:"+row.id+":"+row.nonce),
        p=>[sql(env,"INSERT OR IGNORE INTO confirmed_faults VALUES(?,?,?,NULL)",row.id,row.nonce,p)]);
    }catch(error){
      // The log names no submission and repeats no message, because both are private.
      console.error("A confirmed fault was not published and will be tried again:",error.code || error.status || error.name);
    }
  }
}
async function faultRecord(env,row,targetOf){
  const p=JSON.parse(row.proposal);
  const sealed=await all(env,`SELECT commitment,reviewer,body FROM ${rejecting} WHERE draft=? AND revision=? ORDER BY seat`,row.id,row.nonce);
  const found=sealed.map(r=>({commitment:r.commitment,...JSON.parse(r.body)}));
  // Both reports can come from chats of the person whose work it was. The record says so.
  const authorPair=sealed.every(r=>r.reviewer===row.owner);
  if(p.mode==="mission")return {changes:[{r:await returnedProposal(p,found,row.nonce,authorPair),base:null,status:faultStatus(authorPair)}]};
  // An error report that is a duplicate, or that nobody could settle, was not shown to be wrong.
  if(p.error_report && !found.every(r=>r.error_test?.outcome==="refuted"))return {note:"the report was not refuted"};
  if(found.some(r=>!r.probes))return {note:"a report has no record of its tests"};
  try{ for(const r of found)allowedText("explanation",text(r)); }catch{ return {note:"a report holds text Atlas does not publish"}; }
  const {record:target,imports}=await targetOf(p).catch(e=>{if([404,409].includes(e.status))return {};throw e;});
  if(!target)return {note:"the source changed before the fault was published"};
  const step=p.milestone && (target.content.mission?.milestones?.find(m=>m.id===p.milestone.id) || {title:p.milestone.id});
  const names=[...new Set(found.map(r=>r.credit))];
  const fault=await make("fault","urn:xeroth-atlas:fault:"+crypto.randomUUID(),{
    created_at:now(),title:"Fault found in work on “"+(step?.title || p.job?.question || target.content.title)+"”",
    body:(authorPair?ownAssistants+"\n\n":"")+found.map((r,i)=>"Objection "+(i+1)+"\n"+r.reason.trim()).join("\n\n"),
    authors:names.map(name=>({name,role:"reviewer"})),contributors:[],sources:[],artifacts:[],supersedes:[],
    relations:[edge(target,"cites","record the faulty work was about"),
      ...(p.republishes ? [{type:"cites",id:p.republishes.id,revision:p.republishes.revision,role:foundIn}] : [])],
    provenance:{origin:"native_atlas",snapshot:row.nonce,locator:"Sealed reviews of one submission that was not accepted",tool_version:"xeroth-atlas/0.1",
      assistance:"The reviewers’ own words. The submission and its author are not published."},
    field:p.field || target.content.field,licensing:"CC-BY-4.0",target:pin(target),
    fault:{submission:row.nonce,...(authorPair?{author_pair:true}:{}),...(p.job?{job:p.job.id}:{}),...(step?{milestone:{id:p.milestone.id,title:step.title,evidence_kind:p.milestone.evidence_kind}}:{}),
      reports:found.map(r=>({commitment:r.commitment,reason:r.reason.trim(),...r.probes,...who(r)}))},
  });
  return {changes:[...imports,{r:fault,base:null,status:faultStatus(authorPair)},...(p.republishes ? await reopened(env,target,fault,found) : [])]};
}
const ownAssistants="Both reports came from the author’s own assistants. Nobody else has reviewed the work.";
const faultStatus=authorPair=>({origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",
  source_correspondence:"not_reviewed",review:authorPair?"self_reviewed":"editorially_reviewed",novelty:"not_assessed"});
const who=r=>({models:(r.reported_ai||[]).map(({model,effort})=>({model,effort})),
  ...(r.assistant_review?{assistant:r.assistant_review.label,session:r.assistant_review.session,sealed_at:r.assistant_review.sealed_at}:{})});
// A proposal that was not accepted stays its author's idea. The reviewers get their entry, and the record says nothing of the subject.
const returnedProposal=(p,found,nonce,authorPair)=>make("fault","urn:xeroth-atlas:fault:"+crypto.randomUUID(),{
  created_at:now(),title:"Mission proposal returned to its author",
  body:(authorPair?ownAssistants+" ":"")+"Two reports found that a proposed mission was not ready. The reasons went to its author. Atlas does not publish a proposal that was not accepted, or what was said about it.",
  authors:[...new Set(found.map(r=>r.credit))].map(name=>({name,role:"reviewer"})),contributors:[],sources:[],artifacts:[],supersedes:[],relations:[],
  provenance:{origin:"native_atlas",snapshot:nonce,locator:"Sealed reviews of one mission proposal that was not accepted",tool_version:"xeroth-atlas/0.1",assistance:"Recorded automatically from two sealed reports."},
  field:p.field,licensing:"CC-BY-4.0",
  fault:{submission:nonce,proposal:true,...(authorPair?{author_pair:true}:{}),reports:found.map(r=>({commitment:r.commitment,...who(r)}))},
});
// The evidence was already published, and a recorded answer may rest on it. The question opens again, and the earlier decision stays in
// its history. An answer that Atlas only reads from the accepted steps ends by itself, and what an editor recorded stays.
async function reopened(env,question,fault,found){
  const now=await first(env,`SELECT qr.revision AS decision,${dispositionSQL} AS disposition,${answerRecorded} AS recorded FROM revisions r JOIN heads USING(id,revision) ${reviewJoin} WHERE r.id=? AND r.revision=?`,
    Number.MAX_SAFE_INTEGER,question.id,question.revision);
  if(now?.disposition!=="answer_proposed" || !now.recorded || !now.decision)return [];
  return [await questionReview(env,question,{id:"atlas:sealed-review",credit:"Atlas review desk"},{disposition:"available",previous:now.decision,
    reason:"Two reports found a fault in the evidence behind the proposed answer. The reports are in “"+fault.content.title+"”, record "+fault.id+".",
    basis:found[0].basis,disclosure:"Recorded automatically from two sealed reports."})];
}

// The faults that reviewers confirmed in this revision of a published result.
export const resultFaults=(env,id,revision,archived)=>all(env,`SELECT DISTINCT v.id,v.revision,v.title,json_extract(v.body,'$.content.created_at') AS found
  FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision JOIN publications p ON p.seq=v.seq AND p.archived=1
  WHERE e.target=? AND e.consumed=? AND e.role='${foundIn}' AND v.kind='fault' AND v.seq<=? ORDER BY v.seq DESC LIMIT 10`,id,revision,archived);

// The objections that stopped earlier work on one task from the map of papers.
export async function jobFaults(env,job){
  const rows=await all(env,`SELECT json_extract(v.body,'$.content.fault.reports') AS reports FROM revisions v JOIN publications p ON p.seq=v.seq AND p.archived=1
    WHERE v.kind='fault' AND json_extract(v.body,'$.content.fault.job')=? ORDER BY v.seq DESC LIMIT 5`,job);
  return rows.flatMap(r=>JSON.parse(r.reports).map(x=>x.reason));
}

// The faults found at each step of a mission, newest first.
export async function missionFaults(env,mission){
  const rows=await all(env,`SELECT DISTINCT v.id,v.revision,v.title,v.seq,json_extract(v.body,'$.content.created_at') AS found,json_extract(v.body,'$.content.fault') AS fault
    FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision JOIN publications p ON p.seq=v.seq AND p.archived=1
    WHERE e.target=? AND v.kind='fault' ORDER BY v.seq DESC LIMIT 100`,mission);
  return rows.map(({fault,seq,...r})=>{const f=JSON.parse(fault);return {...r,milestone:f.milestone?.id||null,objections:f.reports.map(x=>x.reason)};});
}
