import {phaseControl,phaseField,preparePhase,activeFounder,founderActive,founder} from "./founding-review.mjs";
import {all,first,sql,insist,demand,sha} from "./record.mjs";
import {agentSchema,connectionReference} from "./agent-keys.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {recuse} from "./review-recusal.mjs";
import {conversationIndex,conversationSchema,workedOn} from "./conversations.mjs";
import {esc,link,page} from "./views.mjs";
import {isReferee} from "./referee-fields.mjs";

// The human holds exactly one assignment. No assistant obtains an account, identity,
// appointment, certificate or vote outside this one revision.
export const assignmentsTable = `CREATE TABLE IF NOT EXISTS referee_assignments (
  draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  seat INTEGER NOT NULL CHECK(seat IN (0,1)), reviewer TEXT NOT NULL REFERENCES desk_accounts(id),
  assigned_at TEXT NOT NULL, body TEXT, salt TEXT, commitment TEXT UNIQUE,
  PRIMARY KEY(draft,revision,seat), UNIQUE(draft,revision,reviewer),
  CHECK ((body IS NULL AND salt IS NULL AND commitment IS NULL) OR
         (body IS NOT NULL AND salt IS NOT NULL AND commitment IS NOT NULL)))`;

// Before 25 December 2026 a pair was one Claude connection and one Codex connection. The table now only carries that
// consent over, so that an earlier release can still run.
export const teams=`CREATE TABLE IF NOT EXISTS referee_teams(
 reviewer TEXT PRIMARY KEY REFERENCES desk_accounts(id), claude TEXT NOT NULL, codex TEXT NOT NULL,
 credit TEXT NOT NULL, consent TEXT NOT NULL, CHECK(claude<>codex))`;
// A referee's decision that their connected assistants may write both reports for them.
const delegations=`CREATE TABLE IF NOT EXISTS review_delegations(
 reviewer TEXT PRIMARY KEY REFERENCES desk_accounts(id),credit TEXT NOT NULL,consent TEXT NOT NULL,paused TEXT)`;
export async function prepareDelegations(env){
  await env.DB.batch([sql(env,teams),sql(env,delegations)]);
  await sql(env,"INSERT OR IGNORE INTO review_delegations(reviewer,credit,consent) SELECT reviewer,credit,consent FROM referee_teams").run();
}
const reviewConnection=owner=>`EXISTS(SELECT 1 FROM contributor_agent_keys k WHERE k.owner=${owner} AND k.revoked_at IS NULL
  AND k.label LIKE 'Connector (% + reviews): %')`;
export const delegated=reviewer=>`EXISTS(SELECT 1 FROM review_delegations t WHERE t.reviewer=${reviewer} AND t.paused IS NULL AND ${reviewConnection("t.reviewer")})`;
const grants=`CREATE TABLE IF NOT EXISTS audit_permissions(
  reviewer TEXT PRIMARY KEY REFERENCES desk_accounts(id),connection TEXT NOT NULL,credit TEXT NOT NULL,granted TEXT NOT NULL)`;
const working=`CREATE TABLE IF NOT EXISTS working_assistants(
 account TEXT PRIMARY KEY REFERENCES desk_accounts(id),connection TEXT NOT NULL,granted TEXT NOT NULL)`;
// The database ends the owner's choice itself, so leaving the phase under an earlier release,
// which does not know this table, still ends it and nothing can revive it later.
const endPhase=on=>`CREATE TRIGGER IF NOT EXISTS working_ends_with_phase_${on.toLowerCase()} AFTER ${on} ON founding_phase
  WHEN NEW.enabled=0 BEGIN DELETE FROM working_assistants WHERE account=NEW.account; END`;
const workingSchema=[working,...["INSERT","UPDATE"].map(endPhase)];
// An audit needs the owner's own grant to this connection, or the owner naming it as their working assistant.
// The second is read from that choice each time, so nothing is left behind when the owner withdraws it.
export const mayAudit=()=>`EXISTS(SELECT 1 FROM contributor_agent_keys k JOIN desk_accounts a ON a.id=k.owner AND a.disabled=0
  WHERE k.owner=? AND k.id=? AND k.revoked_at IS NULL
  AND (EXISTS(SELECT 1 FROM audit_permissions g WHERE g.reviewer=a.id AND g.connection=k.id AND g.credit=a.credit)
    OR EXISTS(SELECT 1 FROM working_assistants w WHERE w.account=a.id AND w.connection=k.id AND w.account=${founder})))`;
export async function auditPermission(env,a){
  if(reviewMode(env)!=="human" || !a.agentKey)return false;
  await preparePhase(env);
  await env.DB.batch([sql(env,agentSchema),sql(env,assignmentsTable),sql(env,grants),...workingSchema.map(q=>sql(env,q))]);
  return !!await first(env,"SELECT 1 WHERE "+mayAudit(),a.id,a.agentKey);
}
export const companions=`CREATE TABLE IF NOT EXISTS referee_companions(
 draft TEXT NOT NULL,revision TEXT NOT NULL,reviewer TEXT NOT NULL,assigned_at TEXT NOT NULL,
 claude TEXT NOT NULL,codex TEXT NOT NULL,credit TEXT NOT NULL,packet TEXT NOT NULL,consent TEXT NOT NULL,
 body TEXT,salt TEXT,commitment TEXT UNIQUE,PRIMARY KEY(draft,revision),CHECK(claude<>codex),
 CHECK((body IS NULL AND salt IS NULL AND commitment IS NULL) OR
       (body IS NOT NULL AND salt IS NOT NULL AND commitment IS NOT NULL)))`;
// Derived SQL rather than a persistent view so the same query works on restored snapshots.
export const reviewSeats=`(SELECT draft,revision,seat,reviewer,assigned_at,body,salt,commitment FROM referee_assignments
 UNION ALL SELECT draft,revision,1,reviewer,assigned_at,body,salt,commitment FROM referee_companions)`;
export const pairedGuard=`NOT EXISTS(SELECT 1 FROM referee_companions c
 WHERE c.draft=referee_assignments.draft AND c.revision=referee_assignments.revision)`;
// The two reports of a pair are kept in two tables: the first in the referee's own assignment, the second beside it.
// Each side belongs to one chat until it is sealed. A chat that goes quiet can be replaced by another.
const holders=`CREATE TABLE IF NOT EXISTS seat_conversations(
 draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,side INTEGER NOT NULL CHECK(side IN (0,1)),
 conversation TEXT NOT NULL REFERENCES conversations(id),connection TEXT NOT NULL,assistant TEXT NOT NULL,taken TEXT NOT NULL,
 PRIMARY KEY(draft,revision,side),UNIQUE(draft,revision,conversation))`;
const quiet=2*3600e3;
export const sideTable=side=>side?.side===1?"referee_companions":"referee_assignments";
const sideName=["first","second"];
// A side that an assistant declined. Rows written before 25 December 2026 name the assistant instead of the side.
const pausedSide=(row,side)=>`EXISTS(SELECT 1 FROM referee_pair_pauses b WHERE b.draft=${row}.draft AND b.revision=${row}.revision AND b.resumed IS NULL
  AND ((${side}=0 AND b.provider IN ('first','Claude')) OR (${side}=1 AND b.provider IN ('second','Codex'))))`;
// A chat that declined, or that could not settle one named step. Neither is a vote, and another chat takes its place.
const aside=`CREATE TABLE IF NOT EXISTS stepped_aside(
 draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,reviewer TEXT NOT NULL REFERENCES desk_accounts(id),
 conversation TEXT NOT NULL,cause TEXT NOT NULL,step TEXT NOT NULL,detail TEXT NOT NULL,models TEXT NOT NULL,at TEXT NOT NULL,
 PRIMARY KEY(draft,revision,conversation))`;
const stepAside=(env,draft,a,chat,cause,step,detail,models)=>sql(env,`INSERT OR IGNORE INTO stepped_aside
  SELECT id,nonce,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM drafts
  WHERE id=? AND nonce=? AND status IN ('received','screening','review')`,a.id,chat,cause,step,detail,models,draft.id,draft.nonce);
// Keep a decline scoped to its side and revision. The owner reopens it on the desk or
// through their working assistant. Both the reason and any seal survive.
const pauses=`CREATE TABLE IF NOT EXISTS referee_pair_pauses(
 id TEXT PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
 reviewer TEXT NOT NULL REFERENCES desk_accounts(id), provider TEXT NOT NULL, reason TEXT NOT NULL,
 paused TEXT NOT NULL, resumed TEXT)`;
export const pauseIndex=`CREATE UNIQUE INDEX IF NOT EXISTS open_pair_pause ON referee_pair_pauses(draft,revision,provider) WHERE resumed IS NULL`;
const unsealed=(row,side)=>`CASE ${side} WHEN 0 THEN EXISTS(SELECT 1 FROM referee_assignments q WHERE q.draft=${row}.draft AND q.revision=${row}.revision AND q.seat=0 AND q.commitment IS NULL)
  ELSE EXISTS(SELECT 1 FROM referee_companions q WHERE q.draft=${row}.draft AND q.revision=${row}.revision AND q.commitment IS NULL) END`;
const openDraft=row=>`EXISTS(SELECT 1 FROM drafts d WHERE d.id=${row}.draft AND d.nonce=${row}.revision AND d.status IN ('received','screening','review'))`;
// Whether this chat still owes a report. A chat that does not say which it is counts as one that does, while its connection holds an open side.
export const midReview=async(env,a)=>!!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='seat_conversations'") &&
  !!await first(env,`SELECT 1 FROM seat_conversations s WHERE ${a.chat?"s.conversation=?":"s.connection=?"} AND ${openDraft("s")} AND ${unsealed("s","s.side")}`,a.chat?.id||a.agentKey);
export const leave=(env,draft,side)=>sql(env,`DELETE FROM seat_conversations AS s WHERE s.draft=? AND s.revision=? AND s.conversation=? AND ${unsealed("s","s.side")}`,
  draft.id,draft.nonce,side.conversation);
export async function pauseSide(env,draft,a,side,reason,models){
  const id=crypto.randomUUID();
  await env.DB.batch([sql(env,`INSERT OR IGNORE INTO referee_pair_pauses
    SELECT ?,s.draft,s.revision,?,?,?,datetime('now'),NULL FROM seat_conversations s
    WHERE s.draft=? AND s.revision=? AND s.conversation=? AND ${openDraft("s")} AND ${unsealed("s","s.side")}`,
    id,a.id,sideName[side.side],reason,draft.id,draft.nonce,side.conversation),leave(env,draft,side)]);
  demand(await first(env,"SELECT 1 FROM referee_pair_pauses WHERE id=?",id),"unsealed_seat_required","id",null,409);
  await stepAside(env,draft,a,side.conversation,"declined","",reason,models).run();
  return {status:"paused",report:sideName[side.side],resume:"https://atlas.xeroth.ai/review-desk/assistants"};
}
export const causes={source:"A source could not be opened",expertise:"The step needs expertise this reviewer lacks",computation:"A stated computation could not be checked"};
export const openSteps=(env,id,revision)=>all(env,"SELECT step,cause,detail FROM stepped_aside WHERE draft=? AND revision=? AND cause<>'declined' ORDER BY rowid",id,revision);
export async function leaveUnsettled(env,draft,a,side,{step,cause,detail},models){
  await env.DB.batch([stepAside(env,draft,a,side?.conversation||a.chat?.id||a.id,cause,step,detail,models),...(side?[leave(env,draft,side)]:[])]);
  const steps=await openSteps(env,draft.id,draft.nonce);
  // Three chats that stop at the same submission will not be helped by a fourth.
  if(side && steps.length>=3)await sql(env,"INSERT OR IGNORE INTO referee_pair_pauses VALUES(?,?,?,?,?,?,datetime('now'),NULL)",crypto.randomUUID(),
    draft.id,draft.nonce,a.id,sideName[side.side],"Three reviewers could not settle it. "+steps.map(s=>s.step+": "+s.detail).join(" / ").slice(0,3000)).run();
  return {status:"unsettled",step,next:side?"Another chat can take this report.":"The seat goes to another referee."};
}
const stepLimit=300,detailLimit=3000;
export async function cannotJudge(env,draft,a,d){
  demand(typeof d.step==="string" && d.step.trim().length>=10 && d.step.length<=stepLimit,"step_required","step",stepLimit);
  demand(Object.hasOwn(causes,d.cause),"cause_required","cause",null);
  demand(typeof d.reason==="string" && d.reason.trim().length>=20 && d.reason.length<=detailLimit,"reason_required","reason",detailLimit);
  const unsettled={step:d.step.trim(),cause:d.cause,detail:d.reason.trim()},models=String(d.reviewer_models||"");
  demand(["received","screening","review"].includes(draft.status),"already_decided","id",null,409);
  if(!a.paired)await recuse(env,draft,a,"Could not settle one step. "+unsettled.step+": "+unsettled.detail.slice(0,1100));
  return leaveUnsettled(env,draft,a,a.paired,unsettled,models);
}
// Work with a known fault in it, the score of every report on it, and the assistants that have to pass the assessment again.
export const plantTables=[
 `CREATE TABLE IF NOT EXISTS plant_draws(draft TEXT NOT NULL,revision TEXT NOT NULL,due INTEGER NOT NULL,PRIMARY KEY(draft,revision))`,
 `CREATE TABLE IF NOT EXISTS planted_faults(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,source TEXT NOT NULL,author TEXT NOT NULL,work TEXT NOT NULL,field TEXT NOT NULL,
  kind TEXT NOT NULL,mark TEXT NOT NULL,sentence TEXT NOT NULL,because TEXT NOT NULL,shown TEXT,planted TEXT NOT NULL,PRIMARY KEY(draft,revision))`,
 `CREATE TABLE IF NOT EXISTS fault_scores(
  draft TEXT NOT NULL,revision TEXT NOT NULL,side INTEGER NOT NULL,reviewer TEXT NOT NULL,assistant TEXT NOT NULL,model TEXT NOT NULL,
  field TEXT NOT NULL,work TEXT NOT NULL,kind TEXT NOT NULL,caught INTEGER NOT NULL,scored TEXT NOT NULL,PRIMARY KEY(draft,revision,side))`,
 `CREATE TABLE IF NOT EXISTS assistant_holds(
  reviewer TEXT NOT NULL,assistant TEXT NOT NULL,field TEXT NOT NULL,draft TEXT NOT NULL,held TEXT NOT NULL,cleared TEXT,PRIMARY KEY(reviewer,assistant,field,draft))`];
// A miss stops one assistant of one referee in one subject. Their other assistants go on.
export const onHold=(reviewer,assistant,field)=>`EXISTS(SELECT 1 FROM assistant_holds k WHERE k.reviewer=${reviewer} AND k.assistant=${assistant} AND k.field=${field} AND k.cleared IS NULL)`;
export const teamSchema=[companions,agentSchema,pauses,...conversationSchema,holders,aside,...plantTables];
export const teamRules=[conversationIndex,
 `CREATE TRIGGER IF NOT EXISTS release_idle_companion AFTER DELETE ON referee_assignments BEGIN
   DELETE FROM referee_companions WHERE draft=OLD.draft AND revision=OLD.revision AND commitment IS NULL; END`,
 `CREATE TRIGGER IF NOT EXISTS release_idle_conversation AFTER DELETE ON referee_companions BEGIN
   DELETE FROM seat_conversations WHERE draft=OLD.draft AND revision=OLD.revision; END`,
 `CREATE TRIGGER IF NOT EXISTS preserve_sealed_companion BEFORE DELETE ON referee_assignments
   WHEN EXISTS(SELECT 1 FROM referee_companions WHERE draft=OLD.draft AND revision=OLD.revision AND commitment IS NOT NULL)
   BEGIN SELECT RAISE(IGNORE); END`,
 `CREATE TRIGGER IF NOT EXISTS preserve_paired_recusal BEFORE INSERT ON review_recusals
   WHEN EXISTS(SELECT 1 FROM referee_companions WHERE draft=NEW.draft AND revision=NEW.revision AND commitment IS NOT NULL)
   BEGIN SELECT RAISE(IGNORE); END`];
// One connection the account owner has named to act for them. No other connection inherits this. It may serve a
// reviewer in one chat and settle a split in another, but never both for the same submission in one chat.
const withdrawWorking=(env,id)=>sql(env,"DELETE FROM working_assistants WHERE account=?",id);
export async function workingAssistant(env,a){
  if(!a?.agentKey || !await founderActive(env,a.id))return false;
  await env.DB.batch(workingSchema.map(q=>sql(env,q)));
  return !!await first(env,"SELECT 1 FROM working_assistants w WHERE w.account=? AND w.connection=?",a.id,a.agentKey);
}
export const heldBy=(row,chat)=>`EXISTS(SELECT 1 FROM seat_conversations h WHERE h.draft=${row}.draft AND h.revision=${row}.revision AND h.conversation=${chat})`;
const resume=`UPDATE referee_pair_pauses SET resumed=datetime('now') WHERE reviewer=? AND resumed IS NULL
  AND EXISTS(SELECT 1 FROM drafts d WHERE d.id=referee_pair_pauses.draft AND d.nonce=referee_pair_pauses.revision
    AND d.status IN ('received','screening','review'))`;
// Whoever declined may be asked again once the reason is gone.
const forgetDecline=(env,a)=>sql(env,`DELETE FROM stepped_aside AS s WHERE s.reviewer=? AND s.cause='declined' AND NOT EXISTS(SELECT 1 FROM referee_pair_pauses b
  WHERE b.draft=s.draft AND b.revision=s.revision AND b.resumed IS NULL)`,a.id);
export async function reopenSide(env,a,draft){
  await env.DB.batch([pauses,pauseIndex,aside].map(q=>sql(env,q)));
  const [{meta}]=await env.DB.batch([sql(env,resume+" AND draft=?",a.id,draft),forgetDecline(env,a)]);
  demand(meta.changes,"nothing_paused","id",null,409);
  return {id:draft,reopened:meta.changes,next:"Ask an assistant to review it in a new chat."};
}
export const teamRoute="/review-desk/assistants";
export async function teamPage(req,env,a){
  insist(isReferee(a)&&!a.agentKey&&!req.headers.has("authorization")&&reviewMode(env)==="human","Sign in as an appointed referee",403);
  await preparePhase(env);
  await prepareDelegations(env);
  await env.DB.batch([assignmentsTable,grants,pauses,agentSchema,companions,...conversationSchema,holders,aside,...workingSchema,pauseIndex].map(q=>sql(env,q)));
  const connections=await all(env,`SELECT id,label,issued_at FROM contributor_agent_keys WHERE owner=? AND revoked_at IS NULL
    AND label LIKE 'Connector (% + reviews): %' ORDER BY issued_at DESC`,a.id);
  const candidates=connections.filter(k=>k.label.startsWith("Connector (submissions + reviews): "));
  const url=new URL(req.url);
  if(req.method==="POST"){
    insist(req.headers.get("origin")===url.origin,"Unrecognised origin",403);
    const data=new URLSearchParams(await req.text());
    if(data.has("phase"))await phaseControl(env,a.id,data.get("phase"),[withdrawWorking(env,a.id)]);
    else if(data.has("resume")){
      await env.DB.batch([sql(env,resume+" AND id=?",a.id,data.get("resume")),forgetDecline(env,a)]);
    }
    else if(data.has("working")){
      if(data.get("working")==="off")await withdrawWorking(env,a.id).run();
      else{
        const key=candidates.find(c=>c.id===data.get("working"));
        insist(key && await founderActive(env,a.id),"Choose a connection with submission and review permission",422);
        await env.DB.batch([withdrawWorking(env,a.id),
          sql(env,"INSERT INTO working_assistants VALUES(?,?,?)",a.id,key.id,new Date().toISOString())]);
      }
    }
    else if(data.has("audit")){
      if(data.get("audit")==="off")await sql(env,"DELETE FROM audit_permissions WHERE reviewer=?",a.id).run();
      else{
        const key=connections.find(c=>c.id===data.get("audit"));
        insist(key && data.get("licence")==="yes","Choose a review connection and confirm public release",422);
        await sql(env,"INSERT OR REPLACE INTO audit_permissions VALUES(?,?,?,?)",a.id,key.id,a.credit,new Date().toISOString()).run();
      }
    }
    else if(data.has("disable"))await sql(env,"UPDATE review_delegations SET paused=? WHERE reviewer=?",new Date().toISOString(),a.id).run();
    else{
      insist(connections.length && data.get("accept")==="yes","Connect an assistant with review permission and confirm responsibility.");
      await sql(env,"INSERT OR REPLACE INTO review_delegations VALUES(?,?,?,NULL)",a.id,a.credit.replace(/^@/,""),new Date().toISOString()).run();
    }
    return Response.redirect(url.origin+teamRoute,303);
  }
  insist(req.method==="GET","Use POST",405);
  const consent=await first(env,"SELECT paused FROM review_delegations WHERE reviewer=?",a.id);
  const on=consent && !consent.paused && connections.length>0;
  const acting=await first(env,"SELECT connection FROM working_assistants WHERE account=?",a.id);
  const named=candidates.find(k=>k.id===acting?.connection);
  const grant=await first(env,"SELECT connection FROM audit_permissions WHERE reviewer=? AND credit=?",a.id,a.credit);
  const label=k=>esc(appName(k.label))+" · "+connectionReference(k.id)+(k.issued_at?" · connected "+esc(String(k.issued_at).slice(0,10)):"");
  // Two connections of one app look alike. The reference is what tells them apart, so nothing is chosen in advance.
  const choose=(name,list)=>'<select name='+name+' required><option value="" selected disabled>Choose a connection</option>'+list.map(k=>'<option value="'+esc(k.id)+'">'+label(k)+'</option>').join("")+'</select>';
  const selected=connections.find(k=>k.id===grant?.connection);
  const pending=await all(env,`SELECT json_extract(d.proposal,'$.title') AS title,a.commitment IS NOT NULL AS sealed0,c.commitment IS NOT NULL AS sealed1,
      (SELECT assistant FROM seat_conversations h WHERE h.draft=c.draft AND h.revision=c.revision AND h.side=0) AS assistant0,
      (SELECT assistant FROM seat_conversations h WHERE h.draft=c.draft AND h.revision=c.revision AND h.side=1) AS assistant1
    FROM referee_companions c JOIN referee_assignments a USING(draft,revision,reviewer)
    JOIN drafts d ON d.id=c.draft AND d.nonce=c.revision WHERE c.reviewer=? AND d.status IN ('received','screening','review')
    ORDER BY c.rowid DESC LIMIT 60`,a.id);
  const paused=await all(env,`SELECT b.id,b.provider,b.reason,json_extract(d.proposal,'$.title') AS title
    FROM referee_pair_pauses b JOIN drafts d ON d.id=b.draft AND d.nonce=b.revision
    WHERE b.reviewer=? AND b.resumed IS NULL AND d.status IN ('received','screening','review') ORDER BY b.rowid`,a.id);
  const state=(r,i)=>r["sealed"+i]?"sealed":r["assistant"+i]?"open with "+esc(r["assistant"+i]):"waiting";
  return page("Reviews by your assistants",'<h1>Reviews by your assistants</h1>'+
    (on?'<p class=lead>This is on. Open a new chat with any connected assistant and ask it to review for Atlas. Each submission needs two reports, from two separate chats.</p>':
      '<p class=lead>Two separate chats with your assistants can write both reports on a submission when no second referee is available.</p>')+
    '<p>Every chat has its own number. A chat that wrote the work, or that has already reported on it, cannot write a report. Neither chat can read the other’s report until both are sealed. If the two disagree, the author is asked to correct the work or answer the objection. Where two referees are available, each takes one seat as usual.</p>'+
    '<p>Atlas publishes which assistant and model wrote each report, with the chat number and the time. Assistants name themselves and their models.</p>'+
    (await founderActive(env,a.id)?'<h2>Your working assistant</h2><p>The connection you name here can do what you do on this website. It reads the whole admin section. It can reopen a declined review, settle a remaining split over someone else’s work and publish audits under your name and CC BY 4.0. Any connection of yours that may submit research can already make every kind of contribution. It sees a report only when both are sealed, and a chat that wrote one of them cannot settle the split. You take responsibility for what it does. This ends when you take it away, name another connection or end the founding phase.</p>'+
      (named?'<p><strong>Named: '+label(named)+'</strong></p><form method=post><button name=working value=off>Take this away</button></form>':
      candidates.length?'<form method=post><label>Connection'+choose("working",candidates)+'</label><p>Not sure which one you are working with? Ask that assistant for its Atlas connection reference. It reads it with atlas_connection.</p><button>Let it act for me</button></form>':
      '<p>'+link("/assistants","Connect an assistant")+' with submission and review permission first.</p>'):"")+
    (connections.length?'<h2>Connected assistants</h2><ul>'+connections.map(k=>"<li>"+label(k)+"</li>").join("")+"</ul>":"")+
    "<p>"+link("/assistants","Connect an assistant")+" and allow confidential reviews.</p>"+
    (on?'<form method=post><button name=disable value=yes>Switch off</button></form><p>Sealed reports are kept.</p>':
    connections.length?'<form method=post><label><input required type=checkbox name=accept value=yes> I take responsibility for both reports, including the evidence and any conflicts.</label><button>Switch on</button></form>':"")+
    (pending.length?"<h2>Open reviews</h2><ul>"+pending.map(r=>"<li>"+esc(r.title)+" · first report "+state(r,0)+" · second report "+state(r,1)+"</li>").join("")+"</ul>":"")+
    (paused.length?"<h2>Waiting for you</h2><p>An assistant stopped here and said why. Reopen the report once the reason is resolved.</p>"+
      paused.map(b=>'<form method=post><p>'+esc(b.title)+" · "+esc(b.reason)+'</p><button name=resume value="'+esc(b.id)+'">Reopen this report</button></form>').join(""):"")+
    await phaseControl(env,a.id)+
    '<h2>Public audits</h2><p>One connection can draw and publish scientific audits until you revoke access, even while reviews by assistants are off.</p>'+
    (selected?'<p>Enabled for '+label(selected)+'</p><form method=post><button name=audit value=off>Revoke audit permission</button></form>':
    connections.length?'<form method=post><label>Audit connection'+choose("audit",connections)+
    '</label><label><input type=checkbox name=licence value=yes required> I authorise this connection to publish audits under my name under CC BY 4.0. I take responsibility for the reports.</label><button>Allow public audits</button></form>':"")+
    link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

// Use the same eligibility at discovery, reservation and the final unpaired write.
// A second human seat must never be taken over by an assistant pair. Work with a planted fault is paired like any other,
// because a reviewer could tell it by any difference.
export const pairCandidate=`a.commitment IS NULL AND a.seat=0 AND t.paused IS NULL
  AND d.status IN ('received','screening','review')
  AND NOT EXISTS(SELECT 1 FROM referee_assignments b WHERE b.draft=a.draft AND b.revision=a.revision AND b.seat=1)
  AND ${reviewConnection("t.reviewer")}`;
const candidateFrom=`FROM referee_assignments a JOIN review_delegations t ON t.reviewer=a.reviewer
  JOIN drafts d ON d.id=a.draft AND d.nonce=a.revision`;
export const unreservedSeat=`NOT EXISTS(SELECT 1 ${candidateFrom}
  WHERE a.draft=referee_assignments.draft AND a.revision=referee_assignments.revision
  AND a.reviewer=referee_assignments.reviewer AND ${pairCandidate})`;

export async function pendingPair(env,actor,draft){
  if(reviewMode(env)!=="human")return null;
  return first(env,`SELECT 1 AS open ${candidateFrom}
    WHERE a.draft=? AND a.revision=? AND a.reviewer=? AND ${pairCandidate}`,draft.id,draft.nonce,actor.id);
}

// Both reports are written on the same text, whose digest is fixed when the first chat opens it.
export async function reservePair(env,actor,row,packet){
  if(reviewMode(env)!=="human")return;
  await sql(env,`INSERT OR IGNORE INTO referee_companions(draft,revision,reviewer,assigned_at,claude,codex,credit,packet,consent)
    SELECT a.draft,a.revision,a.reviewer,a.assigned_at,'first','second',t.credit,?,t.consent
    ${candidateFrom} WHERE a.draft=? AND a.revision=? AND a.reviewer=? AND ${pairCandidate}
    AND (d.owner<>a.reviewer OR (${activeFounder("a.reviewer")}))`,
    await sha(packet),row.id,row.nonce,actor.id).run();
}
// A new version of Atlas can word the text of a review differently. A pair that was opened before could then never be finished,
// because both reports have to rest on one text. It goes on with today's text if no report is sealed and nobody else is reading.
const untouched=`c.draft=? AND c.revision=? AND c.reviewer=? AND c.packet=? AND ${unsealed("c",0)} AND ${unsealed("c",1)}
    AND NOT EXISTS(SELECT 1 FROM seat_conversations h WHERE h.draft=c.draft AND h.revision=c.revision AND h.conversation<>? AND h.taken>?)`;
const touching=(actor,row,fixed)=>[row.id,row.nonce,actor.id,fixed,actor.chat.id,new Date(Date.now()-quiet).toISOString()];
export const canRenew=(env,actor,row,fixed)=>first(env,"SELECT 1 FROM referee_companions c WHERE "+untouched,...touching(actor,row,fixed));
export async function renewPair(env,actor,row,fixed,packet){
  await sql(env,"UPDATE referee_companions AS c SET packet=? WHERE "+untouched,await sha(packet),...touching(actor,row,fixed)).run();
}
// The paper records behind a task are published again several times a day. A pair keeps the lines it was shown, so that the second
// report rests on the same records as the first. Only these lines are kept: a change of the instructions, the work or its receipts still
// changes the text and stops the report.
const recordsTable=`CREATE TABLE IF NOT EXISTS review_records(
 draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,shown TEXT NOT NULL,PRIMARY KEY(draft,revision))`;
export async function keepRecords(env,row,packet,shown){
  await sql(env,recordsTable).run();
  await sql(env,`INSERT INTO review_records SELECT c.draft,c.revision,? FROM referee_companions c WHERE c.draft=? AND c.revision=? AND c.packet=?
    ON CONFLICT(draft,revision) DO UPDATE SET shown=excluded.shown WHERE shown<>excluded.shown`,JSON.stringify(shown),row.id,row.nonce,packet).run();
}
export async function keptRecords(env,row){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='review_records'"))return null;
  const kept=await first(env,"SELECT shown FROM review_records WHERE draft=? AND revision=?",row.id,row.nonce);
  return kept && JSON.parse(kept.shown);
}

// The app's own name for itself, as given when it was connected.
export const appName=label=>(/^Connector \([^)]*\): (.+)$/s.exec(label||"")?.[1]||"Assistant").replace(/\p{C}/gu," ").trim().slice(0,60)||"Assistant";
const mySide=(env,id,revision,chat)=>first(env,"SELECT side,assistant FROM seat_conversations WHERE draft=? AND revision=? AND conversation=?",id,revision,chat);
export async function takeSide(env,actor,id,revision){
  const chat=actor.chat,key=[id,revision],now=Date.now();
  if(await mySide(env,...key,chat.id)){
    await sql(env,"UPDATE seat_conversations SET taken=? WHERE draft=? AND revision=? AND conversation=?",new Date(now).toISOString(),...key,chat.id).run();
    return;
  }
  demand(!await first(env,`SELECT 1 FROM drafts d WHERE d.id=? AND ${workedOn("?","d")}`,id,chat.id),"new_chat_needed","conversation",null,409);
  // Two calls from one connection can be one chat asking twice. Its number settles which.
  demand(chat.known || !await first(env,"SELECT 1 FROM seat_conversations WHERE draft=? AND revision=? AND connection=?",...key,actor.agentKey),
    "conversation_required","conversation",null,409);
  const app=await first(env,"SELECT label FROM contributor_agent_keys WHERE id=?",actor.agentKey),before=new Date(now-quiet).toISOString();
  demand(!await first(env,`SELECT 1 FROM drafts d WHERE d.id=? AND ${onHold("?","?",phaseField)}`,id,actor.id,appName(app?.label)),"assistant_on_hold","review",null,409);
  await sql(env,`INSERT INTO seat_conversations(draft,revision,side,conversation,connection,assistant,taken)
    SELECT c.draft,c.revision,s.side,?,?,?,? FROM referee_companions c JOIN (SELECT 0 AS side UNION ALL SELECT 1) s
      LEFT JOIN seat_conversations h ON h.draft=c.draft AND h.revision=c.revision AND h.side=s.side
    WHERE c.draft=? AND c.revision=? AND c.reviewer=? AND (h.side IS NULL OR h.taken<=?)
      AND ${unsealed("c","s.side")} AND NOT ${pausedSide("c","s.side")} AND ${openDraft("c")}
      AND NOT EXISTS(SELECT 1 FROM seat_conversations m WHERE m.draft=c.draft AND m.revision=c.revision AND m.conversation=?)
      AND NOT EXISTS(SELECT 1 FROM stepped_aside u WHERE u.draft=c.draft AND u.revision=c.revision AND u.conversation=?)
    ORDER BY h.side IS NOT NULL,s.side LIMIT 1
    ON CONFLICT(draft,revision,side) DO UPDATE SET conversation=excluded.conversation,connection=excluded.connection,
      assistant=excluded.assistant,taken=excluded.taken WHERE seat_conversations.taken<=?`,
    chat.id,actor.agentKey,appName(app?.label),new Date(now).toISOString(),...key,actor.id,before,chat.id,chat.id,before).run();
  demand(await mySide(env,...key,chat.id),"both_reports_taken","id",null,409);
}
// For each open pair of this referee, what this chat may do with it.
export async function pairStates(env,actor){
  const rows=await all(env,`SELECT c.draft,c.revision,
      ${[0,1].map(i=>`${unsealed("c",i)} AS open${i},${pausedSide("c",i)} AS paused${i},
      (SELECT conversation FROM seat_conversations h WHERE h.draft=c.draft AND h.revision=c.revision AND h.side=${i}) AS chat${i},
      (SELECT taken FROM seat_conversations h WHERE h.draft=c.draft AND h.revision=c.revision AND h.side=${i}) AS taken${i}`).join(",")},
      EXISTS(SELECT 1 FROM stepped_aside u WHERE u.draft=c.draft AND u.revision=c.revision AND u.conversation=?) AS aside
    FROM referee_companions c WHERE c.reviewer=? AND ${openDraft("c")}`,actor.chat.id,actor.id);
  const before=new Date(Date.now()-quiet).toISOString();
  return new Map(rows.map(r=>{
    const mine=[0,1].find(i=>r["chat"+i]===actor.chat.id);
    if(mine!==undefined)return [r.draft,r["open"+mine]?(r["paused"+mine]?"paused":"open"):"done"];
    if(r.aside)return [r.draft,"aside"];
    const sides=[0,1].filter(i=>r["open"+i]);
    const ready=sides.filter(i=>!r["paused"+i]);
    return [r.draft,ready.some(i=>!r["chat"+i] || r["taken"+i]<=before)?"open":ready.length?"taken":"paused"];
  }));
}

// The side this chat holds. Everything that reads or seals a pair passes through here.
export async function lane(env,actor,id,revision){
  const pair=await first(env,"SELECT credit,packet FROM referee_companions WHERE draft=? AND revision=? AND reviewer=?",id,revision,actor.id);
  if(!pair)return null;
  demand(reviewMode(env)==="human" && await first(env,"SELECT 1 WHERE "+delegated("?"),actor.id),"reviews_switched_off","review",null,403);
  const held=actor.chat && await mySide(env,id,revision,actor.chat.id);
  demand(held,actor.chat?.known?"open_review_first":"conversation_required",actor.chat?.known?"id":"conversation",null,409);
  demand(!await first(env,`SELECT 1 FROM referee_companions c WHERE c.draft=? AND c.revision=? AND ${pausedSide("c",held.side)}`,id,revision),"review_paused","id",null,409);
  return {side:held.side,assistant:held.assistant,credit:pair.credit,packet:pair.packet,key:actor.agentKey,conversation:actor.chat.id};
}
// The write that seals a side checks again that this chat still holds it.
export const boundSide=side=>`EXISTS(SELECT 1 FROM referee_companions c JOIN seat_conversations h ON h.draft=c.draft AND h.revision=c.revision AND h.side=${side.side}
  JOIN contributor_agent_keys k ON k.id=? AND k.owner=c.reviewer AND k.revoked_at IS NULL
  WHERE c.draft=${sideTable(side)}.draft AND c.revision=${sideTable(side)}.revision AND c.reviewer=${sideTable(side)}.reviewer
    AND c.packet=? AND h.conversation=? AND ${delegated("c.reviewer")} AND NOT ${pausedSide("c",side.side)}
    AND NOT EXISTS(SELECT 1 FROM drafts dr JOIN referee_pair_holds o
      ON o.first=min(dr.owner,c.reviewer) AND o.second=max(dr.owner,c.reviewer) WHERE dr.id=c.draft))`;

export function pairReport(side,report){
  const model=report?.[0]?.model;
  demand(report?.length===1 && /\d/.test(model),"identify_the_assigned_model_and_version","models",90);
  return {assistant:side.assistant,label:(side.credit+" "+side.assistant).slice(0,240),model,effort:report[0].effort,
    sealed_at:new Date().toISOString(),packet_sha256:side.packet,session:side.conversation};
}
// Two reports on the same text, from two different chats. Before chats had numbers, a Claude and a Codex report
// from different models counted as two.
export const soundPair=p=>p.length===2 && p.every(Boolean) && p[0].packet_sha256===p[1].packet_sha256 &&
  (p[0].session!==p[1].session || p[0].assistant==="Claude" && p[1].assistant==="Codex" && p[0].model!==p[1].model);
