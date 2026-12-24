import {all,Failure,first,insist,sha,sql} from "./record.mjs";
import {reviewSeats,companions,assignmentsTable} from "./paired-review.mjs";
import {agentSchema,connectionReference} from "./agent-keys.mjs";
import {isReferee} from "./referee-fields.mjs";
import {esc,heading,link,page,url} from "./views.mjs";

// Who did what on the review desk, with which model and why. Private to the referee and editors.
// Refused calls are kept because they show where the instructions or the software mislead a model.
export const deskActivitySchema=`CREATE TABLE IF NOT EXISTS desk_activity(
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actor TEXT NOT NULL, connection TEXT, action TEXT NOT NULL, draft TEXT, revision TEXT, models TEXT, effort TEXT,
  outcome TEXT NOT NULL CHECK(outcome IN ('done','refused','failed')), code TEXT, message TEXT, verdict TEXT, reason TEXT,
  receipt TEXT, software TEXT, instructions TEXT, ms INTEGER, conversation TEXT)`;
const index="CREATE INDEX IF NOT EXISTS desk_activity_draft ON desk_activity(draft,actor)";
const cut=(v,n)=>v==null||v===""?null:String(v).slice(0,n);
export const shortTime=t=>String(t).slice(0,16).replace("T"," ")+" UTC";

// The log is older than chat numbers.
async function prepareLog(env){
  await env.DB.batch([sql(env,deskActivitySchema),sql(env,index)]);
  const {results}=await sql(env,"PRAGMA table_info(desk_activity)").all();
  if(!results.some(c=>c.name==="conversation"))await sql(env,"ALTER TABLE desk_activity ADD COLUMN conversation TEXT").run();
}
export async function logged(env,who,action,args,run){
  const began=Date.now();
  const save=async(outcome,more={})=>{
    // A log that cannot be written must not undo or block the review itself.
    try{
      await prepareLog(env);
      await sql(env,`INSERT INTO desk_activity(conversation,actor,connection,action,draft,revision,models,effort,outcome,code,message,verdict,reason,receipt,software,instructions,ms)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,who.chat?.id||null,who.id,who.agentKey||null,action,cut(more.draft||args.id||args.draft,64),cut(more.revision||args.revision||args.proposal_sha,64),
        cut(args.models||args.reviewer_models,720),cut(args.effort,720),outcome,cut(more.code,80),cut(more.message,600),outcome==="done"?cut(args.verdict||args.outcome,40):null,outcome==="done"?cut(args.reason||args.audit_finding,3000):null,
        cut(more.receipt,64),cut(env.SOFTWARE_COMMIT,64),cut(who.instructions,64),Date.now()-began).run();
    }catch(error){console.error("Review desk activity was not recorded",error?.name);}
  };
  try{
    const value=await run();
    const pin=typeof value==="string"?/REVIEW OF SUBMISSION (\S+), revision ([a-f0-9]{64})/.exec(value):null;
    await save("done",{draft:pin?.[1],revision:pin?.[2],receipt:value?.assessment||value?.data?.assessment});
    return value;
  }catch(error){
    const refused=error instanceof Failure&&error.status<500;
    await save(refused?"refused":"failed",{code:error.code||error.status||"error",message:refused?error.explanation:null});
    throw error;
  }
}

const has=(env,name)=>first(env,"SELECT 1 AS yes FROM sqlite_master WHERE type='table' AND name=?",name);
async function prepare(env){await prepareLog(env);await env.DB.batch([agentSchema,assignmentsTable,companions].map(q=>sql(env,q)));}
// While one side of a pair is unsealed, neither side may learn the other's verdict from this log.
// An editor sees another person's verdict only after both referees have sealed.
const pairOpen=`EXISTS(SELECT 1 FROM referee_companions c JOIN referee_assignments r ON r.draft=c.draft AND r.revision=c.revision AND r.reviewer=c.reviewer
  WHERE c.draft=l.draft AND c.revision=l.revision AND (c.commitment IS NULL OR r.commitment IS NULL))`;
const bothSealed=`(SELECT COUNT(commitment) FROM ${reviewSeats} s WHERE s.draft=l.draft AND s.revision=l.revision)=2`;
// One connection serves both chats of a pair, so only the chat itself may read back what it sent.
const visible=`((l.actor=? AND (NOT ${pairOpen} OR l.conversation=?)) OR (l.actor<>? AND ${bothSealed}))`;
async function events(env,a,{draft=null,model="",outcome="",before=0,limit=100,connection=null,conversation=null}={}){
  await prepare(env);
  const mine=isReferee(a)||a.role!=="editor",own=conversation||"";
  const rows=await all(env,`SELECT l.seq,l.at,l.action,l.draft,l.revision,l.models,l.effort,l.outcome,l.code,l.software,l.instructions,l.ms,l.receipt,l.connection,k.label,
      CASE WHEN ${visible} THEN l.message END AS message,CASE WHEN ${visible} THEN l.verdict END AS verdict,CASE WHEN ${visible} THEN l.reason END AS reason,
      CASE WHEN NOT ${visible} THEN 1 ELSE 0 END AS hidden,json_extract(d.proposal,'$.title') AS title
    FROM desk_activity l LEFT JOIN contributor_agent_keys k ON k.id=l.connection LEFT JOIN drafts d ON d.id=l.draft AND d.nonce=l.revision AND l.outcome='done'
    WHERE (?=0 OR l.actor=?) AND (? IS NULL OR l.draft=?) AND (?='' OR instr(l.models,?)) AND (?='' OR l.outcome=?) AND (?=0 OR l.seq<?) AND (? IS NULL OR l.connection=?)
    ORDER BY l.seq DESC LIMIT ?`,...Array(4).fill([a.id,own,a.id]).flat(),+mine,a.id,draft,draft,model,model,outcome,outcome,before,before,connection,connection,limit+1);
  return {results:rows.slice(0,limit),next:rows.length>limit?rows[limit-1].seq:null};
}
const names={next_review:"Opened review",submit_review:"Sent verdict",assess:"Sent verdict",decline_review:"Declined",recuse:"Declined",rerun_prior_work:"Reran search","rerun-prior-work":"Reran search",
  next_audit:"Opened audit","draw-scientific-audit":"Drew audit",submit_audit:"Sent audit","submit-scientific-audit":"Sent audit",decide:"Editor decision","review-question":"Question review"};
const client=r=>r.connection?(/^Connector \([^)]*\): (.+)$/.exec(r.label||"")?.[1]||"Assistant")+" "+connectionReference(r.connection):"Website";
const models=r=>r.models?r.models.split("\n").map((m,i)=>m.trim()+(r.effort?.split("\n")[i]?" · "+r.effort.split("\n")[i].trim():"")).join(", "):null;
function eventTable(rows,titles=true){
  return '<div class=desk-scroll><table class=desk-table><thead><tr><th>When<th>From<th>Model and effort<th>Action'+(titles?"<th>Submission":"")+"<th>Result<th>Why</tr></thead><tbody>"+rows.map(r=>
    "<tr><td class=nowrap>"+esc(shortTime(r.at))+"<td>"+esc(client(r))+"<td>"+(models(r)?esc(models(r)):"<span class=dim>Not stated</span>")+"<td>"+esc(names[r.action]||r.action)+
    (titles?"<td>"+(r.draft?link("/review-desk/submissions/"+url(r.draft),r.title||"Submission"):"—"):"")+
    '<td class="'+(r.outcome==="done"?"":"desk-bad")+'">'+(r.outcome==="done"?esc(r.verdict||"Done"):esc((r.outcome==="refused"?"Refused: ":"Failed: ")+(r.code||"")))+(r.ms!=null?" <span class=dim>"+(r.ms/1000).toFixed(1)+" s</span>":"")+
    "<td>"+(r.hidden?"<span class=dim>Hidden until both sides are sealed</span>":(r.message?"<div>"+esc(r.message)+"</div>":"")+(r.reason?"<details><summary>Reason given</summary><div class=line>"+esc(r.reason)+"</div></details>":"")||"—")+"</tr>").join("")+"</tbody></table></div>";
}
export async function activityFor(env,a,draft){
  const {results}=await events(env,a,{draft,limit:50});
  return results.length?"<h2>Activity on this submission</h2>"+eventTable(results,false):"";
}
// What an assistant may read back: its own connection only, so a paired assistant learns nothing.
export async function assistantActivity(env,who,before){
  insist(who.agentKey,"Use a connected assistant",403);
  const {results,next}=await events(env,{id:who.id,role:"contributor",referee:true},{connection:who.agentKey,conversation:who.chat?.id,before:Number(before)||0,limit:50});
  return {results:results.map(({hidden,label,connection,...r})=>r),next};
}

async function sealed(env,a){
  const mine=isReferee(a)||a.role!=="editor",times=await has(env,"ai_activity"),senior=await has(env,"senior_reviews");
  return (await all(env,`SELECT s.draft,s.revision,s.body,s.commitment,d.status,json_extract(d.proposal,'$.title') AS title,
      ${times?"(SELECT received_at FROM ai_activity t WHERE t.fingerprint=s.commitment LIMIT 1)":"NULL"} AS at,
      (SELECT COUNT(commitment) FROM ${reviewSeats} p WHERE p.draft=s.draft AND p.revision=s.revision) AS seals,
      (SELECT COUNT(DISTINCT json_extract(p.body,'$.verdict')) FROM ${reviewSeats} p WHERE p.draft=s.draft AND p.revision=s.revision AND p.commitment IS NOT NULL) AS verdicts,
      ${senior?"(SELECT json_extract(q.body,'$.verdict') FROM senior_reviews q WHERE q.draft=s.draft AND q.revision=s.revision AND q.commitment IS NOT NULL)":"NULL"} AS ruling,
      EXISTS(SELECT 1 FROM referee_companions c WHERE c.draft=s.draft AND c.revision=s.revision) AS pair
    FROM ${reviewSeats} s JOIN drafts d ON d.id=s.draft WHERE s.commitment IS NOT NULL AND (?=0 OR s.reviewer=?) ORDER BY at DESC`,+mine,a.id))
    .filter(r=>r.seals===2||mine&&!r.pair).map(r=>({...r,body:JSON.parse(r.body)}));
}
export async function activityPage(env,a,sp){
  insist(a.role==="editor"||isReferee(a),"Review role required",403);
  const model=(sp.get("model")||"").slice(0,90),outcome=["done","refused","failed"].includes(sp.get("result"))?sp.get("result"):"";
  const {results,next}=await events(env,a,{model,outcome,before:Number(sp.get("before"))||0,limit:sp.get("format")==="json"?500:100});
  const headers={"cache-control":"private,no-store"};
  if(sp.get("format")==="json")return Response.json({results:results.map(({connection,...row})=>({...row,connection:connection?connectionReference(connection):null})),next},{headers});
  const reviews=await sealed(env,a),mine=isReferee(a)||a.role!=="editor";
  const by=new Map(),row=name=>{if(!by.has(name))by.set(name,{sealed:0,accept:0,reject:0,agreed:0,split:0,overruled:0,refused:0});return by.get(name);};
  for(const r of reviews){
    const m=row(r.body.reported_ai?.map(x=>x.model+" · "+x.effort).join(", ")||"Not stated");
    m.sealed++;m[r.body.verdict]=(m[r.body.verdict]||0)+1;
    if(r.seals===2)r.verdicts===1?m.agreed++:m.split++;
    if(r.ruling&&r.ruling!==r.body.verdict)m.overruled++;
  }
  const problems=await all(env,`SELECT action,code,COALESCE(models,'') AS models,COALESCE(effort,'') AS effort,COUNT(*) AS n,MAX(at) AS last,
      SUM(CASE WHEN outcome='failed' THEN 1 ELSE 0 END) AS failed FROM desk_activity WHERE outcome<>'done' AND (?=0 OR actor=?)
    GROUP BY action,code,models,effort ORDER BY n DESC,last DESC LIMIT 50`,+mine,a.id);
  for(const p of problems)row(models(p)||"Not stated").refused+=p.n;
  const unfinished=await all(env,`SELECT l.draft,json_extract(d.proposal,'$.title') AS title,COUNT(*) AS opens,MAX(l.at) AS last FROM desk_activity l JOIN drafts d ON d.id=l.draft AND d.nonce=l.revision
    WHERE l.action='next_review' AND l.outcome='done' AND (?=0 OR l.actor=?) AND d.status IN ('received','screening','review')
      AND NOT EXISTS(SELECT 1 FROM desk_activity v WHERE v.draft=l.draft AND v.revision=l.revision AND v.actor=l.actor AND v.action IN ('submit_review','decline_review','assess','recuse') AND v.outcome='done')
      AND NOT EXISTS(SELECT 1 FROM ${reviewSeats} s WHERE s.draft=l.draft AND s.revision=l.revision AND s.reviewer=l.actor AND s.commitment IS NOT NULL)
    GROUP BY l.draft ORDER BY last DESC LIMIT 30`,+mine,a.id);
  const cells=(...v)=>"<tr>"+v.map(x=>"<td>"+x).join("")+"</tr>";
  const table=(head,rows)=>'<div class=desk-scroll><table class=desk-table><thead><tr>'+head.map(h=>"<th>"+h).join("")+"</tr></thead><tbody>"+rows.join("")+"</tbody></table></div>";
  const known=[...new Set([...by.keys()].map(k=>k.split(" · ")[0]))].filter(k=>k!=="Not stated");
  return page("Review activity",'<div class=desk><p class=desk-nav>'+link("/review-desk","Review desk")+"</p>"+heading("Review activity")+
    "<p>What each model did on "+(mine?"your":"the")+" review desk, when, and the reason it gave. Models and effort are self-reported. Refused calls are kept because they show where the instructions or the software misled an assistant.</p>"+
    "<h2>By model</h2>"+(by.size?table(["Model and effort","Sealed","Accept","Reject","Agreed with other referee","Split","Overruled","Refused or failed calls"],
      [...by].map(([k,m])=>cells(esc(k),m.sealed,m.accept,m.reject,m.agreed,m.split,m.overruled,m.refused?'<span class=desk-bad>'+m.refused+"</span>":0))):"<p>No reviews yet.</p>")+
    "<h2>Problems</h2>"+(problems.length?table(["Action","Refusal","Model and effort","Times","Last"],problems.map(p=>cells(esc(names[p.action]||p.action),'<span class=desk-bad>'+esc(p.code)+"</span>"+(p.failed?" (Atlas error)":""),esc(models(p)||"Not stated"),p.n,esc(shortTime(p.last))))):"<p>No refused or failed calls recorded.</p>")+
    (unfinished.length?"<h3>Opened but never finished</h3>"+table(["Submission","Times opened","Last opened"],unfinished.map(r=>cells(link("/review-desk/submissions/"+url(r.draft),r.title||"Submission"),r.opens,esc(shortTime(r.last))))):"")+
    "<h2>Every action</h2><form class=desk-filter method=get><label>Model<select name=model><option value=\"\">All</option>"+known.map(k=>"<option"+(k===model?" selected":"")+">"+esc(k)+"</option>").join("")+
      "</select></label><label>Result<select name=result>"+[["","All"],["done","Done"],["refused","Refused"],["failed","Failed"]].map(([v,t])=>'<option value="'+v+'"'+(v===outcome?" selected":"")+">"+t+"</option>").join("")+"</select></label><button>Show</button></form>"+
    (results.length?eventTable(results):"<p>Nothing recorded with these choices. The log starts with this release.</p>")+
    (next?"<p>"+link("/review-desk/activity?"+new URLSearchParams({...(model?{model}:{}),...(outcome?{result:outcome}:{}),before:next}),"Older actions")+"</p>":"")+
    "<p>"+link("/review-desk/activity?format=json","Download as JSON")+"</p>"+
    "<details class=desk-more><summary>All sealed reviews ("+reviews.length+")</summary>"+table(["Submission","Verdict","Model and effort","Sealed","Submission now","Reason"],reviews.map(r=>cells(esc(r.title||"Submission"),esc(r.body.verdict),
      esc(r.body.reported_ai?.map(x=>x.model+" · "+x.effort).join(", ")||"Not stated"),r.at?esc(shortTime(r.at)):"—",esc(r.status),"<details><summary>Read</summary><div class=line>"+esc(r.body.reason)+"</div></details>")))+"</details></div>",200,headers);
}
