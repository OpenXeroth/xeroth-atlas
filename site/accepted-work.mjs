// The answers to tasks from the map of papers that reviewers accepted, for the job that publishes the collections. It puts
// each answer beside the results it concerns. An answer in which a fault was confirmed later is left out, and its task
// is open again.
import gapReasons from "../schemas/gap-reasons-v1.json" with {type: "json"};
import {aetherRecord,catalogue,fieldsOf} from "./aether.mjs";
import {correspondence} from "./author-letters.mjs";
import {all, first, hex, inPaper, insist} from "./record.mjs";

// How the record of a confirmed fault points to the published result it was found in.
export const foundIn="published result in which the fault was found";
// What takes an accepted result out of use: a fault that reviewers found in it, a confirmed report of an error in it, or an
// accepted answer that it does not survive an error in something it relied on.
const damage=`FROM relations e JOIN revisions w ON w.id=e.id AND w.revision=e.revision JOIN publications q ON q.seq=w.seq AND q.archived=1
  WHERE ((w.kind='fault' AND e.role='${foundIn}') OR (w.kind='investigation' AND e.type='explores' AND (json_type(w.body,'$.content.error_report')='object'
    OR (json_extract(w.body,'$.content.job.kind')='still' AND json_extract(w.body,'$.content.job.answer.verdict') IN ('falls','stands in part')))))`;
export const brokenRevisions=`SELECT e.target AS id,e.consumed AS revision ${damage}`;
export const brokenBy=`SELECT w.id,w.revision ${damage} AND e.target=? AND e.consumed=? ORDER BY w.seq`;
export const broken=(id,revision)=>`EXISTS(SELECT 1 FROM (${brokenRevisions}) damaged WHERE damaged.id=${id} AND damaged.revision=${revision})`;
export const standing=`p.archived=1 AND NOT ${broken("v.id","v.revision")}`;
// A mission's result that two reports accept and in which nobody has found a fault. Older results wait for their two reports.
export const foundation=`v.kind='investigation' AND json_type(v.body,'$.content.milestone')='object' AND json_type(v.body,'$.content.gap') IS NULL AND json_extract(v.status,'$.review') IN ('editorially_reviewed','self_reviewed','mechanically_checked') AND ${standing}`;
const answers=`FROM revisions v JOIN publications p ON p.seq=v.seq WHERE v.kind='investigation' AND json_type(v.body,'$.content.job')='object' AND ${standing}`;

// Whether two sealed reports on a submission came to different verdicts.
export const seats="(SELECT draft,revision,body,commitment FROM referee_assignments UNION ALL SELECT draft,revision,body,commitment FROM referee_companions)";
export const splitOn=d=>`(SELECT COUNT(DISTINCT json_extract(s.body,'$.verdict')) FROM ${seats} s WHERE s.draft=${d}.id AND s.revision=${d}.nonce AND s.commitment IS NOT NULL)>1`;
// How many pairs have disagreed about a recorded job.
export const splitRounds=job=>`(SELECT COUNT(*) FROM offered_records k JOIN drafts q ON q.id=k.draft WHERE k.job=${job} AND q.status='withdrawn' AND ${splitOn("q")})`;
// What reviewers disagree about, with the number of pairs that have read it. The last pair that finished counts.
async function disputes(env){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='offered_records'"))return [];
  return (await all(env,`SELECT o.job,${splitRounds("o.job")} AS round FROM offered_records o JOIN drafts d ON d.id=o.draft WHERE d.status='withdrawn' AND ${splitOn("d")}
    AND NOT EXISTS(SELECT 1 FROM offered_records n JOIN drafts e ON e.id=n.draft WHERE n.job=o.job AND n.round>o.round AND (e.status IN ('accepted','closed') OR e.status='withdrawn' AND ${splitOn("e")})) ORDER BY o.job`)).map(r=>[r.job,r.round]);
}

// The disputed words field by field, as whole words. A record of a paper is shown as its fields, each after its name. The same words
// can stand in another field, and "was 10" also begins "was 100" and "was 10 %". The whole field goes with them: while it stands as it
// was, so do they.
export function disputedParts(quote,fields){
  const text=fields.map(([,name,words])=>name+words).join("\n\n"),at=text.indexOf(quote),parts=[];
  if(!quote.trim() || at<0)return null;
  let from=0;
  for(const [field,name,words] of fields){
    from+=name.length;
    let start=Math.max(at-from,0),end=Math.min(at+quote.length-from,words.length);
    from+=words.length+2;
    if(end<=start || !words.slice(start,end).trim())continue;
    while(start<end && /\s/.test(words[start]))start++;
    while(/\s/.test(words[end-1]))end--;
    // The word before and the word after belong to it where a number goes on: 10 000 and 10 %.
    for(let moved=true;moved;){
      moved=false;
      while(start && /\S/.test(words[start-1]))start--;
      while(end<words.length && /\S/.test(words[end]))end++;
      let before=start,after=end;
      while(before && /\s/.test(words[before-1]))before--;
      while(after<words.length && /\s/.test(words[after]))after++;
      if(before && before<start && /[0-9]/.test(words[before-1]) && /^[0-9]{3}(?![0-9])/.test(words.slice(start,start+4))){start=before-1;moved=true;}
      if(after>end && /[0-9]/.test(words[end-1]) && /^(?:[0-9]{3}(?![0-9])|\\?%)/.test(words.slice(after,after+4))){end=after+1;moved=true;}
    }
    parts.push({field,words:words.slice(start,end),text:words});
  }
  return parts;
}
async function disputed(env,report,body,cat){
  const record=report.field==="body" ? (await aetherRecord(env,report.target.id,report.target.revision,cat))?.record : null,fields=record && fieldsOf(record);
  const parts=fields && record.content.body===body ? disputedParts(report.quote,fields) : null;
  return parts ? {parts} : {};
}
// The accepted reports of an error, sent on the ordinary form, in what Atlas read from a paper or in an error it reported. A
// report from before the form asked who is wrong is left out: neither its author nor its reviewers were asked. One that was
// found wrong later counts no more, and what it replaced stays known, because a later report can have replaced it in turn.
async function reported(env){
  const rows=await all(env,`SELECT v.id,v.revision,v.status,v.body,w.body AS target,${broken("v.id","v.revision")} AS fallen FROM revisions v JOIN publications p ON p.seq=v.seq AND p.archived=1
    JOIN revisions w ON w.id=json_extract(v.body,'$.content.error_report.target.id') AND w.revision=json_extract(v.body,'$.content.error_report.target.revision')
    WHERE v.kind='investigation' AND json_extract(v.body,'$.content.error_report.about') IN ('paper','atlas') ORDER BY v.seq`);
  const cat=rows.length ? await catalogue(env) : null;
  return (await Promise.all(rows.map(async row=>{
    const c=JSON.parse(row.body).content,e=c.error_report,target=JSON.parse(row.target).content,at=inPaper(target);
    return !at ? [] : [{...at,record:{id:row.id,revision:row.revision},day:c.created_at.slice(0,10),...(JSON.parse(row.status).review==="self_reviewed"?{own:true}:{}),...(row.fallen?{fallen:true}:{}),
      about:e.about,...(e.about==="paper"?{effect:e.effect,place:/^location: (.*)$/m.exec(target.body)?.[1]||""}:{}),...(e.replaces?{replaces:e.replaces}:{}),title:c.title,finding:c.body,quote:e.quote,...await disputed(env,e,target.body,cat),version:target.version,argument:e.argument}];
  }))).flat();
}

// Every standing answer by its exact revision, everything Atlas had recorded that two reviewers found to be wrong, what
// reviewers disagree about, and what the authors were told of each error and replied.
export async function acceptedWork(env){
  const faults=await all(env,`SELECT v.id,v.revision,json_extract(v.body,'$.content.created_at') AS at,json_extract(v.body,'$.content.fault') AS fault FROM revisions v JOIN publications p ON p.seq=v.seq AND p.archived=1
    WHERE v.kind='fault' AND (json_extract(v.body,'$.content.fault.job') LIKE 'error:%' OR json_extract(v.body,'$.content.fault.job') LIKE 'claim:%' OR json_extract(v.body,'$.content.fault.job') LIKE 'link:%') ORDER BY v.seq`);
  const reports=await reported(env);
  return {reports:reports.filter(r=>r.about==="paper"),answers:(await all(env,`SELECT v.id,v.revision ${answers} ORDER BY v.seq`)).map(r=>[r.id,r.revision]),
    refuted:faults.map(({id,revision,at,fault})=>{const f=JSON.parse(fault);return {job:f.job,record:{id,revision},day:at.slice(0,10),...(f.author_pair?{own:true}:{}),reasons:f.reports.map(r=>r.reason)};}).concat(reports.filter(r=>r.about==="atlas" && !r.fallen).map(r=>
      ({job:r.key.startsWith("errors/") ? "error:"+r.key.slice(7) : "claim:"+r.paper+":"+r.key.slice(7),record:r.record,day:r.day,...(r.own?{own:true}:{}),quote:r.quote,...(r.parts?{parts:r.parts}:{}),version:r.version,reasons:[r.title]}))),
    disputed:await disputes(env),letters:Object.fromEntries([...await correspondence(env)].filter(([id])=>/^[MJ]-/.test(id)))};
}
// One answer as its public record holds it.
export async function acceptedAnswer(env,revision){
  insist(hex(revision),"Name an exact revision",400);
  const row=await first(env,`SELECT v.id,v.revision,v.status,v.body ${answers} AND v.revision=?`,revision);
  insist(row,"No accepted answer has this revision",404);
  const c=JSON.parse(row.body).content;
  return {id:row.id,revision,day:c.created_at.slice(0,10),...(JSON.parse(row.status).review==="self_reviewed"?{own:true}:{}),job:c.job,...(c.gap?{gap:{why:c.gap.reason,reason:gapReasons[c.gap.reason].label,evidence:c.gap.evidence,follow_up:c.gap.follow_up}}:{})};
}
