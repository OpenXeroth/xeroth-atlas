import {agentSchema,connectionReference} from "./agent-keys.mjs";
import {appName,plantTables} from "./paired-review.mjs";
import {controlTables} from "./review-controls.mjs";
import {effortField,modelReport} from "./ai-disclosure.mjs";
import {supportSchema} from "./assessment-assistant.mjs";
import {guideHeaders} from "./assistants.mjs";
import { all, canonical, demand, first, insist, sha, sql } from "./record.mjs";
import { esc, heading, hidden, link, page, pre } from "./views.mjs";
import { appointField, reviewMode, prepareCertificates } from "./contribution-certificates.mjs";
import {reviewEligibility,waiverNote} from "./referee-eligibility.mjs";
import {founderActive} from "./founding-review.mjs";
import { broadFields } from "./referee-fields.mjs";

const route = "/review-desk/qualification";
// The review items for each broad field are private. Atlas reads them from the staging bucket at run time.
const itemsKey = "referee-qualification/items.json";
const skillOf = field => field.toLowerCase().replace(/[^a-z]+/g,"-") + "/review-items/v1";
const schema = `CREATE TABLE IF NOT EXISTS referee_qualifications(
  id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES desk_accounts(id), skill TEXT NOT NULL,
  previous TEXT NOT NULL, items TEXT NOT NULL, answers TEXT, score INTEGER CHECK(score BETWEEN 0 AND 10),
  completed_at TEXT, receipt TEXT UNIQUE, UNIQUE(account,skill,previous))`;

function randomInt(n) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// The private file holds ten items or more for each field it covers, at least three with a planted fault that a careful
// referee must reject and three without. A malformed file closes the qualification rather than weakening it.
async function loadItems(env) {
  const object = await env.STAGING?.get(itemsKey);
  insist(object, "Referee qualification items are not loaded", 503);
  const bank = await object.json();
  insist(bank && typeof bank==="object" && Object.keys(bank).length,"No assessments available",503);
  for (const [field, items] of Object.entries(bank)) {
    insist(broadFields.includes(field) && Array.isArray(items) && items.length >= 10 &&
      new Set(items.map(i=>i?.work)).size===items.length && items.every(i => i && ["accept","reject"].includes(i.verdict) && !i.mission===!i.revision && i.source && i.passage && i.work) &&
      items.filter(i => i.fault && i.verdict === "reject").length >= 3 && items.filter(i => i.verdict === "accept").length >= 3, "Referee qualification items are invalid", 503);
  }
  return bank;
}
// A sitting draws ten, first those this account has not seen: three with a fault, three without and four of either kind.
// It keeps only what is shown and the correct verdict, never the planted-fault label.
async function newItems(env,account,skill,items){
  const seen=new Set((await all(env,"SELECT items FROM referee_qualifications WHERE account=? AND skill=?",account,skill)).flatMap(r=>JSON.parse(r.items).map(i=>i.work)));
  const drawn=shuffle([...items]).sort((a,b)=>Number(seen.has(a.work))-Number(seen.has(b.work)));
  const sure=["reject","accept"].flatMap(v=>drawn.filter(i=>i.verdict===v).slice(0,3));
  return shuffle([...sure,...drawn.filter(i=>!sure.includes(i)).slice(0,4)].map(({fault, ...item}) => item));
}
// The assistants of this referee that accepted a planted fault in a subject and have not passed the assessment since.
const heldHere=(env,account,field)=>all(env,"SELECT DISTINCT assistant FROM assistant_holds WHERE reviewer=? AND field=? AND cleared IS NULL",account,field);
const assistantOf=async(env,connection)=>connection ? appName((await first(env,"SELECT label FROM contributor_agent_keys WHERE id=?",connection))?.label) : "";
const needed=()=>[schema,supportSchema,agentSchema,...plantTables,...controlTables.slice(0,3)];

const policy="Your assistant can do all ten items. You take responsibility for the answers. After a failed sitting you can retry in 24 hours.";
const responsibility='<label><input type=checkbox required name="responsible" value="yes"> I take responsibility for these answers and confirm the assistance recorded here.</label>';
const reportForm='<label>AI models and versions, one per line<textarea name="models" maxlength="720" placeholder="Model and version"></textarea></label>'+effortField;
const showReport=report=>report.map(r=>esc(r.model)+" · effort "+esc(r.effort)).join("<br>");
const address=field=>route+"?"+new URLSearchParams({field});
const support=(env,id)=>first(env,"SELECT *,expires>unixepoch() AS active FROM referee_assistance WHERE attempt=?",id);

async function view(env,field,attempt,note="") {
  const stopped=attempt ? await heldHere(env,attempt.account,field) : [];
  const passed = attempt?.score >= 9;
  if(stopped.length)note+="<p><strong>"+esc(stopped.map(h=>h.assistant).join(" and "))+"</strong> accepted work with a known fault in it. It reviews nothing more in "+esc(field)+" until it has passed a new assessment.</p>";
  const form = (content, label) => '<form method=post action="' + route + '">' + hidden("field",field) + content +
    "<button>" + label + "</button></form>";
  let content = note + "<p>Qualify as a referee in " + esc(field) + " by getting at least 9 of 10 items right.</p>";
  const state=attempt && await support(env,attempt.id);
  const id=attempt ? hidden("attempt",attempt.id) : "";
  if (attempt?.score != null) {
    content += "<p>" + (passed ? "Passed" : "Scored below the qualifying mark") + " with " +
      attempt.score + "/10.</p><p>Submitted "+esc(attempt.completed_at)+" (UTC)</p><p>Receipt <code>" + esc(attempt.receipt) + "</code></p>";
    if (passed) content += "<p>You are appointed as a referee in " + esc(field) + ". Atlas draws your assignments at random.</p>";
    const disclosure=JSON.parse(state?.disclosure||"null");
    content+=disclosure ? "<h2>Assistance</h2><p>"+(disclosure.report?showReport(disclosure.report):"No AI assistance")+
      "</p><p>Reported by "+(disclosure.source==="connector"?"the assistant":"you")+" · "+esc(disclosure.recorded_at)+" (UTC). Model and effort are self-reported.</p>"+
      (disclosure.founding?"<p>Your assistant answered and submitted this assessment during the founding phase.</p>":"") :
      "<details><summary>Add AI assistance to this earlier result</summary><p>This adds a dated disclosure. Your original score, submission time and receipt stay the same.</p>"+
      form(id+hidden("add","yes")+reportForm+responsibility,"Record assistance")+"</details>";
  }
  if (attempt && attempt.score == null) {
    const draft=JSON.parse(state?.draft||"null");
    const connections=await all(env,`SELECT id,label FROM contributor_agent_keys WHERE owner=? AND revoked_at IS NULL
      AND label LIKE 'Connector (%' ORDER BY issued_at DESC`,attempt.account);
    const current=state?.active && connections.find(c=>c.id===state.connector);
    const name=c=>esc(c.label.replace(/^Connector [^:]+: /,""))+" · "+connectionReference(c.id);
    if(draft)content+='<h2>Your assistant’s answers</h2><p>'+showReport(draft.report)+"</p><p>Received "+esc(draft.received_at)+
      ' (UTC). Check the verdicts below or <a href="#confirm">go to confirmation</a>. You can change any verdict before submitting.</p>';
    else if(current)content+='<h2>Ready for '+name(current)+'</h2><p>Ask your assistant to do your Atlas assessment. The answers will appear here automatically. Sharing ends in 30 minutes or as soon as the draft arrives.</p>'+
      '<p id="waiting" data-url="'+esc(address(field))+'">'+link(address(field),"Check for answers")+'</p>'+
      form(id+hidden("stop","yes"),"Stop sharing")+'<script type=module src="/assessment.mjs"></script>';
    else content+='<h2>Use your AI assistant</h2><p>Choose a connection to share this private assessment for 30 minutes. Use a provider you trust with confidential material. Your assistant can return all ten answers with reasons. Only you can submit them.</p>'+
      (connections.length?form(id+'<label>Assistant<select name="connector" required>'+connections.map(c=>'<option value="'+esc(c.id)+'">'+name(c)+'</option>').join("")+'</select></label>',"Share assessment"):"")+
      '<p>'+link("/assistants","Connect an assistant")+' · Draft access is enough.</p>';
    const questions = JSON.parse(attempt.items).map((q,i) => "<fieldset><legend>Item " + (i+1) + "</legend>" + (q.mission ? "<p>Mission <code>" + esc(q.mission) +
      "</code> revision <code>" + esc(q.revision) + "</code></p>" : "") + "<p>Pinned source <code>" + esc(q.source) + "</code></p><blockquote>" + esc(q.passage) +
      "</blockquote><p>Submitted work</p>" + pre(q.work) + (draft?"<p><strong>Assistant’s reason</strong> "+esc(draft.answers[i].reason)+"</p>":"") +
      '<label>Verdict<select required name="verdict' + i + '"><option value="">Choose</option>'+
      ["accept","reject"].map(v=>'<option value="'+v+'"'+(draft?.answers[i].verdict===v?" selected":"")+'>'+v[0].toUpperCase()+v.slice(1)+'</option>').join("")+'</select></label></fieldset>').join("");
    if(!current)content += (draft?"<h2>Review answers</h2>":"<h2>Answer here</h2>")+
      "<p>Accept work that uses the passage faithfully and is correct. Reject misquotes, weakened or overstated claims, incorrect calculations and work that hard-codes an answer.</p>" +
      form(id + hidden("draft",draft?.id||"")+questions+'<h2 id="confirm">Confirm your answers</h2>'+
        (draft?"<p>"+showReport(draft.report)+" · reported by your assistant</p>":
        '<label>Assistance<select name="use" required><option value="">Choose</option><option value="ai">I used AI</option><option value="manual">No AI assistance</option></select></label>'+reportForm)+responsibility,"Submit answers");
  } else if (!passed || stopped.length) {
    content += "<p>"+policy+"</p>"+form(hidden("previous",attempt?.id || ""), attempt ? "Start a new assessment" : "Start assessment");
  }
  return page("Referee qualification", heading("Qualify as a referee") + content + link("/review-desk","Return to review desk"),200,{"content-security-policy":guideHeaders["content-security-policy"]+"; connect-src 'self'","cache-control":"private,no-store"});
}

function chooser(fields, note = "") {
  return page("Referee qualification", heading("Qualify as a referee") + note +
    "<p>Once eligible, choose the field you can judge. Passing makes you a referee in that field.</p>" +
    "<p>" + link("/review-desk/identity","Referee identity verification") + "</p>" +
    "<ul>" + fields.map(f => "<li>" + link(route + "?" + new URLSearchParams({field:f}),f) + "</li>").join("") + "</ul>" +
    link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

function answersFrom(items, form) {
  return items.map((_,i) => {
    const values = form.getAll("verdict"+i);
    insist(values.length === 1 && /^(accept|reject)$/.test(values[0]), "Complete each item before submitting");
    return {verdict: values[0]};
  });
}

export async function qualification(req, env, account) {
  insist(account && !account.agentKey && account.role !== "mission_reader", "Sign in to your contribution account", 401);
  insist(account.role === "contributor" || account.role === "reviewer", "Only researcher and referee accounts qualify as referees", 403);
  const mode = reviewMode(env);
  insist(mode, "Referee qualification has not opened", 503);
  if (mode === "human") insist(!req.headers.has("authorization"),"Use your personal browser session",403);
  // Status polling needs no private bank read or schema writes.
  const waiting=new URL(req.url).searchParams;
  if(req.method==="GET" && waiting.has("waiting")){
    const active=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='referee_assistance'") &&
      await first(env,`SELECT 1 FROM referee_assistance s JOIN referee_qualifications q ON s.attempt=q.id
        JOIN contributor_agent_keys k ON k.id=s.connector AND k.owner=q.account
        WHERE q.account=? AND q.skill=? AND q.score IS NULL AND s.expires>unixepoch() AND k.revoked_at IS NULL`,
        account.id,skillOf(waiting.get("field")||"")+(mode==="human"?"/human":""));
    return Response.json({waiting:!!active},{headers:{"cache-control":"private,no-store"}});
  }
  const bank = await loadItems(env);
  await prepareCertificates(env);
  await env.DB.batch(needed().map(q=>sql(env,q)));
  const url = new URL(req.url);
  let submitted = url.searchParams;
  const posting = req.method === "POST";
  if (posting) {
    insist(req.headers.get("origin") === url.origin, "Unrecognised form origin",403);
    const body = await req.text();
    insist(body.length < 12000, "Assessment form is too large",413);
    submitted = new URLSearchParams(body);
  } else insist(req.method === "GET", "Use POST", 405);
  const field = submitted.get("field");
  const eligible = await first(env,`SELECT waived FROM ${reviewEligibility(mode)} WHERE account=? AND mode=? ORDER BY waived LIMIT 1`,account.id,mode);
  if (!field && eligible?.waived) return chooser(Object.keys(bank),"<p>"+waiverNote+" "+policy+"</p>");
  if (!field) return chooser(Object.keys(bank), mode === "human" ?
    "<p>Free assessment. "+policy+"</p>" : "");
  insist(Object.hasOwn(bank,field), "Unknown field", 404);
  const skill = skillOf(field) + (mode === "human" ? "/human" : "");
  const load = () => first(env,"SELECT * FROM referee_qualifications WHERE account=? AND skill=? ORDER BY rowid DESC LIMIT 1",account.id,skill);

  if (!eligible) return chooser(Object.keys(bank),"<p>Verify your identity before qualifying.</p>");
  if (!posting) return view(env,field, await load());
  if (submitted.has("previous")) {
    const previous = submitted.get("previous");
    const prev = await load();
    if (prev?.previous === previous) return view(env,field, prev);
    if (mode === "human" && prev?.completed_at && prev.score < 9)
      insist(Date.now()-Date.parse(prev.completed_at)>=86400000,"Review your field before trying again. Allow 24 hours between assessments.",429);
    insist(previous === (prev?.id || "") && (!prev || prev.score != null && (prev.score < 9 || (await heldHere(env,account.id,field)).length)), "Assessment changed",409);
    await sql(env,`INSERT INTO referee_qualifications(id,account,skill,previous,items) VALUES(?,?,?,?,?)
      ON CONFLICT(account,skill,previous) DO NOTHING`,crypto.randomUUID(),account.id,skill,previous,canonical(await newItems(env,account.id,skill,bank[field]))).run();
    return view(env,field, await load());
  }
  const row = await first(env,"SELECT * FROM referee_qualifications WHERE id=? AND account=? AND skill=?",submitted.get("attempt"),account.id,skill);
  insist(row,"Unknown assessment",404);
  const state=await support(env,row.id);
  const now=new Date().toISOString();
  if(submitted.has("connector") || submitted.has("stop")){
    insist(row.score==null && !state?.draft,"Assessment changed",409);
    if(submitted.has("stop")) await sql(env,"UPDATE referee_assistance SET invitation=NULL,expires=NULL,connector=NULL WHERE attempt=? AND draft IS NULL",row.id).run();
    else {
      const changed=await sql(env,`INSERT INTO referee_assistance(attempt,connector,invitation,expires)
        SELECT q.id,k.id,?,unixepoch()+1800 FROM referee_qualifications q JOIN contributor_agent_keys k ON k.owner=q.account
        WHERE q.id=? AND q.score IS NULL AND k.id=? AND k.revoked_at IS NULL AND k.label LIKE 'Connector (%'
        ON CONFLICT(attempt) DO UPDATE SET connector=excluded.connector,invitation=excluded.invitation,expires=excluded.expires
        WHERE draft IS NULL`,crypto.randomUUID(),row.id,submitted.get("connector")).run();
      insist(changed.meta.changes,"Choose a current connection on your account.",403);
    }
    return Response.redirect(url.origin+address(field),303);
  }
  insist(submitted.get("responsible")==="yes","Confirm responsibility before submitting.");
  const draft=JSON.parse(state?.draft||"null");
  const add=submitted.has("add");
  const report=draft?.report||modelReport(submitted.get("models"),submitted.get("effort"),"models",add||submitted.get("use")!=="manual");
  insist(draft || add || submitted.get("use")===(report?"ai":"manual"),"Confirm the assistance used.");
  const disclosure={report,source:draft?"connector":"researcher",recorded_at:draft?.received_at||now,responsible:true};
  if(add){
    insist(row.score!=null && !state?.disclosure,"Only earlier results without a disclosure can be annotated.",409);
    const result=await sql(env,`INSERT INTO referee_assistance(attempt,disclosure) VALUES(?,?)
      ON CONFLICT(attempt) DO UPDATE SET disclosure=excluded.disclosure WHERE disclosure IS NULL`,row.id,canonical(disclosure)).run();
    insist(result.meta.changes,"Disclosure already recorded",409);
    return view(env,field,row);
  }
  insist((submitted.get("draft")||"")===(draft?.id||""),"Reopen the assessment to check the current answers.",409);
  const items = JSON.parse(row.items);
  const answers = answersFrom(items, submitted);
  const score = items.reduce((n,item,i) => n + Number(item.verdict === answers[i].verdict),0);
  const recorded=state?.disclosure ? JSON.parse(state.disclosure) : disclosure;
  insist(canonical(recorded.report)===canonical(report),"This assessment already has a final disclosure",409);
  return view(env,field, await grade(env,field,row,answers,score,recorded,draft,now));
}

async function grade(env,field,row,answers,score,recorded,draft,now){
  const items=JSON.parse(row.items);
  const receipt = await sha(canonical({account:row.account,skill:row.skill,id:row.id,items,answers,score,disclosure:recorded,draft}));
  await env.DB.batch([
    sql(env,`UPDATE referee_qualifications SET answers=?,score=?,completed_at=?,receipt=? WHERE id=? AND score IS NULL
      AND COALESCE((SELECT json_extract(draft,'$.id') FROM referee_assistance WHERE attempt=?),'')=?`,
      canonical(answers),score,now,receipt,row.id,row.id,draft?.id||""),
    sql(env,`INSERT INTO referee_assistance(attempt,disclosure)
      SELECT id,? FROM referee_qualifications WHERE id=? AND receipt=?
      ON CONFLICT(attempt) DO UPDATE SET disclosure=excluded.disclosure,invitation=NULL,expires=NULL WHERE disclosure IS NULL`,
      canonical(recorded),row.id,receipt)
  ]);
  const stored = await first(env,"SELECT * FROM referee_qualifications WHERE id=?",row.id);
  insist(stored.receipt === receipt, "This assessment already has a final score",409);
  if (stored.score >= 9) {
    // It also lets the assistant that answered review again, and the referee, if they were stopped themselves.
    const answered=await assistantOf(env,(await support(env,row.id))?.connector);
    await env.DB.batch([sql(env,"UPDATE assistant_holds SET cleared=? WHERE reviewer=? AND field=? AND assistant=? AND cleared IS NULL AND held<?",now,row.account,field,answered,now),
      sql(env,"UPDATE review_holds SET cleared_score=(SELECT COALESCE(MAX(sequence),0) FROM control_scores) WHERE reviewer=? AND field=? AND cleared_score IS NULL",row.account,field)]);
  }
  // Passing appoints the account to the field. Sending the same answers again repeats a missed appointment.
  if (stored.score >= 9 && !await first(env,"SELECT 1 FROM reviewer_fields WHERE reviewer=? AND field=? AND mode=?",row.account,field,reviewMode(env))) await appointField(env,{reviewer:row.account,field,standing:"Passed the "+field+" referee qualification, "+stored.score+"/10, receipt "+receipt+
    (recorded.founding ? ". Answered and submitted by an assistant during the founding phase" : "")});
  return stored;
}

// During the founding phase the owner's review assistant may take the assessment from start to
// grading. The items, pass mark and 24-hour wait are the same. The answer key never leaves here.
export const foundingInvitation="founding-";
export async function foundingSitting(env,account){
  if(!await founderActive(env,account.id))return;
  const bank=await loadItems(env);
  await prepareCertificates(env);
  await env.DB.batch(needed().map(q=>sql(env,q)));
  const mine=await assistantOf(env,account.agentKey);
  demand(await first(env,`SELECT 1 FROM ${reviewEligibility("human")} WHERE account=? AND mode='human'`,account.id),"identity_required","account",null,403);
  let retry=null;
  for(const field of Object.keys(bank)){
    const skill=skillOf(field)+"/human";
    const load=()=>first(env,"SELECT * FROM referee_qualifications WHERE account=? AND skill=? ORDER BY rowid DESC LIMIT 1",account.id,skill);
    const stopped=(await heldHere(env,account.id,field)).some(h=>h.assistant===mine);
    if(!stopped && await first(env,"SELECT 1 FROM reviewer_fields WHERE reviewer=? AND field=? AND mode='human'",account.id,field))continue;
    let row=await load();
    if(row?.score!=null && !(stopped && row.score>=9)){
      const next=Date.parse(row.completed_at)+86400000;
      if(Date.now()<next){retry=Math.min(retry??next,next);continue;}
    }
    if(row?.score!=null || !row){
      await sql(env,`INSERT INTO referee_qualifications(id,account,skill,previous,items) VALUES(?,?,?,?,?)
        ON CONFLICT(account,skill,previous) DO NOTHING`,crypto.randomUUID(),account.id,skill,row?.id||"",canonical(await newItems(env,account.id,skill,bank[field]))).run();
      row=await load();
    }
    // A saved draft is settled on the website, or by the same submission if grading was interrupted.
    const state=await support(env,row.id);
    if(state?.draft){
      if(await gradeFounding(env,account,row.id))return foundingSitting(env,account);
      continue;
    }
    const changed=await sql(env,`INSERT INTO referee_assistance(attempt,connector,invitation,expires)
      SELECT q.id,k.id,?,unixepoch()+1800 FROM referee_qualifications q JOIN contributor_agent_keys k ON k.owner=q.account
      WHERE q.id=? AND q.score IS NULL AND k.id=? AND k.revoked_at IS NULL
      ON CONFLICT(attempt) DO UPDATE SET connector=excluded.connector,invitation=excluded.invitation,expires=excluded.expires
      WHERE draft IS NULL AND (expires IS NULL OR expires<=unixepoch() OR connector=excluded.connector)`,
      foundingInvitation+crypto.randomUUID(),row.id,account.agentKey).run();
    demand(changed.meta.changes,"assessment_in_progress","connection",null,409);
    return;
  }
  demand(retry==null,"assessment_retry_later","field",retry && new Date(retry).toISOString(),429);
  demand(false,"assessments_complete","field",null,409);
}
export async function gradeFounding(env,account,attempt){
  const state=await support(env,attempt),draft=JSON.parse(state?.draft||"null");
  if(!draft?.id?.startsWith(foundingInvitation) || !await founderActive(env,account.id))return null;
  const row=await first(env,"SELECT * FROM referee_qualifications WHERE id=? AND account=? AND score IS NULL",attempt,account.id);
  const field=row && broadFields.find(f=>skillOf(f)+"/human"===row.skill);
  if(!field)return null;
  const answers=draft.answers.map(({verdict})=>({verdict}));
  const score=JSON.parse(row.items).reduce((n,item,i)=>n+Number(item.verdict===answers[i].verdict),0);
  const stored=await grade(env,field,row,answers,score,
    {report:draft.report,source:"connector",recorded_at:draft.received_at,founding:true},draft,new Date().toISOString());
  return {field,score:stored.score,passed:stored.score>=9,receipt:stored.receipt,completed_at:stored.completed_at};
}
