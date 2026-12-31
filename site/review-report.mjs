// What a report has to contain besides its verdict, and the outcome between accepting and rejecting.
import {all,canonical,demand,first,words} from "./record.mjs";
import {reviewSeats} from "./paired-review.mjs";
import {attachments,stagedAttachment} from "./attachments.mjs";
import {fieldLimits} from "./assisted-milestone.mjs";
import {probeLimit,probes} from "./report-parts.mjs";
import {answerTexts} from "./job-form.mjs";

export const hasProbes=d=>Object.keys(probes).some(k=>d[k]!==undefined);
export const readProbes=d=>Object.fromEntries(Object.keys(probes).map(k=>{
  demand(typeof d[k]==="string" && d[k].trim().length>=10,k+"_required",k,probeLimit);
  demand(d[k].length<=probeLimit,k+"_too_long",k,probeLimit);
  return [k,d[k].trim()];
}));

// The work can be right while a sentence beside it is wrong. The reviewer quotes that sentence, the author changes it
// and nothing else, and the change is checked on its own. The finding and its evidence are never open to this.
const fields={method:"Method",limits:"Limits",next_inference:"Next step"};
const sentenceLimit=1500,most=6;
const text=data=>new TextDecoder("utf-8",{ignoreBOM:true}).decode(data);
async function passages(env,owner,p,files=[]){
  // An answer to a task from the map is corrected in the answer. The other fields are written from it.
  if(p.job)return new Map([...answerTexts(p.job).texts].map(([k,text])=>[k,{label:k,text}]));
  const found=new Map(Object.entries(fields).filter(([k])=>typeof p[k]==="string").map(([k,label])=>[k,{label,text:p[k]}]));
  for(const [i,a] of (p.artifacts||[]).entries())if(a.purpose==="explanation")
    found.set("file "+(i+1),{label:"Attached file "+(i+1),text:text(files.find(f=>f.meta.sha256===a.sha256)?.data ?? await stagedAttachment(env,owner,a))});
  return found;
}
export async function readCorrections(env,draft,list){
  const p=JSON.parse(draft.proposal);
  demand(p.mode!=="mission" && typeof p.method==="string","correct_text_unavailable","verdict",null,409);
  demand(Array.isArray(list) && list.length>=1 && list.length<=most,"corrections_required","corrections",most);
  const held=await passages(env,draft.owner,p);
  return list.map(({sentence,because}={})=>{
    demand(typeof sentence==="string" && sentence.trim().length>=12 && sentence.length<=sentenceLimit,"sentence_required","corrections",sentenceLimit);
    demand(typeof because==="string" && because.trim().length>=12 && because.length<=sentenceLimit,"because_required","corrections",sentenceLimit);
    demand(p.job || ![p.title,p.body].some(t=>t?.includes(sentence)),"sentence_is_the_finding","corrections",null,409);
    const at=[...held].filter(([,x])=>x.text.includes(sentence));
    demand(at.length===1 && at[0][1].text.split(sentence).length===2,"sentence_not_found_once","corrections",null,409);
    return {place:at[0][0],sentence,because:because.trim()};
  });
}
// Every report that accepted the work, a senior ruling included.
const accepting=()=>`(SELECT draft,revision,seat,body FROM ${reviewSeats} WHERE commitment IS NOT NULL AND json_extract(body,'$.verdict')='accept'
  UNION ALL SELECT draft,revision,2,body FROM senior_reviews WHERE commitment IS NOT NULL AND json_extract(body,'$.verdict')='accept')`;
const of=d=>`draft=${d}.id AND revision=${d}.nonce`;
// The work stands (two matching reports, or a ruling after a split) and one of the reports behind it asks for a sentence to be corrected first.
export const textReturn=d=>`((SELECT COUNT(commitment) FROM ${reviewSeats} WHERE ${of(d)})=2 AND (SELECT COUNT(*) FROM ${accepting()} WHERE ${of(d)})=2
  AND EXISTS(SELECT 1 FROM ${accepting()} WHERE ${of(d)} AND json_array_length(body,'$.corrections')>0))`;
export const correctionGate=()=>`CREATE TRIGGER IF NOT EXISTS sentence_correction_gate_v1 BEFORE UPDATE OF status ON drafts
  WHEN NEW.status='accepted' AND OLD.status<>'accepted' AND ${textReturn("OLD")}
  BEGIN SELECT RAISE(ABORT,'A reviewer asked for a sentence to be corrected first'); END`;
// The sentences to correct, when they are all that stands between this version and publication.
export async function askedCorrections(env,id,revision){
  const tables=await all(env,"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('referee_assignments','referee_companions','senior_reviews')");
  if(tables.length<3 || !await first(env,`SELECT 1 FROM (SELECT ? AS id,? AS nonce) d WHERE ${textReturn("d")}`,id,revision))return [];
  const rows=await all(env,`SELECT body FROM ${accepting()} WHERE draft=? AND revision=? ORDER BY seat`,id,revision);
  return rows.flatMap(r=>JSON.parse(r.body).corrections||[]);
}
const place=p=>fields[p]||(p.startsWith("answer")?p:"Attached "+p);
export const correctionRequest=list=>["Both reports accept the work. Correct the quoted sentences before it is published. Change only these sentences: Atlas compares the two versions, and the correction is then checked on its own. "+(list.some(c=>c.place.startsWith("answer"))?"Send the complete corrected answer with revise, and copy every other text exactly. A number in brackets counts the entries of a list from 1. ":"A connected assistant can send each new sentence alone, with correct_sentences, or with revise and corrected_sentences, and Atlas says so where a work needs more. ")+"To change anything else, send full_review yes, and two full reviews follow.",
  ...list.map((c,i)=>(i+1)+". In "+place(c.place)+": “"+c.sentence+"”\nObjection: "+c.because)].join("\n\n");

// The parts of a text outside the quoted sentences, in order. Sentences that overlap, or stand side by side, are one passage.
function outside(old,sentences){
  const spans=sentences.map(s=>[old.indexOf(s),old.indexOf(s)+s.length]).sort((a,b)=>a[0]-b[0]),merged=[];
  for(const [from,to] of spans){
    const last=merged.at(-1);
    if(last && !old.slice(last[1],from).trim())last[1]=Math.max(last[1],to);else merged.push([from,to]);
  }
  return {merged,kept:[0,...merged.map(m=>m[1])].map((from,i)=>old.slice(from,merged[i]?.[0]))};
}
function replaced(old,now,sentences){
  const {merged,kept}=outside(old,sentences),changes=[];
  if(!now.startsWith(kept[0]))return null;
  let at=kept[0].length;
  for(const [i,[from,to]] of merged.entries()){
    const next=kept[i+1],last=i===merged.length-1;
    const until=last ? now.length-next.length : now.indexOf(next,at);
    if(until<at || (last && !now.endsWith(next)))return null;
    changes.push({before:old.slice(from,to),after:now.slice(at,until)});
    at=until+next.length;
  }
  return changes;
}
// Where the last or the first sentence of a field is removed, the space beside it goes too.
function replacedInField(old,now,sentences){
  const {kept}=outside(old,sentences),tail=kept.at(-1)===""?/\s*$/.exec(kept.at(-2))[0]:"",head=kept[0]===""?/^\s*/.exec(kept[1])[0]:"";
  return replaced(old,now,sentences)||replaced(old,now+tail,sentences)||replaced(old,head+now,sentences)||replaced(old,head+now+tail,sentences);
}
const free=["method","limits","next_inference","artifacts","assistance","author_models","reported_ai","revision_response","sources_opened","text_correction"];
const rest=p=>p.job ? canonical({target:p.target,field:p.field,id:p.job.id,inputs:p.job.inputs_sha256,answer:answerTexts(p.job).closed}) :
  canonical(Object.fromEntries(Object.entries(p).filter(([k])=>!free.includes(k))));
// The version that Atlas holds with the quoted sentences replaced and everything else as it stands, so that its author need not send
// the whole work again.
export async function withCorrectedSentences(env,owner,was,list,asked){
  const p=JSON.parse(was);
  demand(asked.length,"no_quoted_sentence","corrected_sentences",null,409);
  demand(!p.job,"complete_answer_required","corrected_sentences",null,409);
  demand(Array.isArray(list) && list.every(x=>typeof x?.sentence==="string" && typeof x.correction==="string"),"corrected_sentences_invalid","corrected_sentences",null);
  for(const k of ["revision_response","text_correction"])delete p[k];
  const files=[],old=[],rest={...p};
  // The list of declared models is no second place of a sentence.
  delete rest.reported_ai;delete rest.author_models;
  for(const [key,{text:before}] of await passages(env,owner,p)){
    const sentences=new Set(asked.filter(c=>c.place===key).map(c=>c.sentence));
    if(!sentences.size)continue;
    let now=before;
    old.push(...sentences);
    for(const sentence of sentences){
      const given=list.filter(x=>x.sentence===sentence),parts=now.split(sentence);
      demand(given.length===1,"quoted_sentence_missing","corrected_sentences",null);
      // Where two quoted sentences overlap, one correction can take the other with it.
      demand(parts.length===2,"quoted_sentences_overlap","corrected_sentences",null,409);
      now=parts.join(given[0].correction);
    }
    if(fields[key]){const name=key==="next_inference"?"next":key;words(now,fields[key],fieldLimits[name],name);p[key]=now.trim();delete rest[key];continue;}
    demand(now.trim(),"explanation_empty","corrected_sentences",null);
    const [file]=await attachments({attachment1_purpose:"explanation",attachment1_text:now}),at=Number(key.slice(5))-1;
    old.push(p.artifacts[at].sha256);
    files.push(file);p.artifacts=p.artifacts.with(at,file.meta);rest.artifacts=p.artifacts;
  }
  demand(list.every(x=>asked.some(c=>c.sentence===x.sentence)),"only_quoted_sentences_may_change","corrected_sentences",null,409);
  // Some kinds of work keep a sentence or the fingerprint of a file a second time, such as the protocol of an experiment.
  const held=canonical(rest);
  demand(!old.some(x=>held.includes(canonical(x).slice(1,-1))),"complete_work_required","corrected_sentences",null,409);
  return {fields:p,files};
}
// What changed between the two versions, or a refusal that names the first place where more than a quoted sentence did.
export async function quotedChanges(env,owner,old,now,files,asked){
  const refuse=where=>demand(false,"only_quoted_sentences_may_change",where,null,409);
  if(rest(old)!==rest(now))refuse("finding");
  const [before,after]=[await passages(env,owner,old),await passages(env,owner,now,files)];
  const fixed=a=>a.purpose==="explanation"?a.purpose:a.purpose+" "+a.sha256;
  if(canonical((old.artifacts||[]).map(fixed))!==canonical((now.artifacts||[]).map(fixed)))refuse("attachments");
  const changes=[];
  for(const [key,{text:was}] of before){
    const quoted=asked.filter(c=>c.place===key),is=after.get(key)?.text;
    if(is===undefined || !quoted.length && is!==was)refuse(key);
    if(!quoted.length)continue;
    const found=(fields[key]?replacedInField:replaced)(was,is,quoted.map(c=>c.sentence));
    if(!found || found.some(c=>c.before===c.after || c.after.length>10000))refuse(key);
    changes.push(...found.map(c=>({place:key,...c,because:quoted.filter(q=>c.before.includes(q.sentence)).map(q=>q.because).join("\n")})));
  }
  return changes;
}
// Every sentence that was corrected in this round and the ones before it, with who corrected it where that was named.
export const correctionsMade=c=>c ? [...(c.earlier||[]),...c.changes.map(x=>({...x,...(c.by?{corrected_by:c.by}:{})}))] : [];
export const correctionNote=c=>["TEXT CORRECTION","Two reports accepted the previous version, apart from the sentences below. Atlas compared the two versions, and nothing else has changed. Check that each new sentence is true and that nothing else in the work rested on the old one.",
  ...c.changes.map(x=>"In "+place(x.place)+"\nWas: "+x.before+"\nObjection: "+x.because+"\nNow: "+(x.after.trim()||"(removed)"))].join("\n\n");
