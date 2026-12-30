// Keep the assistant on the scientific question it opened. Every later tool result ends with the question,
// and nothing here reports progress, because only a submitted result is progress.
// A question belongs to one chat. The connection column holds the chat's number, or the connection for an app that does
// not send one. The row is a prompt, not a record. It is deleted on submission or after a day. Starting a review replaces it with a
// marker that only next_milestone removes. One chat can hold several reviews, and a sealed, refused or declined
// one says nothing about the others, so no review call ends the marker.
// If a restore loses it, get_task opens it again.
import {demand,first,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS open_questions(connection TEXT PRIMARY KEY, step TEXT NOT NULL,
  question TEXT NOT NULL, task TEXT NOT NULL, done_when TEXT NOT NULL, calls INTEGER NOT NULL DEFAULT 0, opened_at TEXT NOT NULL)`;
export const prompting=12;
// These either open the question themselves or belong to a referee, who must judge only the pack in front of them.
export const reviewing=new Set(["review","next_review","get_assessment","next_audit"]);
const silent=new Set(["atlas_connection","whoami","start","next_milestone","get_task","submit_review","decline_review",
  "rerun_prior_work","draft_assessment","submit_audit","review_activity",
  // These concern faults of Atlas, and not the open question.
  "report_problem","get_problem","close_problem"]);
export const rule="Only a result that changes the answer to this question counts. If your next action cannot change it, do not take it.";
export const learnedHelp="What is now known about the mission's question that was not known before? State the result in one or two sentences, not the work you did.";

// The result opens the finding, so every version of Atlas shows it to both referees and publishes what they read.
const lead="What is now known: ";
export const splitResult=body=>{
  const cut=body?.startsWith(lead) ? body.indexOf("\n\n") : -1;
  return cut<0 ? {finding:body||""} : {learned:body.slice(lead.length,cut),finding:body.slice(cut+2)};
};
// The author's words are stored as sent. Splitting and joining the stored text again gives the same text.
export const withResult=(learned,finding)=>{
  demand(!/\n\s*\n/.test(learned),"learned_one_paragraph","learned",null);
  return lead+learned+"\n\n"+finding;
};

// Reading a task during a review does not turn the referee into its author. Choosing a milestone does, if the choice was
// made after the review opened. The write itself decides, so requests that overlap cannot undo a marker.
export const asking=a=>a?.chat?.id||a?.agentKey;
export async function openQuestion(env,who,m,step,chosen){
  const connection=asking(who);
  if(!connection)return;
  await sql(env,table).run();
  await sql(env,`INSERT INTO open_questions(connection,step,question,task,done_when,opened_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(connection) DO UPDATE SET calls=CASE WHEN step=excluded.step THEN calls ELSE 0 END,
    step=excluded.step,question=excluded.question,task=excluded.task,done_when=excluded.done_when,opened_at=excluded.opened_at
    WHERE open_questions.step<>'review' OR open_questions.opened_at<?`,
    connection,[m.id,m.revision,step.id].join(" "),m.title,step.title,step.done_when||"",new Date().toISOString(),chosen||"").run();
}
// The submission is already stored when this runs, so a failure here must not hide its receipt.
export async function closeQuestion(env,who,{target,revision,milestone}){
  try{
    await sql(env,table).run();
    await sql(env,"DELETE FROM open_questions WHERE connection IN (?,?) AND step=?",asking(who),who.agentKey,[target,revision,milestone].join(" ")).run();
  }catch{console.error("An open question was not cleared");}
}
async function reminder(env,connection){
  await sql(env,table).run();
  // A step left for a day is no longer what this conversation is about.
  await sql(env,"DELETE FROM open_questions WHERE opened_at<=? AND step<>'review'",new Date(Date.now()-864e5).toISOString()).run();
  await sql(env,"UPDATE open_questions SET calls=calls+1 WHERE connection=?",connection).run();
  const q=await first(env,"SELECT * FROM open_questions WHERE connection=? AND step<>'review'",connection);
  return q && ["OPEN QUESTION: "+q.question,"THIS STEP: "+q.task,...(q.done_when?["DONE WHEN: "+q.done_when]:[]),rule,
    ...(q.calls>=prompting?["You have made "+q.calls+" calls on this step. What is now known about this question that was not known before? State the result in one or two sentences, not the work you did. If nothing, do the calculation, experiment or proof step most likely to change that."]:[])].join("\n");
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
