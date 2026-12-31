// Which work is open on the map of papers, and which of it to hand out next. The published collections carry the list,
// ordered by how much of the record depends on each answer. A paper that someone asks for joins it at once.
import {catalogue, object} from "./aether.mjs";
import {paperText} from "./atlas-copy.mjs";
import {stoppedHere} from "./attempts.mjs";
import {holder} from "./conversations.mjs";
import {slugOf} from "./findings.mjs";
import {fieldName} from "./fields.mjs";
import {foundation} from "./accepted-work.mjs";
import {jobId, requested, settled, source, spoken} from "./jobs.mjs";
import {partsOf} from "./paper-parts.mjs";
import {paperField} from "./referee-fields.mjs";
import {Failure, all, first, insist, sha, sql, plantAccount} from "./record.mjs";
import {inTurn} from "./revision-loop.mjs";
import {versionedPaper} from "./source-authority.mjs";
import {esc, link, page, url} from "./views.mjs";

const present=(env,name)=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
const refuse=(ok,code,field,say,status=422)=>{if(!ok)throw new Failure(status,say,{code,field,limit:null,explanation:say});};
const base=v=>v.replace(/v\d+$/,"");
const requests=`CREATE TABLE IF NOT EXISTS paper_requests(paper TEXT PRIMARY KEY,version TEXT NOT NULL,title TEXT NOT NULL,authors TEXT NOT NULL,category TEXT,published TEXT,
  outline TEXT NOT NULL,archive_sha256 TEXT NOT NULL,account TEXT,why TEXT NOT NULL,requested_at TEXT NOT NULL,licence TEXT)`;

export async function published(env){
  const c=await catalogue(env).catch(()=>null);
  return {cat:c,groups:new Map((c?.m.groups||[]).map(g=>[g.slug,g])),jobs:c?.m.jobs?await object(env,c.m.jobs,true):{}};
}
const label=id=>spoken(id.split(":")[2]?.replace("-"," "));
const TITLES={connection:j=>"How "+j.title+" uses "+j.other_title,argument:j=>"Check the argument for "+label(j.id)+" of "+j.title,still:j=>j.paper?"Does "+label(j.id)+" of "+j.title+" survive an error it relied on?":"Does this result survive an error it relied on? "+j.title,
  repair:j=>"Repair "+label(j.id)+" of "+j.title,reach:j=>"Find what relies on "+j.result+" of "+j.title+", in which an error is confirmed",missing:j=>"Find what "+j.title+" leaves out",number:j=>"Recompute "+(j.place||label(j.id))+" of "+j.title,earlier:j=>"Was it known before? "+j.title,reading:j=>j.part?"Read part "+j.part+" of "+j.parts+" of "+j.title:"Read "+j.title};
// Every open task, most depended on first. What follows from a result that fails comes before what needs only a condition or a corrected symbol. subject keeps the tasks whose papers or field hold all of its words.
export async function openJobs(env,{kind,subject,paper}={}){
  const {groups,jobs}=await published(env),wanted=k=>!kind || kind===k,done=await settled(env),list=[];
  const known=v=>groups.get(slugOf(v)),add=(id,k,version,weight,more={})=>{
    const g=known(version);
    if(!done.has(id))list.push({id,kind:k,paper:version,title:paperText(g?.title)||version,field:fieldName(g?.category),subject:paperField(g?.category),weight,...more});
  };
  if(wanted("connection"))for(const [a,b,w] of jobs.connection||[])add(jobId.connection(a,b),"connection",a,w,{other:b,other_title:paperText(known(b)?.title)||b});
  if(wanted("argument"))for(const [a,l,w] of jobs.argument||[])add(jobId.argument(a,l),"argument",a,w);
  if(wanted("still"))for(const [a,l,e,w,confirmed,minor] of jobs.still||[])add(jobId.still(a,l,e),"still",a,w,{...(confirmed?{confirmed:true}:{}),...(minor?{minor:true}:{})});
  // Results of missions that rest on something in which an error was confirmed, and that nobody has checked again.
  if(wanted("still"))for(const r of await all(env,`SELECT DISTINCT i.id,i.report_id,v.title,json_extract(v.body,'$.content.field') AS field,(SELECT COUNT(DISTINCT u.id) FROM relations u WHERE u.target=v.id AND u.type='requires') AS uses
    FROM confirmed_error_impacts i JOIN heads h ON h.id=i.id AND h.revision=i.revision JOIN revisions v ON v.id=i.id AND v.revision=i.revision WHERE v.kind='investigation' AND i.id<>i.source_id AND json_type(v.body,'$.content.error_report') IS NULL AND json_type(v.body,'$.content.job') IS NULL`)){
    const id=jobId.stillNative(r.id,r.report_id);
    if(!done.has(id))list.push({id,kind:"still",paper:"",title:r.title,field:r.field||"",subject:r.field||"",weight:r.uses+1,confirmed:true});
  }
  if(wanted("repair"))for(const [a,l,w,confirmed,minor] of jobs.repair||[])add(jobId.repair(a,l),"repair",a,w,{...(confirmed?{confirmed:true}:{}),...(minor?{minor:true}:{})});
  if(wanted("reach"))for(const [e,a,l,w] of jobs.reach||[])add(jobId.reach(e),"reach",a,w,{result:l,confirmed:true});
  if(wanted("missing"))for(const [a,w] of jobs.missing||[])add(jobId.missing(a),"missing",a,w);
  if(wanted("number"))for(const [a,id,n,w,place] of jobs.number||[])add(jobId.number(a,id,n),"number",a,w,{place});
  if(wanted("earlier"))for(const r of await all(env,`SELECT v.id,v.title,json_extract(v.body,'$.content.field') AS field,(SELECT COUNT(DISTINCT e.id) FROM relations e WHERE e.target=v.id AND e.type='requires') AS uses
    FROM heads h JOIN revisions v ON v.id=h.id AND v.revision=h.revision JOIN publications p ON p.seq=v.seq WHERE ${foundation} ORDER BY v.seq`)){
    const id=jobId.earlier(r.id);
    if(!done.has(id))list.push({id,kind:"earlier",paper:"",title:r.title,field:r.field||"",subject:r.field||"",weight:r.uses});
  }
  if(wanted("reading")){
    const rows=await present(env,"paper_requests") ? await all(env,"SELECT * FROM paper_requests ORDER BY requested_at") : [],asked=new Set(rows.map(r=>r.paper)),weights=new Map((jobs.reading||[]).map(([p,,w])=>[base(p),w]));
    // A paper that has been begun is finished before another is opened.
    for(const r of rows)if(!groups.get(slugOf(r.paper)))for(const p of JSON.parse(r.outline))
      add(jobId.reading(r.version,p.n),"reading",r.version,(weights.get(r.paper)||0)+1000,{title:r.title,field:fieldName(r.category),subject:paperField(r.category),part:p.n,parts:JSON.parse(r.outline).length});
    // A paper that relies on a wrong result is read before the others.
    for(const [p,category,w,title,affected] of jobs.reading||[])if(!asked.has(base(p)) && !known(p))list.push({id:"",kind:"reading",paper:p,title:title||"arXiv "+p,field:fieldName(category),subject:paperField(category),weight:w,...(affected?{affected,confirmed:true}:{})});
  }
  const words=String(subject||"").toLowerCase().split(/\s+/).filter(Boolean),only=paper && slugOf(paper.replace(/^arXiv:/i,""));
  return list.filter(j=>(!only || j.paper && slugOf(j.paper)===only || j.other && slugOf(j.other)===only) && words.every(w=>[j.title,j.other_title,j.field,j.subject,j.paper].join(" ").toLowerCase().includes(w)))
    .sort((a,b)=>Number(b.confirmed||0)-Number(a.confirmed||0) || Number(a.minor||0)-Number(b.minor||0) || b.weight-a.weight || a.id.localeCompare(b.id));
}
// Work that somebody has handed in and that is not yet decided, and everything this person has handed in before or has just given up.
async function taken(env,owner){
  const given=await stoppedHere(env,owner);
  if(!await present(env,"drafts"))return given;
  return new Set([...given,...(await all(env,`SELECT DISTINCT json_extract(proposal,'$.job.id') AS id FROM drafts WHERE json_type(proposal,'$.job')='object'
    AND owner<>? AND (${await inTurn(env,"drafts")} OR owner=? AND status<>'withdrawn')`,plantAccount,owner||"")).map(r=>r.id)]);
}
// A private hold of an hour keeps two people from doing the same task at once. It is a suggestion, not a lock.
async function hold(env,person,id){
  await sql(env,"CREATE TABLE IF NOT EXISTS milestone_suggestions(step TEXT PRIMARY KEY, person TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL)").run();
  const out=await env.DB.batch([sql(env,"DELETE FROM milestone_suggestions WHERE expires<=unixepoch() OR (person=? AND step<>?)",person,id),
    sql(env,"INSERT OR IGNORE INTO milestone_suggestions VALUES(?,?,unixepoch()+3600)",id,person),sql(env,"SELECT 1 FROM milestone_suggestions WHERE step=? AND person=?",id,person)]);
  return out[2].results.length>0;
}
export const mapKinds=["connection","argument","still","repair","reach","missing","number","earlier","reading"];
const shuffled=list=>list.map(x=>[crypto.getRandomValues(new Uint32Array(1))[0],x]).sort((a,b)=>a[0]-b[0]).map(([,x])=>x);
// What follows from a confirmed error comes first. Then one kind of work at random, and in it the task most depends on.
export async function nextJob(env,who,{kind,subject,paper}={},fetcher=fetch,mayOpen=async()=>{}){
  let refused=null;
  const busy=await taken(env,who?.id),person=who ? await holder(who) : null,lists=new Map();
  const listed=async k=>lists.get(k) || lists.set(k,(await openJobs(env,{kind:k,subject,paper})).filter(j=>!busy.has(j.id))).get(k);
  const take=async j=>{
    if(!j.id){
      // The first part of a paper from the queue. Opening it fetches the source and divides it, so the limit on paper requests comes first.
      if(!refused)await mayOpen().catch(e=>{refused=e;});
      if(refused){if(kind)throw refused;return null;}
      const added=await addPaper(env,null,{paper:j.paper,why:"Next in Atlas’s queue"},fetcher).catch(()=>null);
      j=added?.parts?.length ? {...j,id:added.parts[0].task,opened:true} : null;
    }
    return j && (!person || await hold(env,person,j.id)) ? j : null;
  };
  for(const k of kind?[]:["still","repair","reach"])for(const j of (await listed(k)).filter(j=>j.confirmed).slice(0,20)){const got=await take(j);if(got)return got;}
  for(const k of kind?[kind]:shuffled(mapKinds))for(const j of (await listed(k)).slice(0,20)){const got=await take(j);if(got)return got;}
  return null;
}

// ---- Asking for a paper ----

const text=(xml,tag)=>new RegExp("<"+tag+"[^>]*>([^]*?)</"+tag+">").exec(xml)?.[1].replace(/\s+/g," ").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,"&").trim();
async function listing(paper,fetcher){
  const response=await fetcher("https://export.arxiv.org/api/query?id_list="+encodeURIComponent(paper),{signal:AbortSignal.timeout(20000),headers:{"User-Agent":"Xeroth Atlas (atlas.xeroth.ai)"}});
  refuse(response.ok,"arxiv_unavailable","paper","arXiv did not answer. Try again in a minute.",502);
  const entry=/<entry>([^]*?)<\/entry>/.exec(await response.text())?.[1],version=/arxiv\.org\/abs\/([^<\s]+)/.exec(entry||"")?.[1];
  refuse(version && versionedPaper.test(version),"paper_unknown","paper","arXiv has no paper "+paper+".",404);
  return {version,title:text(entry,"title"),authors:[...entry.matchAll(/<name>([^<]*)<\/name>/g)].map(m=>m[1].trim()).slice(0,40),published:text(entry,"published")?.slice(0,10),category:/primary_category[^>]*term="([^"]+)"/.exec(entry)?.[1]||""};
}
// The licence decides how much of the paper's own words Atlas may print. Without an answer Atlas prints one sentence.
async function licenceOf(paper,fetcher){
  const response=await fetcher("https://export.arxiv.org/oai2?verb=GetRecord&metadataPrefix=arXivRaw&identifier=oai:arXiv.org:"+encodeURIComponent(paper),{signal:AbortSignal.timeout(20000),headers:{"User-Agent":"Xeroth Atlas (atlas.xeroth.ai)"}}).catch(()=>null);
  return response?.ok ? /<license>([^<]*)<\/license>/.exec(await response.text())?.[1]||"" : "";
}
const numbered=/(?:^|arxiv\.org\/(?:abs|pdf|src|html)\/|arXiv:)\s*((?:\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v\d+)?)(?:\.pdf)?\s*$/i;
export async function addPaper(env,who,{paper,why},fetcher=fetch){
  const asked=numbered.exec(String(paper||"").trim())?.[1];
  refuse(asked,"paper_unknown","paper","Give the paper's arXiv number or link, such as 2009.02824. Atlas cannot yet take a paper that is not on arXiv.");
  const {groups}=await published(env),g=groups.get(slugOf(asked));
  if(g)return {paper:base(asked),status:"held",version:g.paper_version,title:paperText(g.title),url:"https://atlas.xeroth.ai/papers/"+url(g.slug),
    next:"Atlas has read this paper. Read it with read_collection, or ask for open work on it with next_task and paper."};
  let row=await requested(env,asked);
  if(!row){
    const found=await listing(base(asked),fetcher),opened=await source(found.version,fetcher),{parts}=partsOf(opened.members);
    await sql(env,requests).run();
    await sql(env,"INSERT OR IGNORE INTO paper_requests VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",base(found.version),found.version,found.title,JSON.stringify(found.authors),found.category,found.published,
      JSON.stringify(parts.map(p=>({n:p.n,title:p.title,items:p.items.length}))),opened.archive,who?.id||null,String(why||"").trim().slice(0,600)||"No reason given",new Date().toISOString(),await licenceOf(base(found.version),fetcher)).run();
    row=await requested(env,found.version);
  }
  const done=await settled(env),busy=await taken(env),parts=JSON.parse(row.outline).map(p=>{const task=jobId.reading(row.version,p.n);return {task,title:p.title||undefined,items:p.items,state:done.has(task)?"accepted":busy.has(task)?"in review":"open"};}),every=parts.every(p=>p.state==="accepted");
  return {paper:row.paper,status:every?"read":"being read",version:row.version,title:row.title,parts:parts.filter(p=>p.state==="open"),accepted:parts.filter(p=>p.state==="accepted").length,in_review:parts.filter(p=>p.state==="in review").length,of:parts.length,
    next:parts.some(p=>p.state==="open")?"Read one part in this chat: call get_task with task. Each part is reviewed on its own, and Atlas shows the paper when every part has been accepted.":every?"Every part has been accepted. The paper appears on Atlas within the hour.":"Every part has been handed in. Atlas shows the paper when the reviews are done."};
}

// ---- The page and the data ----

const shown=j=>({...j,question:TITLES[j.kind](j),...(j.id?{task:j.id}:{}),id:undefined});
export async function jobsApi(env,params){
  const kind=params.get("kind")||undefined,offset=Number(params.get("after")||0),limit=Math.min(100,Number(params.get("limit")||50));
  insist(!kind || mapKinds.includes(kind),"Choose one of "+mapKinds.join(", "),400);
  insist(Number.isSafeInteger(offset) && offset>=0 && Number.isSafeInteger(limit) && limit>0,"Invalid page",400);
  const list=await openJobs(env,{kind,subject:params.get("q")||undefined,paper:params.get("paper")||undefined});
  return {total:list.length,results:list.slice(offset,offset+limit).map(j=>JSON.parse(JSON.stringify(shown(j)))),next:offset+limit<list.length?String(offset+limit):null};
}
const KIND={connection:"Connections between papers",earlier:"Results to look for in earlier work",argument:"Arguments to check",still:"Results that relied on an error",reach:"Works outside Atlas that may rely on an error",repair:"Results to repair",missing:"Data, code and definitions to find",number:"Printed numbers to recompute",reading:"Papers to read"};
const WHY={connection:"One paper names another, and nobody has said which result it uses.",earlier:"Atlas has accepted these results, and nobody has searched for them elsewhere. Until someone has, nobody may call them new.",argument:"Other recorded results rest on these, and nobody has checked the printed argument.",still:"An error is reported in something that these results use.",reach:"Reviewers confirmed an error in these results. Nobody has looked at who else relies on them.",
  repair:"An error is reported in these results, and nobody has written out what holds instead. The ones that fail come first.",missing:"These papers leave out something that their results need. Whoever finds it makes the results checkable.",
  number:"Atlas’s own program gives another value, or the input that was missing has been found.",reading:"Papers that Atlas has not read. The ones that the most papers on Atlas cite come first."};
export async function tasksPage(env,params){
  const kind=mapKinds.includes(params.get("kind"))?params.get("kind"):null,q=(params.get("q")||"").trim().slice(0,120),paper=(params.get("paper")||"").trim().slice(0,64),sections=[];
  for(const k of kind?[kind]:mapKinds){
    const list=await openJobs(env,{kind:k,subject:q||undefined,paper:paper||undefined});
    if(!list.length && !kind)continue;
    sections.push("<h2>"+KIND[k]+' <span class=dim>('+list.length.toLocaleString("en-GB")+")</span></h2><p>"+WHY[k]+"</p>"+(list.length?"<ul class=tasks>"+list.slice(0,kind?100:8).map(j=>"<li>"+esc(TITLES[k](j))+' <span class=dim>· '+esc(j.field)+
      (j.affected?" · it relies on a result with a confirmed error":j.weight?" · "+(k==="reading"?j.weight%1000+" papers on Atlas cite it":k==="connection"?"":k==="missing"?j.weight+(j.weight===1?" result waits":" results wait")+" for it":k==="number"?(j.weight?j.weight+(j.weight===1?" result rests":" results rest")+" on it":""):j.weight+(j.weight===1?" result rests":" results rest")+" on it"):"")+"</span>"+(j.id?"<br><code>"+esc(j.id)+"</code>":"")+"</li>").join("")+"</ul>":"<p>Nothing is open here"+(q?" for “"+esc(q)+"”":"")+".</p>")+
      (!kind && list.length>8?"<p>"+link("/tasks?kind="+k+(q?"&q="+url(q):"")+(paper?"&paper="+url(paper):""),"All "+list.length.toLocaleString("en-GB"))+"</p>":""));
  }
  return page("Open work",'<h1>Open work</h1><p class=lead>Each of these can be done by your assistant in one chat. Tell it “start” and it takes the most useful one, or give it the name of a task from this page.</p>'+
    '<form method=get class=search><label>Subject<input name=q value="'+esc(q)+'"></label>'+(kind?'<input type=hidden name=kind value="'+kind+'">':"")+(paper?'<input type=hidden name=paper value="'+esc(paper)+'">':"")+"<button>Search</button></form>"+
    "<p>To have a paper read, tell your assistant “read arXiv 2501.01234 into Atlas”. "+link("/missions","Missions")+" ask larger questions, one step at a time.</p>"+(sections.join("")||"<p>Nothing is open"+(q||paper?" for “"+esc(q||paper)+"”":"")+".</p>")+
    "<p>"+link("/api/v1/jobs?"+[kind&&"kind="+kind,q&&"q="+url(q),paper&&"paper="+url(paper)].filter(Boolean).join("&"),"This list as data")+"</p>");
}
