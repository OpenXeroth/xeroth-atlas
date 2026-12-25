// Work that a reader let through and whose fault is known now, in the form of the private set of known cases. The next version
// of the instructions has to find every one of them. Only the owner reads this list.
import {stagedAttachment} from "./attachments.mjs";
import {jobInputs} from "./jobs.mjs";
import {plantedShow} from "./planted-faults.mjs";
import {all} from "./record.mjs";

const sources={
  planted:{needs:["planted_faults","fault_scores"],why:"A reviewer accepted a planted fault",query:`SELECT d.id,d.nonce,d.owner,d.proposal,p.field,p.planted AS at,p.kind,p.mark,p.sentence,p.because,
      (SELECT json_group_array(DISTINCT CASE f.model WHEN '' THEN f.assistant ELSE f.model END) FROM fault_scores f WHERE f.draft=p.draft AND f.revision=p.revision AND f.caught=0) AS missed_by
    FROM planted_faults p JOIN drafts d ON d.id=p.draft AND d.nonce=p.revision AND d.status='withdrawn'
    WHERE EXISTS(SELECT 1 FROM fault_scores f WHERE f.draft=p.draft AND f.revision=p.revision AND f.caught=0)`},
  // Two reviewers found it wrong after Atlas had recorded it: a reading, a link between results, or a result published before review.
  recorded:{needs:["confirmed_faults"],why:"Reviewers found a fault in something Atlas had recorded",query:`SELECT d.id,d.nonce,d.owner,d.proposal,json_extract(v.body,'$.content.field') AS field,json_extract(v.body,'$.content.created_at') AS at,json_extract(v.body,'$.content.body') AS because
    FROM confirmed_faults f JOIN drafts d ON d.id=f.draft AND d.nonce=f.revision JOIN publications p ON p.id=f.publication JOIN revisions v ON v.seq=p.seq AND v.kind='fault'
    WHERE json_type(d.proposal,'$.republishes')='object' OR json_extract(d.proposal,'$.job.kind') IN ('claim','link')`},
  challenged:{needs:["upheld_scientific_challenges"],why:"A challenge to an accepted result was upheld",query:`SELECT d.id,d.nonce,d.owner,d.proposal,json_extract(e.body,'$.content.field') AS field,json_extract(e.body,'$.content.created_at') AS at,json_extract(e.body,'$.content.body') AS because
    FROM upheld_scientific_challenges u JOIN revisions r ON r.id=u.source AND r.revision=u.revision JOIN publications p ON p.seq=r.seq JOIN drafts d ON d.publication=p.id
      JOIN publications q ON q.id=u.publication JOIN revisions e ON e.seq=q.seq AND e.kind='investigation'`},
};
// The review tools hand over how they write a packet. They load the owner's pages, so this file cannot load them.
let packet=null;
export const writePacketsWith=write=>{packet=write;};
// What the reviewer was shown. A task is kept without the text of its instructions, which are added when a case is read again.
// Its program and files go with it, because the fault may show only there.
async function shown(env,row,p){
  if(p.job){
    const {inputs,sha256,...job}=p.job,show=await plantedShow(env,row.id,row.nonce) || (await jobInputs(env,job.id)).show,attached=[];
    for(const a of p.artifacts||[])attached.push({purpose:a.purpose,media_type:a.media_type,text:new TextDecoder("utf-8",{ignoreBOM:true}).decode(await stagedAttachment(env,row.owner,a))});
    return {title:p.title,...(p.body?{learned:p.body}:{}),job,show,...(attached.length?{attached}:{})};
  }
  return {given:await packet(env,row,p)};
}
export async function knownFailures(env){
  const tables=new Set((await all(env,"SELECT name FROM sqlite_master WHERE type='table'")).map(t=>t.name)),list=[];
  for(const [source,{needs,why,query}] of Object.entries(sources)){
    if(!needs.every(t=>tables.has(t)))continue;
    for(const r of await all(env,query)){
      const p=JSON.parse(r.proposal),given=await shown(env,r,p).catch(()=>null);
      if(given)list.push({id:source+"-"+r.nonce.slice(0,12),set:p.job?.kind||"review",field:r.field||p.field||"",source,why,found:r.at,...(r.missed_by?{missed_by:JSON.parse(r.missed_by)}:{}),
        fault:{...(r.kind?{kind:r.kind}:{}),...(r.mark?{mark:r.mark}:{}),...(r.sentence?{sentence:r.sentence}:{}),because:r.because},...given});
    }
  }
  return list.sort((a,b)=>b.found.localeCompare(a.found));
}
