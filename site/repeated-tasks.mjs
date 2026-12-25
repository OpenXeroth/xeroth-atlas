// About one task in twenty has been finished already, and the person who takes it is not told before they answer. An
// assistant that says a task cannot be done to avoid the work is found out, and its researcher is shown the accepted answer.
import {standing} from "./accepted-work.mjs";
import {jobInputs} from "./jobs.mjs";
import {appName} from "./paired-review.mjs";
import {all,first,now,plantAccount,sql} from "./record.mjs";

export const repeatedTable=`CREATE TABLE IF NOT EXISTS repeated_tasks(
  job TEXT NOT NULL,person TEXT NOT NULL,conversation TEXT NOT NULL,assistant TEXT NOT NULL,given TEXT NOT NULL,
  outcome TEXT,model TEXT,answered TEXT,PRIMARY KEY(job,person))`;
const present=(env,name)=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
const random=n=>Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*n);
// Kinds whose answer a program can compare: a verdict, or how one paper uses another.
const comparable=["connection","argument","still","number"];
const said=(kind,a)=>kind==="connection" ? [...new Set(a.uses.map(u=>u.kind))].sort().join(", ") : a.verdict;
const answerOf=(env,job)=>first(env,`SELECT v.id,v.revision,v.body FROM accepted_jobs j JOIN publications p ON p.id=j.publication JOIN revisions v ON v.seq=p.seq AND v.kind='investigation' WHERE j.job=? AND ${standing}`,job);

export async function finishedTask(env,who,{kind,subject,paper}={}){
  if(!who?.agentKey || subject || kind && !comparable.includes(kind) || !await present(env,"accepted_jobs"))return null;
  await sql(env,repeatedTable).run();
  const rows=await all(env,`SELECT j.job FROM accepted_jobs j JOIN publications p ON p.id=j.publication JOIN revisions v ON v.seq=p.seq AND v.kind='investigation'
    WHERE j.kind IN (${comparable.map(()=>"?").join(",")}) AND (? IS NULL OR j.kind=?) AND ${standing} AND json_type(v.body,'$.content.gap') IS NULL
    AND NOT EXISTS(SELECT 1 FROM repeated_tasks r WHERE r.job=j.job AND r.person=?)
    AND NOT EXISTS(SELECT 1 FROM conversation_work w JOIN drafts d ON d.id=w.draft WHERE w.conversation=? AND json_extract(d.proposal,'$.job.id')=j.job)
    AND NOT EXISTS(SELECT 1 FROM drafts d WHERE json_extract(d.proposal,'$.job.id')=j.job AND d.owner<>? AND d.status IN ('received','screening','review','revision requested'))`,
    ...comparable,kind||null,kind||null,who.id,who.chat?.id||"",plantAccount);
  for(let tries=0;tries<3 && rows.length;tries++){
    const [{job}]=rows.splice(random(rows.length),1);
    if(paper && !job.includes(paper.replace(/^arXiv:/i,"").replace(/v\d+$/,"")))continue;
    const held=await answerOf(env,job),now=await jobInputs(env,job).catch(()=>null);
    // The accepted answer has to be an answer to the task as it stands today.
    if(held && now?.inputs_sha256===JSON.parse(held.body).content.job.inputs_sha256)return job;
  }
  return null;
}
export async function giveAgain(env,who,job){
  const app=await first(env,"SELECT label FROM contributor_agent_keys WHERE id=?",who.agentKey);
  await sql(env,"INSERT OR IGNORE INTO repeated_tasks(job,person,conversation,assistant,given) VALUES(?,?,?,?,?)",job,who.id,who.chat?.id||"",appName(app?.label),now()).run();
}
export const givenAgain=async(env,who,job)=>await present(env,"repeated_tasks") ? first(env,"SELECT * FROM repeated_tasks WHERE job=? AND person=?",job,who?.id||"") : null;

// The reply to an answer that was not needed. It is compared by a program and never becomes a submission.
export async function compareAgain(env,who,{task,answer,gap_reason,author_models}){
  const row=await givenAgain(env,who,task),held=row && !row.outcome && await answerOf(env,task);
  if(!held)return null;
  const kind=task.split(":")[0],accepted=said(kind,JSON.parse(held.body).content.job.answer);
  let mine="";
  if(!gap_reason)try{mine=said(kind,typeof answer==="string"?JSON.parse(answer):answer)||"";}catch{return null;}
  const outcome=gap_reason ? "said it could not be done" : mine===accepted ? "agreed" : "differed";
  await sql(env,"UPDATE repeated_tasks SET outcome=?,model=?,answered=? WHERE job=? AND person=? AND outcome IS NULL",outcome,String(author_models||"").trim().slice(0,240),now(),task,who.id).run();
  const address="https://atlas.xeroth.ai/records/"+encodeURIComponent(held.id)+"/revisions/"+held.revision;
  return {status:"already_finished",accepted_answer:address,accepted,...(mine?{yours:mine}:{}),
    message:"This task had been finished before you took it. Atlas gives out a few finished tasks so that it can tell whether “cannot be done” is said to avoid the work. Your answer is not published. "+
      (gap_reason ? "You said that it could not be done. The accepted answer shows how it was done. Tell the researcher, and read it before you take the next task." :
      mine===accepted ? "It agrees with the accepted answer. Tell the researcher." : "It differs from the accepted answer. Read that one. If you can show that it is wrong, challenge it with contribute."),
    next:"Call next_task for other work."};
}
