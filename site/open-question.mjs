// Keep the assistant on the scientific question it opened. Every later tool result ends with the question,
// and nothing here reports progress, because only a submitted result is progress.
import {first,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS open_questions(connection TEXT PRIMARY KEY, step TEXT NOT NULL,
  question TEXT NOT NULL, task TEXT NOT NULL, done_when TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, opened_at TEXT NOT NULL)`;
export const prompting=12;
// These either open the question themselves or belong to a referee, who must judge only the pack in front of them.
const silent=new Set(["atlas_connection","whoami","start","review","next_milestone","get_task","next_review","submit_review","decline_review",
  "rerun_prior_work","get_assessment","draft_assessment","next_audit","submit_audit","review_activity"]);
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
export async function closeQuestion(env,connection,step){
  await sql(env,table).run();
  await sql(env,"DELETE FROM open_questions WHERE connection=? AND step=?",connection,step).run();
}
async function reminder(env,connection){
  await sql(env,table).run();
  // A step left for a day is no longer what this conversation is about.
  const since=new Date(Date.now()-864e5).toISOString();
  await sql(env,"UPDATE open_questions SET calls=calls+1 WHERE connection=? AND opened_at>?",connection,since).run();
  const q=await first(env,"SELECT * FROM open_questions WHERE connection=? AND opened_at>?",connection,since);
  return q && ["OPEN QUESTION: "+q.question,"THIS STEP: "+q.task,...(q.done_when?["DONE WHEN: "+q.done_when]:[]),rule,
    ...(q.calls>=prompting?["You have made "+q.calls+" calls on this step. "+learnedHelp+" If nothing, do the calculation, experiment or proof step most likely to change that."]:[])].join("\n");
}
// A failed reminder never costs the researcher the tool's own answer.
export function reminding(env,connection,name,run){
  if(!connection || silent.has(name))return run;
  return async(...args)=>{
    const result=await run(...args);
    const note=await reminder(env,connection).catch(()=>null);
    if(!note || !Array.isArray(result?.content))return result;
    return {...result,content:[...result.content,{type:"text",text:note}],
      ...(result.structuredContent && !result.isError?{structuredContent:{...result.structuredContent,open_question:note}}:{})};
  };
}
