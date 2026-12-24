// Keep the assistant on the scientific question it opened. Every later tool result ends with the question,
// and nothing here reports progress, because only a submitted result is progress.
// The row is a prompt, not a record. It is deleted on submission, when the connection starts reviewing, or after a day.
// If a restore loses it, get_task opens it again.
import {first,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS open_questions(connection TEXT PRIMARY KEY, step TEXT NOT NULL,
  question TEXT NOT NULL, task TEXT NOT NULL, done_when TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, opened_at TEXT NOT NULL)`;
export const prompting=12;
// These either open the question themselves or belong to a referee, who must judge only the pack in front of them.
const reviewing=new Set(["review","next_review","get_assessment","next_audit"]);
const silent=new Set(["atlas_connection","whoami","start","next_milestone","get_task","submit_review","decline_review",
  "rerun_prior_work","draft_assessment","submit_audit","review_activity"]);
export const rule="Only a result that changes the answer to this question counts. If your next action cannot change it, do not take it.";
export const learnedHelp="What is now known about the mission's question that was not known before? State the result in one or two sentences, not the work you did.";

export async function openQuestion(env,connection,m,step){
  if(!connection)return;
  await sql(env,table).run();
  await sql(env,`INSERT INTO open_questions(connection,step,question,task,done_when,opened_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(connection) DO UPDATE SET calls=CASE WHEN step=excluded.step THEN calls ELSE 0 END,
    step=excluded.step,question=excluded.question,task=excluded.task,done_when=excluded.done_when,opened_at=excluded.opened_at`,
    connection,[m.id,m.revision,step.id].join(" "),m.title,step.title,step.done_when||"",new Date().toISOString()).run();
}
// The submission is already stored when this runs, so a failure here must not hide its receipt.
export async function closeQuestion(env,connection,{target,revision,milestone}){
  try{
    await sql(env,table).run();
    await sql(env,"DELETE FROM open_questions WHERE connection=? AND step=?",connection,[target,revision,milestone].join(" ")).run();
  }catch{console.error("An open question was not cleared");}
}
async function reminder(env,connection){
  await sql(env,table).run();
  // A step left for a day is no longer what this conversation is about.
  const since=new Date(Date.now()-864e5).toISOString();
  await sql(env,"DELETE FROM open_questions WHERE opened_at<=?",since).run();
  await sql(env,"UPDATE open_questions SET calls=calls+1 WHERE connection=?",connection).run();
  const q=await first(env,"SELECT * FROM open_questions WHERE connection=?",connection);
  return q && ["OPEN QUESTION: "+q.question,"THIS STEP: "+q.task,...(q.done_when?["DONE WHEN: "+q.done_when]:[]),rule,
    ...(q.calls>=prompting?["You have made "+q.calls+" calls on this step. "+learnedHelp+" If nothing, do the calculation, experiment or proof step most likely to change that."]:[])].join("\n");
}
// A failed reminder never costs the researcher the tool's own answer.
export function reminding(env,connection,name,run){
  if(!connection)return run;
  if(reviewing.has(name))return async(...args)=>{
    // A referee reads papers and records with the same tools, so the author's question must not follow them.
    try{
      await sql(env,table).run();
      await sql(env,"DELETE FROM open_questions WHERE connection=?",connection).run();
    }catch{console.error("An open question was not cleared");}
    return run(...args);
  };
  if(silent.has(name))return run;
  return async(...args)=>{
    const result=await run(...args);
    const note=await reminder(env,connection).catch(()=>null);
    if(!note || !Array.isArray(result?.content))return result;
    return {...result,content:[...result.content,{type:"text",text:note}],
      ...(result.structuredContent && !result.isError?{structuredContent:{...result.structuredContent,open_question:note}}:{})};
  };
}
