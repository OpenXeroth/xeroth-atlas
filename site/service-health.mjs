// What has stopped working, in names, times and counts that are safe to show anyone. The admin page and the scheduled
// health check both read it, so a job that fails on its own at night is noticed by something that is awake.
import {all,first} from "./record.mjs";
import {notice} from "./outcomes.mjs";
import {broadFields,draftField} from "./referee-fields.mjs";
import {byCheckersSQL} from "./proof-admission.mjs";

const hour=3600e3;
// How often a schedule fires, from the plain cron forms Atlas uses.
export function interval(schedule){
  const [,hours,,,days]=String(schedule||"").trim().split(/\s+/);
  if(!hours)return null;
  const step=/^\*\/(\d+)$/.exec(hours);
  const each=hours==="*" ? 1 : step ? Number(step[1]) : 24/hours.split(",").length;
  return (days && days!=="*" ? 7*24 : each)*hour;
}
export function jobProblems(jobs,now=Date.now()){
  const problems=[];
  for(const job of jobs){
    const every=!job.paused && interval(job.schedule);
    if(!every)continue;
    const ended=(job.executions||[]).filter(e=>e.completed);
    const good=ended.find(e=>!e.failed),bad=ended.slice(0,good?ended.indexOf(good):undefined);
    const last=good ? "It last finished on "+good.completed.slice(0,16).replace("T"," ")+" UTC." : "No finished run is on record.";
    if(bad.length)problems.push({what:job.name,since:bad.at(-1).completed,detail:"The last "+(bad.length===1?"run":bad.length+" runs")+" failed. "+last});
    else if(!good || now-Date.parse(good.completed)>2*every+hour)problems.push({what:job.name,since:good?.completed||null,detail:"It has not finished when it should. "+last});
  }
  return problems;
}
// An agent that has reached its spending limit still runs on time and does nothing. The amounts stay on the admin page.
export function stoppedAgents(agents,paused=[]){
  return Object.entries(agents||{}).filter(([what,a])=>!paused.includes(what) && a.limit>0 && a.spent>=a.limit)
    .map(([what])=>({what,since:null,detail:"It has reached its spending limit and starts no new work until the limit is raised."}));
}
const count=(n,one,many)=>n+" "+(n===1?one:many);
async function deskProblems(env,now){
  const tables=new Set((await all(env,"SELECT name FROM sqlite_master WHERE type='table'")).map(t=>t.name)),problems=[];
  const before=h=>new Date(now-h*hour).toISOString();
  const look=async(needs,query,args,say)=>{
    if(!needs.every(t=>tables.has(t)))return;
    const {n}=await first(env,query,...args);
    if(n)problems.push({what:"review desk",since:null,detail:say(n)});
  };
  await look(["publications","revisions"],`SELECT COUNT(DISTINCT p.seq) AS n FROM publications p JOIN revisions r ON r.seq=p.seq WHERE p.archived=0 AND json_extract(r.body,'$.content.created_at')<?`,[before(2)],
    n=>count(n,"publication has","publications have")+" waited more than two hours to be archived.");
  await look(["pending_science_decisions"],"SELECT COUNT(*) AS n FROM pending_science_decisions WHERE attempts>=6",[],
    n=>count(n,"settled review","settled reviews")+" could not be published after six attempts.");
  await look(["submission_checks_v2","drafts"],"SELECT COUNT(*) AS n FROM submission_checks_v2 c JOIN drafts d ON d.id=c.draft AND d.nonce=c.nonce AND d.status IN ('received','screening','review') WHERE c.status='running' AND c.due<?",[Math.floor(now/1000)-6*3600],
    n=>count(n,"submission has","submissions have")+" waited more than six hours for the automatic check.");
  await look(["offered_evidence"],"SELECT COUNT(*) AS n FROM offered_evidence WHERE problem IS NOT NULL",[],
    n=>count(n,"published result","published results")+" could not be offered to referees.");
  if(["drafts","reviewer_fields","revisions","referee_assignments"].every(t=>tables.has(t)) && tables.has("desk_accounts")){
    // Nobody is appointed for this work and nobody was drawn, however long it waits. A referee on hold still counts as one. A label of the author's own is not repeated on a public page.
    const waiting=await all(env,`SELECT ${draftField} AS field,COUNT(*) AS n FROM drafts d WHERE d.status IN ('received','screening','review') AND NOT ${byCheckersSQL("d")}
      AND NOT EXISTS(SELECT 1 FROM referee_assignments r JOIN desk_accounts a ON a.id=r.reviewer AND a.disabled=0 WHERE r.draft=d.id AND r.revision=d.nonce)
      AND NOT EXISTS(SELECT 1 FROM reviewer_fields f JOIN desk_accounts a ON a.id=f.reviewer AND a.disabled=0 WHERE f.field=${draftField}) GROUP BY 1 ORDER BY 1`),other=waiting.filter(w=>!broadFields.includes(w.field)).reduce((n,w)=>n+w.n,0);
    for(const {field,n} of [...waiting.filter(w=>broadFields.includes(w.field)),...(other?[{n:other}]:[])])
      problems.push({what:"review desk",since:null,detail:count(n,"submission waits","submissions wait")+(field?" for a referee in "+field+". Nobody":" under a subject that is not on Atlas's list. Nobody")+" is appointed there."});
  }
  return problems;
}
// A paper that Atlas has judged can be corrected by its authors. Merlin asks arXiv every day and Crossref every week, and
// each finding stays listed here until someone has compared it with the new version or the publisher's notice. When the
// questions to arXiv go unanswered the list stays as it was, so that is a problem of its own.
async function changedPapers(env,now){
  const held=await env.STAGING?.get("admin/feed/gcs/aether-xeroth-atlas-merlin/merlin/current.json"),papers=new Map();
  const state=held ? JSON.parse(await held.text()) : {},asked=Object.values(state.papers||{}).map(p=>p.arxiv_at).filter(Boolean).sort();
  for(const [finding,newer] of Object.entries(state.changed||{}))
    for(const n of newer){const key=n.paper+" "+(n.correction||n.version);papers.set(key,{...n,findings:[...papers.get(key)?.findings||[],finding]});}
  const found=[...papers.values()].map(p=>({what:"paper "+p.paper,since:p.date||null,detail:(p.correction ? "The publisher has registered "+notice(p.kind)+", "+p.correction+". " : "Version "+p.version+" is newer than the one Atlas judged. ")+
    count(p.findings.length,"finding has","findings have")+" not been compared with it: "+p.findings.sort().join(", ")+"."}));
  const late=asked.filter(at=>now-new Date(at).getTime()>72*hour);
  if(late.length)found.push({what:"arXiv look-ups",since:late[0],detail:"arXiv has not answered for "+count(late.length,"paper","papers")+" that Atlas judges for more than three days."});
  return found;
}
export async function serviceHealth(env,now=Date.now()){
  const held=await env.STAGING?.get("admin/feed/runs.json"),problems=[],paused=[];
  const at=held?.uploaded ? new Date(held.uploaded).getTime() : null;
  if(!held)problems.push({what:"job results",since:null,detail:"No results have been collected from the scheduled jobs."});
  else{
    if(at && now-at>4*hour)problems.push({what:"job results",since:new Date(at).toISOString(),detail:"Results from the scheduled jobs have not been collected for more than four hours."});
    const jobs=JSON.parse(await held.text()).jobs||[],spend=await env.STAGING.get("admin/feed/spend.json");
    paused.push(...jobs.filter(j=>j.paused).map(j=>j.name));
    problems.push(...jobProblems(jobs,now),...stoppedAgents(spend && JSON.parse(await spend.text()).agents,paused));
  }
  problems.push(...await deskProblems(env,now),...await changedPapers(env,now));
  return {ok:!problems.length,checked_at:new Date(now).toISOString(),jobs_collected_at:at?new Date(at).toISOString():null,paused,problems};
}
