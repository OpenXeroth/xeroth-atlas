// The answers to tasks from the map of papers that reviewers accepted, for the job that publishes the collections. It puts
// each answer beside the results it concerns. An answer in which a fault was confirmed later is left out, and its task
// is open again.
import gapReasons from "../schemas/gap-reasons-v1.json" with {type: "json"};
import {all, first, hex, insist} from "./record.mjs";

// How the record of a confirmed fault points to the published result it was found in.
export const foundIn="published result in which the fault was found";
export const standing=`p.archived=1 AND NOT EXISTS(SELECT 1 FROM relations e JOIN revisions w ON w.id=e.id AND w.revision=e.revision JOIN publications q ON q.seq=w.seq AND q.archived=1
  WHERE e.target=v.id AND e.consumed=v.revision AND ((w.kind='fault' AND e.role='${foundIn}') OR (w.kind='investigation' AND e.type='explores' AND json_type(w.body,'$.content.error_report')='object')))`;
// A mission's result that two reports accept and in which nobody has found a fault. Older results wait for their two reports.
export const foundation=`v.kind='investigation' AND json_type(v.body,'$.content.milestone')='object' AND json_type(v.body,'$.content.gap') IS NULL AND json_extract(v.status,'$.review') IN ('editorially_reviewed','self_reviewed','mechanically_checked') AND ${standing}`;
const answers=`FROM revisions v JOIN publications p ON p.seq=v.seq WHERE v.kind='investigation' AND json_type(v.body,'$.content.job')='object' AND ${standing}`;

// Every standing answer by its exact revision, and every reported error that two reviewers found to be wrong.
export async function acceptedWork(env){
  const faults=await all(env,`SELECT v.id,v.revision,json_extract(v.body,'$.content.created_at') AS at,json_extract(v.body,'$.content.fault') AS fault FROM revisions v JOIN publications p ON p.seq=v.seq AND p.archived=1
    WHERE v.kind='fault' AND json_extract(v.body,'$.content.fault.job') LIKE 'error:%' ORDER BY v.seq`);
  return {answers:(await all(env,`SELECT v.id,v.revision ${answers} ORDER BY v.seq`)).map(r=>[r.id,r.revision]),
    refuted:faults.map(({id,revision,at,fault})=>{const f=JSON.parse(fault);return {error:f.job.slice(6),record:{id,revision},day:at.slice(0,10),...(f.author_pair?{own:true}:{}),reasons:f.reports.map(r=>r.reason)};})};
}
// One answer as its public record holds it.
export async function acceptedAnswer(env,revision){
  insist(hex(revision),"Name an exact revision",400);
  const row=await first(env,`SELECT v.id,v.revision,v.status,v.body ${answers} AND v.revision=?`,revision);
  insist(row,"No accepted answer has this revision",404);
  const c=JSON.parse(row.body).content;
  return {id:row.id,revision,day:c.created_at.slice(0,10),...(JSON.parse(row.status).review==="self_reviewed"?{own:true}:{}),job:c.job,...(c.gap?{gap:{why:c.gap.reason,reason:gapReasons[c.gap.reason].label,evidence:c.gap.evidence,follow_up:c.gap.follow_up}}:{})};
}
