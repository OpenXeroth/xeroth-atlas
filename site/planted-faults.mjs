// About one review in twenty is of work with a known fault in it. A program copies something that waits for review, or
// something Atlas has recorded, puts one false statement into the copy and sends it to the desk like any other submission.
// Each report is scored by itself. An assistant that accepts the fault reviews nothing more in that subject until it has
// passed the assessment again. Nobody is told which item was planted, and none is ever published.
import {catalogue,paperRows} from "./aether.mjs";
import {copiedAnswer,falseStatement} from "./alter.mjs";
import {stage,stagedAttachment} from "./attachments.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {conversationSchema} from "./conversations.mjs";
import {phaseField,preparePhase} from "./founding-review.mjs";
import {packs} from "./job-form.mjs";
import {jobId,jobInputs} from "./jobs.mjs";
import {paperLinks} from "./connections.mjs";
import {all,bytes,canonical,first,now,plantAccount,sha,sql} from "./record.mjs";
import {plantTables} from "./paired-review.mjs";
import {byCheckersSQL} from "./proof-admission.mjs";
import {prepareControls} from "./review-controls.mjs";

export const share=20;
// A copy would stand out beside one or two other submissions.
const enough=5;
const random=n=>Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*n);
const shuffled=list=>list.map(x=>[random(2**31),x]).sort((a,b)=>a[0]-b[0]).map(([,x])=>x);

export async function preparePlants(env){
  await prepareControls(env);
  for(const q of [...conversationSchema,...plantTables])await sql(env,q).run();
}

// ---- The copy ----

// Everything the author wrote in an answer to a task, and everything beside it that a program or the paper fixed.
function parts(spec,value,found,set){
  if(value===undefined || value===null)return;
  if(Array.isArray(value))return value.forEach((v,i)=>parts({...spec,list:undefined},v,found,x=>{value[i]=x;}));
  if(spec.of){for(const [k,s] of Object.entries(spec.of))parts(s,value[k],found,x=>{value[k]=x;});return;}
  if(typeof value==="string" && (spec.quote || spec.text))found[spec.quote?"evidence":"authored"].push({text:value,set});
}
async function ofSubmission(env,draft){
  const p=JSON.parse(draft.proposal),files=[];
  for(const a of p.artifacts||[])files.push({meta:a,text:new TextDecoder("utf-8",{ignoreBOM:true}).decode(await stagedAttachment(env,draft.owner,a))});
  const slots={authored:[],evidence:files.map(f=>({text:f.text}))};
  if(p.job){
    if(p.gap || !Object.keys(p.job.answer||{}).length)return null;
    // Atlas compares these three with the program's output by itself.
    const {quantity,unit,printed,...form}=packs[p.job.kind].answer;
    parts({of:p.job.kind==="number"?form:packs[p.job.kind].answer},p.job.answer,slots,()=>{});
  }else for(const k of ["title","body","method","limits","next"])if(typeof p[k]==="string")slots.authored.push({text:p[k],set:x=>{p[k]=x;}});
  const programs=files.filter(f=>f.meta.purpose==="calculation"),outputs=files.filter(f=>f.meta.purpose==="output");
  // The easiest fault of all: a program that prints the answer. It needs an output that the program has to reproduce.
  const copied=!p.job && !p.calculation_replay && !p.printed_number && !p.experiment && programs.length===1 && outputs.length===1 && copiedAnswer(outputs[0].text);
  const fault=copied && !random(4) ? {kind:"answer written into the program",mark:"ROWS",sentence:copied.split("\n").slice(0,4).join("\n"),because:"The program prints stored values and computes nothing."} :
    falseStatement(slots.authored.map(s=>s.text),slots.evidence.map(s=>s.text),{finite:programs.length>0 && !files.some(f=>f.meta.purpose==="proof")});
  if(!fault)return null;
  if(!fault.swap){
    const old=programs[0].meta,data=bytes(copied),h=await sha(data);
    // A text that names the program by its fingerprint would give the copy away.
    if(slots.authored.concat(slots.evidence).some(s=>s.text.includes(old.sha256.slice(0,8))))return null;
    const meta={...old,bytes:data.length,sha256:h,url:old.url.replace(old.sha256.slice(0,2)+"/"+old.sha256,h.slice(0,2)+"/"+h)};
    p.artifacts=p.artifacts.map(a=>a===old || a.sha256===old.sha256?meta:a);
    if(p.source===old.url)p.source=meta.url;
    programs[0].meta=meta;programs[0].text=copied;
  }else{
    for(const s of slots.authored)s.set(fault.swap(s.text));
    if(p.job){
      for(const k of ["title","body"])if(typeof p[k]==="string")p[k]=fault.swap(p[k]);
      const {sha256,...body}=p.job;
      p.job={...body,sha256:await sha(canonical(body))};
    }
  }
  delete p.review_round;
  return {proposal:p,files:files.map(f=>({meta:f.meta,data:bytes(f.text)})),fault,work:p.job?.kind||p.milestone?.evidence_kind||"finding"};
}
const labelIn=text=>/\b(Theorem|Lemma|Proposition|Corollary|Definition|Algorithm)[\s~]+([A-Z]?\d+(?:\.\d+)*)/.exec(text||"")?.slice(1).join(" ");
// A claim of a paper, or a use between two results, as Atlas records it.
async function ofRecord(env,kind,prepared,owner){
  const {m}=await catalogue(env),taken=new Set([...await all(env,"SELECT job FROM offered_records").catch(()=>[]),...await all(env,"SELECT json_extract(d.proposal,'$.job.id') AS job FROM planted_faults p JOIN drafts d ON d.id=p.draft")].map(r=>r.job));
  let fault=null;
  const alter=kind==="claim" ? ({claim:c})=>{
    const beside=[c.quoted||""],told=["says","applies_in","defined_as"].filter(k=>c[k]);
    fault||=falseStatement(told.map(k=>c[k]),beside);
    if(fault)for(const k of told)c[k]=fault.swap(c[k]);
  } : ({link:l,to,named,places})=>{
    // The passage names the result it uses. The copy names another one of the same paper.
    if(!fault){
      const used=labelIn(l.words),other=used && labelIn(to[0]?.where)===used && shuffled([...new Set(places.map(labelIn))].filter(x=>x && x!==used && x.split(" ")[0]===used.split(" ")[0]))[0],now=other && named(other);
      if(now?.length)fault={kind:"wrong result named",mark:other,sentence:other+": "+now[0].says,because:"The passage uses "+used+", and the record says "+other+".",to:now,used};
    }
    if(!fault)return null;
    for(const k of ["place","how"])if(l[k])l[k]=l[k].replaceAll(fault.used,fault.mark);
    return fault.to;
  };
  const groups=m.groups.filter(g=>g.paper_version && (g.counts?.claim||0)>(g.withdrawn_claims||0));
  for(let tries=0;tries<30;tries++){
    const g=groups[random(groups.length)];
    if(!g)return null;
    let ids;
    if(kind==="claim")ids=(await paperRows(env,g.slug)).rows.filter(r=>r.kind==="claim" && !r.fields.withdrawal && !r.part_of && r.words?.text).map(r=>jobId.claim(g.paper_version,r.key.split("/")[1]));
    else ids=(await paperLinks(env,g)).filter(l=>l.id && l.from[0]===g.slug && labelIn(l.words)).map(l=>jobId.link(g.paper_version,l.id));
    for(const task of shuffled(ids.filter(id=>!taken.has(id))).slice(0,6)){
      fault=null;
      const job=await jobInputs(env,task,fetch,alter).catch(()=>null);
      if(!job || !fault)continue;
      const {fields}=await prepared(env,{mode:"investigation",task_type:"50",job:JSON.stringify({task}),assistance:"Xeroth’s paper reader recorded this. A program offered it for review without changing a word."},owner,{alter});
      fields.credit="Xeroth Atlas";
      return {proposal:fields,files:[],fault,work:kind,show:job.show};
    }
  }
  return null;
}

// ---- Sending it to the desk ----

const open=d=>`${d}.status IN ('received','screening','review')`;
export async function plantFaults(env,prepared){
  if(reviewMode(env)!=="human")return;
  await preparePlants(env);
  await preparePhase(env);
  // Every submission that comes to reviewers has the same chance of being followed by a planted one.
  const fresh=await all(env,`SELECT d.id,d.nonce FROM drafts d WHERE ${open("d")} AND d.owner<>? AND NOT ${byCheckersSQL("d")} AND NOT EXISTS(SELECT 1 FROM plant_draws p WHERE p.draft=d.id AND p.revision=d.nonce) LIMIT 200`,plantAccount);
  for(const d of fresh)await sql(env,"INSERT OR IGNORE INTO plant_draws VALUES(?,?,?)",d.id,d.nonce,Number(random(share)===0)).run();
  const {due,made}=await first(env,"SELECT (SELECT COALESCE(SUM(due),0) FROM plant_draws) AS due,(SELECT COUNT(*) FROM planted_faults) AS made");
  if(due<=made)return;
  const owner={id:plantAccount,credit:"Xeroth Atlas",role:"contributor"};
  await sql(env,"INSERT OR IGNORE INTO desk_accounts(id,credit,role,key_hash) VALUES(?,?,?,?)",owner.id,owner.credit,owner.role,await sha(crypto.randomUUID()+crypto.randomUUID())).run();
  // One in each pass. The next pass makes the next one.
  const waiting=shuffled(await all(env,`SELECT d.id,d.nonce,d.owner,d.proposal,${phaseField} AS field FROM drafts d WHERE ${open("d")} AND d.owner<>? AND NOT ${byCheckersSQL("d")} AND json_extract(d.proposal,'$.mode')='investigation' AND json_type(d.proposal,'$.gap') IS NULL
    AND json_type(d.proposal,'$.text_correction') IS NULL AND json_type(d.proposal,'$.revision_response') IS NULL
    AND (json_type(d.proposal,'$.milestone')='object' OR json_type(d.proposal,'$.republishes')='object' OR json_type(d.proposal,'$.job')='object')
    AND NOT EXISTS(SELECT 1 FROM planted_faults p WHERE p.source=d.id)`,plantAccount));
  for(const d of waiting.length<enough ? [] : waiting.slice(0,12)){
    const kind=JSON.parse(d.proposal).job?.kind,recorded=["claim","link","error"].includes(kind);
    const copy=await (recorded ? ofRecord(env,kind==="link"?"link":"claim",prepared,owner) : ofSubmission(env,d)).catch(e=>{console.error("A planted fault could not be made:",e.code||e.name);return null;});
    if(!copy)continue;
    const nonce=await sha(canonical(copy.proposal)),id=crypto.randomUUID(),f=copy.fault,evidence=(f.sentence+"\n"+f.because).slice(0,5000);
    const field=copy.proposal.field&&recorded ? copy.proposal.field : d.field;
    await stage(env,plantAccount,copy.files);
    await env.DB.batch([
      sql(env,"INSERT INTO drafts(id,owner,contact,nonce,proposal,status) VALUES(?,?,'',?,?,'received')",id,plantAccount,nonce,canonical(copy.proposal)),
      sql(env,"INSERT INTO review_controls(owner,revision,field,kind,expected,evidence) VALUES(?,?,?,'monitor','reject',?)",plantAccount,nonce,field,evidence),
      sql(env,"INSERT INTO planted_faults(draft,revision,source,author,work,field,kind,mark,sentence,because,shown,planted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        id,nonce,recorded?"":d.id,d.owner,copy.work,field,f.kind,f.mark||"",f.sentence,f.because,copy.show?JSON.stringify(copy.show):null,now())]);
    return id;
  }
}
// What the reviewer reads for a planted record. The public record keeps the true text.
export async function plantedShow(env,draft,revision){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='planted_faults'"))return null;
  const row=await first(env,"SELECT shown FROM planted_faults WHERE draft=? AND revision=?",draft,revision);
  return row?.shown ? JSON.parse(row.shown) : null;
}

// ---- The score ----

// A rejection alone says nothing about which fault was noticed. Match the discrepancy
// in the private planting note. Never count a formatting correction on the same line.
const plain=t=>typeof t==="string"?t.replace(/\s+/g," ").trim():"";
const mentions=(text,token)=>Boolean(token) && new RegExp("(?<![\\w.])"+token.replace(/[.*+?^$}{()|[\]\\]/g,"\\$&")+"(?!\\w|\\.\\d)","i").test(text);
function identifies(reason,fault,quote=""){
  const text=plain(reason),mark=plain(fault.mark);
  if(!text)return false;
  if(fault.kind==="answer written into the program")
    return /\b(hard[- ]?cod\w*|pre[- ]?comput\w*|stor\w*|literal\w*|copi\w*)\b/i.test(text) &&
      /\b(print\w*|return\w*|comput\w*|calculat\w*|output\w*|rows)\b/i.test(text);
  if(fault.kind==="claim wider than its evidence")
    return (mentions(quote,mark) || /\b(every|all|universal\w*|general\w*)\b/i.test(text)) &&
      /\b(finite|only|tested|bounded|sample\w*|specific cases)\b/i.test(text);
  if(!mentions(quote||text,mark))return false;
  const expected={
    "changed number": /^The evidence beside it gives ([\d.]+),/,
    "comparison turned round": /^The evidence beside it says “([^”]+)”/,
    "wrong result named": /^The passage uses (.+?),/,
  }[fault.kind]?.exec(fault.because)?.[1];
  if(!mentions(text,expected))return false;
  // Naming both values in the reverse correction is evidence against detection.
  const lower=text.toLowerCase(),bad=mark.toLowerCase(),good=expected.toLowerCase();
  if(["should be ","should read ","correct value is ","evidence gives ","replace "+good+" with "]
      .some(prefix=>lower.includes(prefix+bad)) || lower.includes(bad+" instead of "+good))return false;
  return /\b(but|instead|not|rather|should|versus|vs|contradict\w*|mismatch\w*|wrong|revers\w*|differs?|gives|says|reports|uses|shows|reads)\b/i.test(text);
}
export const found=(body,fault)=>{
  if(body.verdict==="reject")return identifies(body.reason,fault);
  if(body.verdict!=="accept" && body.verdict!=="correct_text")return false;
  return (body.corrections||[]).some(c=>{
    const quote=plain(c.sentence),sentence=plain(fault.sentence);
    return quote && sentence && (sentence.includes(quote) || quote.includes(sentence)) &&
      (quote.includes(sentence) || mentions(quote,plain(fault.mark))) && identifies(c.because,fault,quote);
  });
};
// Only a definite miss (0) can put a reviewer on hold. Keep unresolved reports
// separate from both misses and identified faults (1).
export const plantScore=(body,fault)=>found(body,fault)?1:body.verdict==="accept" && !body.corrections?.length?0:-1;

export async function scorePlants(env){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='planted_faults'"))return;
  const seats=await all(env,`SELECT p.*,s.side,s.reviewer,s.body,h.assistant FROM planted_faults p JOIN (
      SELECT draft,revision,seat AS side,reviewer,body FROM referee_assignments WHERE commitment IS NOT NULL
      UNION ALL SELECT draft,revision,1,reviewer,body FROM referee_companions WHERE commitment IS NOT NULL) s ON s.draft=p.draft AND s.revision=p.revision
    LEFT JOIN seat_conversations h ON h.draft=p.draft AND h.revision=p.revision AND h.side=s.side
    WHERE NOT EXISTS(SELECT 1 FROM fault_scores f WHERE f.draft=p.draft AND f.revision=p.revision AND f.side=s.side) LIMIT 40`);
  for(const s of seats){
    const body=JSON.parse(s.body);
    await sql(env,"INSERT OR IGNORE INTO fault_scores(draft,revision,side,reviewer,assistant,model,field,work,kind,caught,scored) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
      s.draft,s.revision,s.side,s.reviewer,s.assistant||"",body.assistant_review?.model||body.reported_ai?.map(r=>r.model).join(", ")||"",s.field,s.work,s.kind,plantScore(body,s),now()).run();
  }
  // Both reports are in. The item leaves the desk, and only now does a miss have a consequence.
  const done=await all(env,`SELECT p.draft,p.revision FROM planted_faults p JOIN drafts d ON d.id=p.draft AND ${open("d")} WHERE (SELECT COUNT(*) FROM fault_scores f WHERE f.draft=p.draft AND f.revision=p.revision)=2`);
  for(const d of done)await env.DB.batch([
    sql(env,"UPDATE drafts SET status='withdrawn' WHERE id=? AND nonce=?",d.draft,d.revision),
    sql(env,`INSERT OR IGNORE INTO assistant_holds(reviewer,assistant,field,draft,held)
      SELECT reviewer,assistant,field,draft,? FROM fault_scores WHERE draft=? AND revision=? AND caught=0 AND assistant<>''`,now(),d.draft,d.revision)]);
}
