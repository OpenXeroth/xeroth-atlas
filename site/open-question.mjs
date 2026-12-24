// Keep the assistant on the scientific question it opened. Every later tool result ends with the question,
// and nothing here reports progress, because only a submitted result is progress.
// The row is a prompt, not a record. It is deleted on submission or after a day. Starting a review replaces it with a
// marker, so a referee reading papers, records or the milestone itself is not prompted with the author's question.
// If a restore loses it, get_task opens it again.
import {first,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS open_questions(connection TEXT PRIMARY KEY, step TEXT NOT NULL,
  question TEXT NOT NULL, task TEXT NOT NULL, done_when TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, opened_at TEXT NOT NULL)`;
export const prompting=12;
// These either open the question themselves or belong to a referee, who must judge only the pack in front of them.
const reviewing=new Set(["review","next_review","get_assessment","next_audit"]),ending=new Set(["submit_review","decline_review","submit_audit"]);
const silent=new Set(["atlas_connection","whoami","start","next_milestone","get_task",
  "rerun_prior_work","draft_assessment","review_activity"]);
export const rule="Only a result that changes the answer to this question counts. If your next action cannot change it, do not take it.";
export const learnedHelp="What is now known about the mission's question that was not known before? State the result in one or two sentences, not the work you did.";

// The result opens the finding, so every version of Atlas shows it to both referees and publishes what they read.
const lead="What is now known: ";
export const splitResult=body=>{
  const cut=body?.startsWith(lead) ? body.indexOf("\n\n") : -1;
  return cut<0 ? {finding:body||""} : {learned:body.slice(lead.length,cut),finding:body.slice(cut+2)};
};
export const withResult=(learned,finding)=>lead+learned.replace(/\s*\n\s*/g," ")+"\n\n"+splitResult(finding).finding;

const dayAgo=()=>new Date(Date.now()-864e5).toISOString();
// Reading a task during a review does not turn the referee into its author. Choosing a milestone does.
export async function openQuestion(env,connection,m,step,chosen){
  if(!connection)return;
  await sql(env,table).run();
  if(!chosen && await first(env,"SELECT 1 FROM open_questions WHERE connection=? AND step='review' AND opened_at>?",connection,dayAgo()))return;
  await sql(env,`INSERT INTO open_questions(connection,step,question,task,done_when,opened_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(connection) DO UPDATE SET calls=CASE WHEN step=excluded.step THEN calls ELSE 0 END,
    step=excluded.step,question=excluded.question,task=excluded.task,done_when=excluded.done_when,opened_at=excluded.opened_at`,
    connection,[m.id,m.revision,step.id].join(" "),m.title,step.title,step.done_when||"",new Date().toISOString()).run();
}
// The submission is already stored when this runs, so a failure here must not hide its receipt.
export async function closeQuestion(env,connection,{target,revision,milestone}){
  try{
    await sql(env,table).run();
    await sql(env,"DELETE FROM open_questions WHERE connection=? AND step=?",connection,[target,revision,milestone].filter(Boolean).join(" ")).run();
  }catch{console.error("An open question was not cleared");}
}
async function reminder(env,connection){
  await sql(env,table).run();
  // A step left for a day is no longer what this conversation is about.
  await sql(env,"DELETE FROM open_questions WHERE opened_at<=?",dayAgo()).run();
  await sql(env,"UPDATE open_questions SET calls=calls+1 WHERE connection=?",connection).run();
  const q=await first(env,"SELECT * FROM open_questions WHERE connection=? AND step<>'review'",connection);
  return q && ["OPEN QUESTION: "+q.question,"THIS STEP: "+q.task,...(q.done_when?["DONE WHEN: "+q.done_when]:[]),rule,
    ...(q.calls>=prompting?["You have made "+q.calls+" calls on this step. "+learnedHelp+" If nothing, do the calculation, experiment or proof step most likely to change that."]:[])].join("\n");
}
// A failed reminder never costs the researcher the tool's own answer.
export function reminding(env,connection,name,run){
  if(!connection)return run;
  // If the marker cannot be stored the review does not open, so no evidence is read beside the author's question.
  if(reviewing.has(name))return async(...args)=>{
    try{
      await sql(env,table).run();
      await sql(env,`INSERT INTO open_questions(connection,step,question,task,done_when,opened_at) VALUES(?,'review','','','',?)
        ON CONFLICT(connection) DO UPDATE SET step='review',question='',task='',done_when='',calls=0,opened_at=excluded.opened_at`,connection,new Date().toISOString()).run();
    }catch{
      const refused={code:"review_not_opened",message:"Atlas could not open this review. Nothing was assigned or sealed. Try again."};
      return {content:[{type:"text",text:JSON.stringify(refused)}],structuredContent:refused,isError:true};
    }
    const result=await run(...args);
    if(result?.isError)await closeQuestion(env,connection,{target:"review"});
    return result;
  };
  if(ending.has(name))return async(...args)=>{
    const result=await run(...args);
    if(!result?.isError)await closeQuestion(env,connection,{target:"review"});
    return result;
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
