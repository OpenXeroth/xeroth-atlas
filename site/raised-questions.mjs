// The questions that the map raises. Each one starts from something Atlas has recorded and is too large for a single task,
// so it needs a mission. Atlas's scout looks into them, and anybody can propose a mission on one.
import {openQuestionSource} from "./aether.mjs";
import {paperText} from "./atlas-copy.mjs";
import {linksOf, paperLinks, wholeMap} from "./connections.mjs";
import {fieldName} from "./fields.mjs";
import {slugOf} from "./findings.mjs";
import {published} from "./job-queue.mjs";
import {claim, claimLines, correctionOf, errorLines, held, recordsOf, reported} from "./jobs.mjs";
import {all, demand, first, insist} from "./record.mjs";
import {paperField} from "./referee-fields.mjs";
import {versionedPaper} from "./source-authority.mjs";
import {esc, heading, link, page, url} from "./views.mjs";

const CONDITIONS={exact:"something known, measured or solved exactly",uniform:"something that is the same everywhere or at all times",independent:"independent data",gaussian:"a Gaussian distribution",
  infinite:"an unlimited amount of something",linear:"a linear model"};
const one=(n,s)=>n+" "+s+(n===1?"":"s"),verb=(n,s)=>s+(n===1?"s":"");
export const RAISED={
  open:{title:"What do the authors leave open?",why:"The authors of a paper ask these themselves. Atlas knows no later answer.",
    ask:q=>"The authors of “"+q.title+"” leave this open: "+q.asks},
  stands:{title:"Which results still hold?",why:"An error is reported in one result, and others rest on it.",
    ask:q=>"An error is reported in "+q.result+" of “"+q.title+"”, and "+one(q.rests,"recorded result")+" "+verb(q.rests,"rest")+" on it. Which of them still hold?"},
  software:{title:"Has a wrong rule reached software?",why:"An error is reported in a rule that a program could have copied.",
    ask:q=>"An error is reported in "+q.result+" of “"+q.title+"”. Has the printed rule reached the software that people use, and what does it change there?"},
  departure:{title:"What does a small departure cost?",why:"The recorded conditions of some results ask for something that is met only nearly. A program found them by their words.",
    ask:q=>"The recorded conditions of "+one(q.needed,"result")+" of “"+q.title+"” ask for "+CONDITIONS[q.condition]+". In practice that holds only nearly. How much error does a small departure cause?"},
  strongest:{title:"What is the strongest true version?",why:"An error is reported in a theorem, and nobody has recorded a corrected statement.",
    ask:q=>"An error is reported in "+q.result+" of “"+q.title+"”. What is the strongest true version?"},
};
export const raisedKinds=Object.keys(RAISED);
const idOf={open:e=>["open",e.paper,e.record],stands:e=>["stands",e.error],software:e=>["software",e.error],departure:e=>["departure",e.paper,e.condition],strongest:e=>["strongest",e.paper,e.result.replace(/\s+/g,"-")]};

// Older proposals copied the starting record's source but did not name the map question.
async function originOf(env,{cat,groups,jobs},relations,sources){
  const starts=relations.filter(r=>r.type==="explores" && r.role==="record the mission starts from");
  if(starts.length!==1 || sources.length!==1)return;
  const [source]=sources,[,slug,record]=/^(?:aether2\/records\/)?([^/]+)\/claims\/(q\d+)(?:\.txt)?$/.exec(source.locator)||[];
  const g=groups.get(slug);
  if(!g || g.family!=="Papers" || !versionedPaper.test(g.paper_version) || slugOf(g.paper_version)!==slug)return;
  const matches=(jobs.questions?.open||[]).filter(e=>e.paper===g.paper_version && e.record===record);
  if(matches.length!==1)return;
  const claim=await openQuestionSource(env,cat,g,"claims/"+record);
  if(!claim || claim.id!==starts[0].id || claim.revision!==starts[0].revision)return;
  const [ref]=claim.content.sources;
  if(ref.locator!==source.locator || ref.version!==source.version || ref.url!==source.url)return;
  return {question:idOf.open(matches[0]).join(":"),derived_from:{id:claim.id,revision:claim.revision}};
}

// The missions that began from a question of the map, with where each stands.
async function missionsOn(env,map){
  const found=new Map();
  for(const {question,relations,sources,...m} of env.DB ? await all(env,`SELECT json_extract(v.body,'$.content.mission.raised_by.question') AS question,v.id,v.title,json_extract(v.status,'$.question_disposition') AS state,
    json_extract(v.body,'$.content.relations') AS relations,json_extract(v.body,'$.content.sources') AS sources
    FROM heads h JOIN revisions v ON v.id=h.id AND v.revision=h.revision JOIN publications p ON p.seq=v.seq AND p.archived=1 WHERE v.kind='question' AND json_type(v.body,'$.content.mission')='object' ORDER BY v.seq`) : []){
    const origin=question?null:await originOf(env,map,JSON.parse(relations||"[]"),JSON.parse(sources||"[]"));
    const id=question||origin?.question;
    if(id)found.set(id,[...(found.get(id)||[]),origin?{...m,derived_from:origin.derived_from}:m]);
  }
  return found;
}
// The questions on which a proposed mission waits for its reviews, or for its author's correction.
async function proposedOn(env){
  if(!env.DB || !await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='drafts'"))return new Set();
  return new Set((await all(env,"SELECT DISTINCT json_extract(proposal,'$.raised_by.question') AS question FROM drafts WHERE status IN ('received','screening','review','revision requested') AND json_extract(proposal,'$.mode')='mission' AND json_type(proposal,'$.raised_by')='object'")).map(r=>r.question));
}
// Every question that is open on the map, the most depended on first. subject keeps those whose paper or field holds all of its words.
export async function raised(env,{kind,subject,paper}={}){
  const map=await published(env),{groups,jobs}=map,missions=await missionsOn(env,map),waiting=await proposedOn(env),words=String(subject||"").toLowerCase().split(/\s+/).filter(Boolean),only=paper && slugOf(paper.replace(/^arXiv:/i,""));
  return (kind?[kind]:raisedKinds).flatMap(k=>(jobs.questions?.[k]||[]).map(e=>{
    const g=groups.get(slugOf(e.paper)),id=idOf[k](e).join(":"),q={id,kind:k,paper:e.paper,title:paperText(g?.title)||e.paper,...(k==="open"?{asks:paperText(e.asks),place:e.place}:e.result?{result:e.result}:{condition:e.condition,needed:e.of}),
      ...(k==="departure" || k==="open"?{}:{rests:e.weight}),...(e.confirmed?{confirmed:true}:{}),field:fieldName(g?.category),subject:paperField(g?.category)};
    return {...q,question:RAISED[k].ask(q),missions:missions.get(id)||[],...(waiting.has(id)?{proposed:"A proposed mission on this question waits for its reviews or a correction."}:{}),entry:e};
  })).filter(q=>(!only || slugOf(q.paper)===only) && words.every(w=>[q.title,q.field,q.subject,q.paper].join(" ").toLowerCase().includes(w)));
}

// ---- What Atlas holds on one question ----

// Each paper is opened once, however many of its results a question names.
function opener(env){
  const kept=new Map();
  return version=>kept.get(version) || kept.set(version,held(env,version).then(async a=>({...a,links:await paperLinks(env,a.group)}))).get(version);
}
const tied=(a,ids)=>a.rows.filter(r=>r.kind==="claim" && !r.fields.withdrawal && !r.part_of && (r.errors||[]).some(e=>ids.includes(e.key.split("/")[1]) && e.basis!=="number"));
const onIt=(a,map,rows)=>linksOf(a.links,map,a.group.slug,rows.map(r=>r.key),"in").filter(l=>l.rests);
const named=(map,l)=>"- "+(l.result||l.place||l.key?.split("/")[1]||"A result")+" of "+(map?.titles.get(l.paper)?.paper_version||l.paper)+(l.title?": "+l.title:"");
const material={
  async open(e,{open,add}){
    const a=await open(e.paper),row=a.rows.find(r=>r.key==="claims/"+e.record);
    add(a,row?[row]:[]);
    return ["WHERE THE AUTHORS ASK IT: "+e.place+" of "+a.title+", arXiv "+e.paper,...(row?.words?["THEIR WORDS"+(row.words.whole?"":", one sentence of them")+": “"+row.words.text+"”"]:[]),
      "","Look first for a later paper that answers it. A mission on it asks the whole question. A narrower case can be a step of it."];
  },
  async stands(e,{env,open,map,add}){
    const a=await open(e.paper),failed=tied(a,[e.error]),keys=failed.map(r=>r.key),lines=[];
    add(a,failed);
    for(const [version,label] of e.rests){
      const b=await open(version),rows=recordsOf(b.rows,label);
      if(!rows.length)continue;
      add(b,rows);
      const uses=linksOf(b.links,map,b.group.slug,rows.map(r=>r.key),"out").filter(l=>l.paper===a.group.slug && keys.includes(l.key));
      lines.push("",label+" of "+version,...rows.flatMap(r=>claimLines(claim(r))),...uses.flatMap(l=>[...(l.how?["  How it uses the result: "+paperText(l.how)]:[]),...(l.passages||[]).slice(0,2).map(p=>"  The paper says: “"+p+"”")]));
    }
    return ["THE RESULT: "+e.result+" of "+a.title+", arXiv "+e.paper,...failed.flatMap(r=>claimLines(claim(r))),"","WHAT WAS FOUND WRONG",...errorLines(await correctionOf(env,await reported(env,e.error))),"","THE RESULTS THAT REST ON IT",...lines];
  },
  async software(e,{env,open,map,add}){
    const a=await open(e.paper),rows=tied(a,[e.error]),uses=rows.length?onIt(a,map,rows):[];
    add(a,rows);
    return ["THE RULE: "+e.result+" of "+a.title+", arXiv "+e.paper,...rows.flatMap(r=>claimLines(claim(r))),"","WHAT WAS FOUND WRONG",...errorLines(await correctionOf(env,await reported(env,e.error))),
      ...(uses.length?["","RESULTS ON ATLAS THAT REST ON IT",...uses.map(l=>named(map,l))]:[])];
  },
  async departure(e,{open,add}){
    const a=await open(e.paper),lines=[];
    for(const [label,weight,said] of e.needed){
      const rows=recordsOf(a.rows,label);
      add(a,rows);
      lines.push("",label+(weight?" ("+one(weight,"recorded result")+" "+verb(weight,"rest")+" on it)":""),...rows.flatMap(r=>claimLines(claim(r))),"  Where the condition stands: "+said.join(" "));
    }
    return ["PAPER: "+a.title+", arXiv "+e.paper,"THE CONDITION: the recorded conditions ask for "+CONDITIONS[e.condition]+". A program found them by their words. Check first that the paper needs it.","","RESULTS THAT NEED IT"+(e.of>e.needed.length?" ("+e.needed.length+" of "+e.of+")":""),...lines];
  },
  async strongest(e,{env,open,map,add}){
    const a=await open(e.paper),rows=recordsOf(a.rows,e.result),uses=onIt(a,map,rows),errors=[];
    add(a,rows);
    for(const id of e.errors)errors.push(...errorLines(await correctionOf(env,await reported(env,id))));
    return ["THE THEOREM: "+e.result+" of "+a.title+", arXiv "+e.paper,...rows.flatMap(r=>claimLines(claim(r))),"","WHAT WAS FOUND WRONG",...errors,...(uses.length?["","RESULTS THAT REST ON IT",...uses.map(l=>named(map,l))]:[])];
  },
};
const shown=({entry,...q})=>q;
// The results and the reports that a question is about. While these stay the same, so does the question.
const about=({entry:e})=>({concerns:(e.rests || (e.needed ? e.needed.map(([label])=>[e.paper,label]) : [[e.paper,e.result||e.place]])).map(([version,label])=>label+" of "+version),errors:e.errors||(e.error?[e.error]:[])});
export async function raisedQuestion(env,id){
  const q=(await raised(env)).find(q=>q.id===id);
  insist(q,"The map does not raise this question any more",404);
  const records=[],papers=new Set(),lines=await material[q.kind](q.entry,{env,open:opener(env),map:await wholeMap(env),add:(a,rows)=>{papers.add(a.version);records.push(...rows.map(r=>[a.group.slug,r.key]));}});
  return {...shown(q),...about(q),papers:[...papers],records,text:["QUESTION: "+q.question,"",...lines].join("\n")};
}
// What a mission keeps of the question it began from. A proposal that is being revised keeps it even when the map has changed.
export async function raisedBy(env,id,revised){
  const q=(await raised(env)).find(q=>q.id===id);
  if(q)return {question:id,text:q.question};
  const before=revised && JSON.parse((await first(env,"SELECT json_extract(proposal,'$.raised_by') AS question FROM drafts WHERE id=?",revised))?.question||"null");
  demand(before?.question===id,"question_closed","raised_by",null,409);
  return before;
}

// ---- The page and the data ----

export async function raisedApi(env,id,params){
  if(id)return raisedQuestion(env,id);
  const kind=params.get("kind")||undefined,offset=Number(params.get("after")||0),limit=Math.min(100,Number(params.get("limit")||50));
  insist(!kind || raisedKinds.includes(kind),"Choose one of "+raisedKinds.join(", "),400);
  insist(Number.isSafeInteger(offset) && offset>=0 && Number.isSafeInteger(limit) && limit>0,"Invalid page",400);
  const list=await raised(env,{kind,subject:params.get("q")||undefined,paper:params.get("paper")||undefined});
  return {total:list.length,results:list.slice(offset,offset+limit).map(q=>({...shown(q),...about(q)})),next:offset+limit<list.length?String(offset+limit):null};
}
const missionLink=m=>link("/missions/"+url(m.id),m.title)+(m.derived_from?" (linked by its starting record)":"");
const onMissions=q=>q.missions.length?"<br><span class=dim>Mission: "+q.missions.map(missionLink).join(" · ")+"</span>":q.proposed?"<br><span class=dim>"+esc(q.proposed)+"</span>":"";
export async function raisedPage(env,id,params){
  if(id){
    const q=await raisedQuestion(env,id);
    return page(RAISED[q.kind].title,"<p class=dim>"+link("/missions/questions","Questions that the map raises")+" · "+esc(q.field)+"</p>"+heading(q.question)+
      "<p>"+(q.missions.length?q.missions.map(missionLink).join(" · ")+" works on this.":(q.proposed?q.proposed:"No mission works on this yet.")+" "+link("/missions/propose?question="+url(id),q.proposed?"Propose another":"Propose one")+".")+"</p><h2>What Atlas holds</h2><pre class=task>"+esc(q.text)+"</pre><p>"+
      q.papers.map(v=>link("/papers/"+url(slugOf(v)),"arXiv "+v)).join(" · ")+" · "+link("/api/v1/raised-questions/"+url(id),"This question as data")+"</p>");
  }
  const kind=raisedKinds.includes(params.get("kind"))?params.get("kind"):null,q=(params.get("q")||"").trim().slice(0,120),list=await raised(env,{subject:q||undefined,...(kind?{kind}:{})});
  return page("Questions that the map raises",heading("Questions that the map raises")+"<p class=lead>Each one starts from something that Atlas has recorded. Atlas’s mission scout looks into them, and anyone can propose a mission on one.</p>"+
    '<form method=get class=search><label>Subject<input name=q value="'+esc(q)+'"></label>'+(kind?'<input type=hidden name=kind value="'+kind+'">':"")+"<button>Search</button></form>"+
    (kind?[kind]:raisedKinds).map(k=>{
      const found=list.filter(x=>x.kind===k);
      return !found.length?"":"<h2>"+esc(RAISED[k].title)+" <span class=dim>("+found.length+")</span></h2><p>"+esc(RAISED[k].why)+"</p><ul class=tasks>"+found.slice(0,kind?100:8).map(x=>"<li>"+link("/missions/questions/"+url(x.id),x.question)+' <span class=dim>· '+esc(x.field)+"</span>"+onMissions(x)+"</li>").join("")+"</ul>"+
        (!kind && found.length>8?"<p>"+link("/missions/questions?kind="+k+(q?"&q="+url(q):""),"All "+found.length)+"</p>":"");
    }).join("")+(list.length?"":"<p>The map raises no question"+(q?" about “"+esc(q)+"”":"")+".</p>")+
    "<p>"+link("/missions","Missions")+" · "+link("/api/v1/raised-questions"+(kind||q?"?"+[kind&&"kind="+kind,q&&"q="+url(q)].filter(Boolean).join("&"):""),"This list as data")+"</p>");
}
