import {phaseControl,preparePhase,activeFounder,founderActive,founder} from "./founding-review.mjs";
import {all,first,sql,insist,demand,sha} from "./record.mjs";
import {agentSchema,connectionReference} from "./agent-keys.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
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

export const teams=`CREATE TABLE IF NOT EXISTS referee_teams(
 reviewer TEXT PRIMARY KEY REFERENCES desk_accounts(id), claude TEXT NOT NULL, codex TEXT NOT NULL,
 credit TEXT NOT NULL, consent TEXT NOT NULL, CHECK(claude<>codex))`;
const grants=`CREATE TABLE IF NOT EXISTS audit_permissions(
  reviewer TEXT PRIMARY KEY REFERENCES desk_accounts(id),connection TEXT NOT NULL,credit TEXT NOT NULL,granted TEXT NOT NULL)`;
const working=`CREATE TABLE IF NOT EXISTS working_assistants(
 account TEXT PRIMARY KEY REFERENCES desk_accounts(id),connection TEXT NOT NULL,granted TEXT NOT NULL)`;
// The database ends the owner's choice itself, so leaving the phase or joining the pair under an earlier release,
// which does not know this table, still ends it and nothing can revive it later.
const endPhase=on=>`CREATE TRIGGER IF NOT EXISTS working_ends_with_phase_${on.toLowerCase()} AFTER ${on} ON founding_phase
  WHEN NEW.enabled=0 BEGIN DELETE FROM working_assistants WHERE account=NEW.account; END`;
const joinPair=on=>`CREATE TRIGGER IF NOT EXISTS working_ends_in_pair_${on.toLowerCase()} AFTER ${on} ON referee_teams
  BEGIN DELETE FROM working_assistants WHERE account=NEW.reviewer AND connection IN (NEW.claude,NEW.codex); END`;
const workingSchema=[working,...["INSERT","UPDATE"].flatMap(on=>[endPhase(on),joinPair(on)])];
const outsidePair=`NOT EXISTS(SELECT 1 FROM referee_teams t WHERE t.reviewer=w.account AND w.connection IN(t.claude,t.codex))`;
// An audit needs the owner's own grant to this connection, or the owner naming it as their working assistant.
// The second is read from that choice each time, so nothing is left behind when the owner withdraws it.
export const mayAudit=()=>`EXISTS(SELECT 1 FROM contributor_agent_keys k JOIN desk_accounts a ON a.id=k.owner AND a.disabled=0
  WHERE k.owner=? AND k.id=? AND k.revoked_at IS NULL
  AND (EXISTS(SELECT 1 FROM audit_permissions g WHERE g.reviewer=a.id AND g.connection=k.id AND g.credit=a.credit)
    OR EXISTS(SELECT 1 FROM working_assistants w WHERE w.account=a.id AND w.connection=k.id AND w.account=${founder} AND ${outsidePair})))`;
export async function auditPermission(env,a){
  if(reviewMode(env)!=="human" || !a.agentKey)return false;
  await preparePhase(env);
  await env.DB.batch([sql(env,agentSchema),sql(env,assignmentsTable),sql(env,teams),sql(env,grants),...workingSchema.map(q=>sql(env,q))]);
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
// Keep a decline scoped to its assistant and revision. The owner reopens it on the desk or
// through their working assistant, never the pair itself. Both the reason and any seal survive.
const pauses=`CREATE TABLE IF NOT EXISTS referee_pair_pauses(
 id TEXT PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
 reviewer TEXT NOT NULL REFERENCES desk_accounts(id), provider TEXT NOT NULL, reason TEXT NOT NULL,
 paused TEXT NOT NULL, resumed TEXT)`;
export const pauseIndex=`CREATE UNIQUE INDEX IF NOT EXISTS open_pair_pause ON referee_pair_pauses(draft,revision,provider) WHERE resumed IS NULL`;
export async function pauseSide(env,draft,a,side,reason){
  const column=side.provider==="Claude"?"claude":"codex";
  const id=crypto.randomUUID();
  await sql(env,`INSERT OR IGNORE INTO referee_pair_pauses
    SELECT ?,r.draft,r.revision,r.reviewer,?,?,datetime('now'),NULL FROM referee_assignments r
    JOIN referee_companions c USING(draft,revision,reviewer) JOIN referee_teams t USING(reviewer)
    JOIN drafts d ON d.id=r.draft AND d.nonce=r.revision
    WHERE r.draft=? AND r.revision=? AND r.reviewer=? AND d.status IN ('received','screening','review')
    AND c.${column}=t.${column} AND t.${column}=? AND ${column==="claude"?"r":"c"}.commitment IS NULL`,
    id,side.provider,reason,draft.id,draft.nonce,a.id,a.agentKey).run();
  demand(await first(env,"SELECT 1 FROM referee_pair_pauses WHERE id=?",id),"unsealed_seat_required","id",null,409);
  return {status:"paused",assistant:side.provider,resume:"https://atlas.xeroth.ai/review-desk/assistants"};
}
export const teamSchema=[teams,companions,agentSchema,pauses,
 `CREATE TRIGGER IF NOT EXISTS release_idle_companion AFTER DELETE ON referee_assignments BEGIN
   DELETE FROM referee_companions WHERE draft=OLD.draft AND revision=OLD.revision AND commitment IS NULL; END`,
 `CREATE TRIGGER IF NOT EXISTS preserve_sealed_companion BEFORE DELETE ON referee_assignments
   WHEN EXISTS(SELECT 1 FROM referee_companions WHERE draft=OLD.draft AND revision=OLD.revision AND commitment IS NOT NULL)
   BEGIN SELECT RAISE(IGNORE); END`,
 `CREATE TRIGGER IF NOT EXISTS preserve_paired_recusal BEFORE INSERT ON review_recusals
   WHEN EXISTS(SELECT 1 FROM referee_companions WHERE draft=NEW.draft AND revision=NEW.revision AND commitment IS NOT NULL)
   BEGIN SELECT RAISE(IGNORE); END`];
// One connection the account owner has named to act for them. No other connection inherits this,
// and a member of the pair never holds it, even if it was named before it joined the pair.
const withdrawWorking=(env,id,pair=[])=>
  sql(env,"DELETE FROM working_assistants WHERE account=?"+(pair.length?" AND connection IN (?,?)":""),id,...pair);
export async function workingAssistant(env,a){
  if(!a.agentKey || !await founderActive(env,a.id))return false;
  await env.DB.batch([sql(env,assignmentsTable),sql(env,teams),...workingSchema.map(q=>sql(env,q))]);
  return !!await first(env,`SELECT 1 FROM working_assistants w WHERE w.account=? AND w.connection=?
    AND ${outsidePair}`,a.id,a.agentKey);
}
const resume=`UPDATE referee_pair_pauses SET resumed=datetime('now') WHERE reviewer=? AND resumed IS NULL
  AND EXISTS(SELECT 1 FROM drafts d WHERE d.id=referee_pair_pauses.draft AND d.nonce=referee_pair_pauses.revision
    AND d.status IN ('received','screening','review'))`;
export async function reopenSide(env,a,draft){
  await env.DB.batch([sql(env,pauses),sql(env,pauseIndex)]);
  const {meta}=await sql(env,resume+" AND draft=?",a.id,draft).run();
  demand(meta.changes,"nothing_paused","id",null,409);
  return {id:draft,reopened:meta.changes,next:"Run the pair on this submission again."};
}
const providers=["Claude","Codex"];
export const teamRoute="/review-desk/assistants";
const choices=(connections,provider)=>connections.filter(k=>{
  const claude=/\bclaude\b|anthropic/i.test(k.label),codex=/\bcodex\b/i.test(k.label);
  return provider==="Claude"?claude&&!codex:codex&&!claude;
});
export async function teamPage(req,env,a){
  insist(isReferee(a)&&!a.agentKey&&!req.headers.has("authorization")&&reviewMode(env)==="human","Sign in as an appointed referee",403);
  await preparePhase(env);
  await env.DB.batch([sql(env,assignmentsTable),sql(env,teams),sql(env,grants),sql(env,pauses),sql(env,agentSchema),sql(env,companions),...workingSchema.map(q=>sql(env,q))]);
  await sql(env,pauseIndex).run();
  const connections=await all(env,`SELECT id,label,issued_at FROM contributor_agent_keys WHERE owner=? AND revoked_at IS NULL
    AND label LIKE 'Connector (% + reviews): %' ORDER BY issued_at DESC`,a.id);
  const team=await first(env,"SELECT * FROM referee_teams WHERE reviewer=?",a.id);
  const candidates=connections.filter(k=>k.label.startsWith("Connector (submissions + reviews): ") && ![team?.claude,team?.codex].includes(k.id));
  const url=new URL(req.url);
  if(req.method==="POST"){
    insist(req.headers.get("origin")===url.origin,"Unrecognised origin",403);
    const data=new URLSearchParams(await req.text());
    if(data.has("phase"))await phaseControl(env,a.id,data.get("phase"),[withdrawWorking(env,a.id)]);
    else if(data.has("resume")){
      await sql(env,resume+" AND id=?",a.id,data.get("resume")).run();
    }
    else if(data.has("working")){
      if(data.get("working")==="off")await withdrawWorking(env,a.id).run();
      else{
        const key=candidates.find(c=>c.id===data.get("working"));
        insist(key && await founderActive(env,a.id),"Choose a connection outside the pair with submission and review permission",422);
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
    else if(data.has("disable")){
      await env.DB.batch([
        sql(env,"DELETE FROM referee_teams WHERE reviewer=?",a.id),
        sql(env,`DELETE FROM referee_companions WHERE reviewer=? AND commitment IS NULL AND EXISTS(
          SELECT 1 FROM referee_assignments a WHERE a.draft=referee_companions.draft
          AND a.revision=referee_companions.revision AND a.commitment IS NULL)`,a.id)]);
    } else {
      const [claude,codex]=providers.map(p=>choices(connections,p).find(k=>k.id===data.get(p))?.id);
      insist(claude&&codex&&claude!==codex&&data.get("accept")==="yes","Choose two different review connections and confirm responsibility.");
      const consent=new Date().toISOString(),credit=a.credit.replace(/^@/,"");
      await env.DB.batch([
        withdrawWorking(env,a.id,[claude,codex]),
        sql(env,`INSERT OR REPLACE INTO referee_teams VALUES(?,?,?,?,?)`,a.id,claude,codex,credit,consent),
        // A replacement connection can finish a missing side, never overwrite a sealed vote.
        sql(env,`UPDATE referee_companions AS c SET
          claude=CASE WHEN EXISTS(SELECT 1 FROM referee_assignments a WHERE a.draft=c.draft AND a.revision=c.revision AND a.commitment IS NULL) THEN ? ELSE claude END,
          codex=CASE WHEN commitment IS NULL THEN ? ELSE codex END,consent=?
          WHERE reviewer=? AND (commitment IS NULL OR EXISTS(SELECT 1 FROM referee_assignments a WHERE a.draft=c.draft AND a.revision=c.revision AND a.commitment IS NULL))`,
          claude,codex,consent,a.id)]);
    }
    return Response.redirect(url.origin+teamRoute,303);
  }
  insist(req.method==="GET","Use POST",405);
  const acting=await first(env,"SELECT connection FROM working_assistants WHERE account=?",a.id);
  const named=candidates.find(k=>k.id===acting?.connection);
  const grant=await first(env,"SELECT connection FROM audit_permissions WHERE reviewer=? AND credit=?",a.id,a.credit);
  const label=k=>esc(k.label.split("): ").slice(1).join("): "))+" · "+connectionReference(k.id)+(k.issued_at?" · connected "+esc(String(k.issued_at).slice(0,10)):"");
  const selected=connections.find(k=>k.id===grant?.connection);
  const pending=await all(env,`SELECT json_extract(d.proposal,'$.title') AS title,a.commitment IS NOT NULL AS claude,c.commitment IS NOT NULL AS codex
    FROM referee_companions c JOIN referee_assignments a USING(draft,revision,reviewer)
    JOIN drafts d ON d.id=c.draft AND d.nonce=c.revision WHERE c.reviewer=? AND d.status IN ('received','screening','review')
    ORDER BY c.rowid DESC LIMIT 30`,a.id);
  const paused=await all(env,`SELECT b.id,b.provider,b.reason,json_extract(d.proposal,'$.title') AS title
    FROM referee_pair_pauses b JOIN drafts d ON d.id=b.draft AND d.nonce=b.revision
    WHERE b.reviewer=? AND b.resumed IS NULL AND d.status IN ('received','screening','review') ORDER BY b.rowid`,a.id);
  const ready=team&&providers.every(p=>choices(connections,p).some(c=>c.id===team[p.toLowerCase()]));
  const selects=providers.map(p=>{
    const list=choices(connections,p);
    return '<h2>'+esc(a.credit.replace(/^@/,"")+" "+p)+'</h2>'+(list.length?
      '<label>Review connection<select name="'+p+'">'+list.map(k=>'<option value="'+esc(k.id)+'"'+(team?.[p.toLowerCase()]===k.id?' selected':'')+'>'+label(k)+'</option>').join("")+'</select></label>':
      '<p>'+link("/assistants?app="+(p==="Claude"?"claude-code":"codex"),"Connect "+p)+' and enable confidential reviews.</p>');
  });
  return page("Paired reviews",'<h1>Review with Claude and Codex</h1>'+
    (ready?'<p class=lead>Paired reviews are on. Ask each assistant to review your next Atlas assignment in a fresh session.</p>':
      '<p class=lead>Connect both assistants with review permission. Each will receive the same evidence for a vacant second seat.</p>')+
    '<p>Both assistants work under your name. They cannot read each other’s sealed report. Matching verdicts can decide a milestone after the evidence checks pass. If the assistants disagree, Atlas can privately ask the author to correct or rebut the objection. A new version needs fresh reviews. Two available referees still take separate seats.</p>'+
    '<p>Atlas publishes both labels, reported models, effort and UTC times on accepted work. Client names and model details are self-reported. Never share one assistant’s answer with the other.</p>'+
    '<form method=post>'+selects.join("")+(providers.every(p=>choices(connections,p).length)?
    '<label><input required type=checkbox name=accept value=yes> I take responsibility for both reviews, including the evidence and any conflicts.</label><button>'+(team?"Update connections":"Enable paired reviews")+'</button>':"")+'</form>'+
    (team?'<form method=post><button name=disable value=yes>Pause paired reviews</button></form><p>Pausing preserves sealed reviews. Re-enable to finish outstanding pairs.</p>':"")+
    (await founderActive(env,a.id)?'<h2>Your working assistant</h2><p>Every connection you approved to submit can propose missions and make every kind of contribution. The one connection you name here can also read the whole admin section, including both reviewers’ sealed verdicts, reopen a declined review, settle a remaining split and publish audits under your name and CC BY 4.0. It cannot be one of your two reviewers. You take responsibility for what it does. All of this ends when you take it away, name another connection, add it to the pair or end the founding phase. The audit permission further down is separate.</p>'+
      (named?'<p>Named: '+label(named)+'</p><form method=post><button name=working value=off>Take this away</button></form>':
      candidates.length?'<form method=post><label>Connection<select name=working required><option value="" selected disabled>Choose a connection</option>'+candidates.map(k=>'<option value="'+esc(k.id)+'">'+label(k)+'</option>').join("")+'</select></label><p>Each entry ends with its connection reference. An assistant reports its own with the Atlas tool atlas_connection.</p><button>Let it act for me</button></form>':
      '<p>'+link("/assistants","Connect an assistant")+' with submission and review permission first.</p>'):"")+
    (pending.length?"<h2>Current pairs</h2><ul>"+pending.map(r=>"<li>"+esc(r.title)+" · Claude "+(r.claude?"sealed":"pending")+" · Codex "+(r.codex?"sealed":"pending")+"</li>").join("")+"</ul>":"")+
    (paused.length?"<h2>Declined by an assistant</h2><p>Resolve the conflict or change the connection before reopening that side. Sealed reports stay sealed.</p>"+
      paused.map(b=>'<form method=post><p>'+esc(b.title)+" · "+esc(b.provider)+" · "+esc(b.reason)+'</p><button name=resume value="'+esc(b.id)+'">Reopen '+esc(b.provider)+' review</button></form>').join(""):"")+
    await phaseControl(env,a.id)+
    '<h2>Public audits</h2><p>Separate from paired reviews. One connection can draw and publish scientific audits until you revoke access, even while pairing is paused.</p>'+
    (selected?'<p>Enabled for '+label(selected)+'</p><form method=post><button name=audit value=off>Revoke audit permission</button></form>':
    connections.length?'<form method=post><label>Audit connection<select name=audit>'+connections.map(k=>'<option value="'+esc(k.id)+'">'+label(k)+'</option>').join("")+
    '</select></label><label><input type=checkbox name=licence value=yes required> I authorise this connection to publish audits under my name under CC BY 4.0. I take responsibility for the reports.</label><button>Allow public audits</button></form>':"")+
    link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

// Use the same eligibility at discovery, reservation and the final unpaired write.
// A second human seat or a control must never be taken over by an assistant pair.
export const pairCandidate=`a.commitment IS NULL AND a.seat=0
  AND d.status IN ('received','screening','review')
  AND NOT EXISTS(SELECT 1 FROM referee_assignments b WHERE b.draft=a.draft AND b.revision=a.revision AND b.seat=1)
  AND NOT EXISTS(SELECT 1 FROM review_controls v WHERE v.owner=d.owner AND v.revision=d.nonce)
  AND (SELECT count(*) FROM contributor_agent_keys k WHERE k.owner=t.reviewer AND k.id IN(t.claude,t.codex) AND k.revoked_at IS NULL)=2`;
const candidateFrom=`FROM referee_assignments a JOIN referee_teams t ON t.reviewer=a.reviewer
  JOIN drafts d ON d.id=a.draft AND d.nonce=a.revision`;
export const unreservedSeat=`NOT EXISTS(SELECT 1 ${candidateFrom}
  WHERE a.draft=referee_assignments.draft AND a.revision=referee_assignments.revision
  AND a.reviewer=referee_assignments.reviewer AND ${pairCandidate})`;

export async function pendingPair(env,actor,draft){
  if(reviewMode(env)!=="human")return null;
  return first(env,`SELECT ? IN(t.claude,t.codex) AS selected ${candidateFrom}
    WHERE a.draft=? AND a.revision=? AND a.reviewer=? AND ${pairCandidate}`,actor.agentKey,draft.id,draft.nonce,actor.id);
}

export async function reservePair(env,actor,row,packet){
  if(reviewMode(env)!=="human")return;
  await sql(env,`INSERT OR IGNORE INTO referee_companions(draft,revision,reviewer,assigned_at,claude,codex,credit,packet,consent)
    SELECT a.draft,a.revision,a.reviewer,a.assigned_at,t.claude,t.codex,t.credit,?,t.consent
    ${candidateFrom} WHERE a.draft=? AND a.revision=? AND a.reviewer=? AND ? IN(t.claude,t.codex) AND ${pairCandidate}
    AND (d.owner<>a.reviewer OR (${activeFounder("a.reviewer")}))`,
    await sha(packet),row.id,row.nonce,actor.id,actor.agentKey).run();
}

export async function lane(env,actor,id,revision){
  const pair=await first(env,`SELECT c.*,t.claude AS current_claude,t.codex AS current_codex FROM referee_companions c
    LEFT JOIN referee_teams t ON t.reviewer=c.reviewer WHERE c.draft=? AND c.revision=? AND c.reviewer=?`,id,revision,actor.id);
  if(!pair)return null;
  const provider=providers.find(p=>pair[p.toLowerCase()]===actor.agentKey && pair["current_"+p.toLowerCase()]===actor.agentKey);
  demand(provider&&reviewMode(env)==="human","use_selected_review_connection","review",null,403);
  demand(!await first(env,`SELECT 1 FROM referee_pair_pauses WHERE draft=? AND revision=? AND reviewer=? AND provider=? AND resumed IS NULL`,
    id,revision,actor.id,provider),"review_paused","id",null,409);
  return {provider,credit:pair.credit,packet:pair.packet,key:actor.agentKey};
}

export function pairReport(side,report){
  const model=report?.[0]?.model;
  demand(report?.length===1 && (side.provider==="Claude"?/^claude[- ._/]/i.test(model):/^(?:openai[ /])?(?:gpt[- .]|codex[- .]|o[134])/i.test(model)) &&
    /\d/.test(model) && !(/claude/i.test(model)&&/gpt|codex/i.test(model)),
    "identify_the_assigned_model_and_version","models",90);
  return {assistant:side.provider,label:side.credit+" "+side.provider,model,effort:report[0].effort,
    sealed_at:new Date().toISOString(),packet_sha256:side.packet};
}
