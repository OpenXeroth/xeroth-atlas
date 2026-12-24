import {reviewSeats,companions} from "./paired-review.mjs";
import {all,canonical,first,hex,insist,sql,words} from "./record.mjs";

// The roster is private. Its membership can reveal field appointments and recusals.
const roster=`CREATE TABLE IF NOT EXISTS referee_draw_rosters(
  id INTEGER PRIMARY KEY, members TEXT NOT NULL UNIQUE)`;
const draws=`CREATE TABLE IF NOT EXISTS referee_draws(
  id INTEGER PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  owner TEXT NOT NULL REFERENCES desk_accounts(id), field TEXT NOT NULL, mode TEXT NOT NULL,
  roster INTEGER NOT NULL REFERENCES referee_draw_rosters(id), picks TEXT NOT NULL,
  previous_seat INTEGER, drawn_at TEXT NOT NULL)`;
const allocate=`CREATE TRIGGER IF NOT EXISTS assign_recorded_referee_draw AFTER INSERT ON referee_draws
  BEGIN INSERT INTO referee_assignments(draft,revision,seat,reviewer,assigned_at)
    SELECT NEW.draft,NEW.revision,CASE WHEN NEW.previous_seat IS NULL THEN j.key ELSE 1-NEW.previous_seat END,
      j.value,NEW.drawn_at FROM json_each(NEW.picks) j; END`;

// One transient row lets SQLite deduplicate the eligible set and allocate exactly the recorded picks atomically.
const ballot=`CREATE TABLE IF NOT EXISTS referee_draw_input(
  draft TEXT,revision TEXT,owner TEXT,field TEXT,mode TEXT,members TEXT,picks TEXT,previous_seat INTEGER)`;
const record=`CREATE TRIGGER IF NOT EXISTS record_referee_draw AFTER INSERT ON referee_draw_input BEGIN
  INSERT INTO referee_draw_rosters(members) VALUES(NEW.members) ON CONFLICT DO NOTHING;
  INSERT INTO referee_draws(draft,revision,owner,field,mode,roster,picks,previous_seat,drawn_at)
    SELECT NEW.draft,NEW.revision,NEW.owner,NEW.field,NEW.mode,id,NEW.picks,NEW.previous_seat,
      strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM referee_draw_rosters WHERE members=NEW.members;
  DELETE FROM referee_draw_input WHERE rowid=NEW.rowid; END`;
export async function prepareDraws(env){
  if(await first(env,"SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='record_referee_draw'")) return;
  await env.DB.batch([roster,draws,ballot].map(statement=>sql(env,statement)));
  await env.DB.batch([allocate,record,
    "CREATE INDEX IF NOT EXISTS referee_draw_owner ON referee_draws(owner,id)",
    "CREATE INDEX IF NOT EXISTS referee_draw_draft ON referee_draws(draft,revision)"
  ].map(statement=>sql(env,statement)));
}

export async function privateDrawPage(env,account,params){
  insist(account?.role==="editor","Editor account required",403);
  const after=Number(params.get("after")||0),limit=Number(params.get("limit")??25);
  insist(Number.isSafeInteger(after) && after>=0 && Number.isSafeInteger(limit) && limit>=1 && limit<=50,"Invalid draw page",400);
  const rows=await all(env,`SELECT d.id,d.draft,d.revision,d.owner,d.field,d.mode,d.drawn_at,d.previous_seat,d.picks,
    r.members FROM referee_draws d JOIN referee_draw_rosters r ON r.id=d.roster
    WHERE d.id>? ORDER BY d.id LIMIT ?`,after,limit+1);
  const results=rows.slice(0,limit).map(({members,picks,...draw})=>{
    const eligible=JSON.parse(members),selected=JSON.parse(picks);
    return {...draw,eligible,selected,selection_probability:{numerator:selected.length,denominator:eligible.length}};
  });
  return {results,next:rows.length>limit?results.at(-1).id:null,reciprocal_check:env.REVIEW_PAIR_POLICY ? JSON.parse(env.REVIEW_PAIR_POLICY).version : null};
}

export async function pendingPairAudits(env,account,after=0){
  insist(account?.role==="editor","Editor account required",403);
  insist(Number.isSafeInteger(after) && after>=0,"Invalid audit cursor",400);
  const rows=await all(env,`SELECT h.rowid AS sequence,h.first,h.second,h.month,h.held_at,
      (SELECT count(*) FROM referee_pair_certificate_audits t WHERE t.first=h.first AND t.second=h.second) AS certificates,
      (SELECT count(*) FROM referee_pair_audit_findings f WHERE f.first=h.first AND f.second=h.second) AS checked
    FROM referee_pair_holds h WHERE h.rowid>? ORDER BY h.rowid LIMIT 26`,after);
  const results=rows.slice(0,25);
  return {results,next:rows.length>25?results.at(-1).sequence:null};
}

// Each component is the likelihood ratio of one fixed rate of preferential selection
// against a fair draw. Mixing complete histories preserves the fair-draw expectation.
const preferentialRates=[0.25,0.5,1];
export function selectionEvidence(draws){
  const logs=preferentialRates.map(()=>0);
  for(const {pool,seats,selected} of draws){
    const chance=seats/pool;
    if(chance===1)continue;
    preferentialRates.forEach((rate,i)=>{
      logs[i]+=selected ? Math.log1p(rate*(1-chance)/chance) : Math.log1p(-rate);
    });
  }
  const largest=Math.max(...logs);
  return largest+Math.log(logs.reduce((sum,value)=>sum+Math.exp(value-largest),0)/logs.length);
}

export async function pairHistory(env,author,reviewer,month){
  await sql(env,companions).run();
  const rows=await all(env,`SELECT json_array_length(roster.members) AS pool,json_array_length(d.picks) AS seats,
    EXISTS(SELECT 1 FROM json_each(d.picks) WHERE value=?) AS selected,
    CASE WHEN (SELECT COUNT(commitment) FROM ${reviewSeats} WHERE draft=d.draft AND revision=d.revision)=2
      THEN (SELECT json_extract(a.body,'$.verdict') FROM referee_assignments a WHERE a.draft=d.draft AND a.revision=d.revision
        AND a.reviewer=? AND a.assigned_at=d.drawn_at) END AS verdict,
    CASE WHEN (SELECT COUNT(commitment) FROM ${reviewSeats} WHERE draft=d.draft AND revision=d.revision)=2
      THEN (SELECT json_extract(peer.body,'$.verdict') FROM ${reviewSeats} peer WHERE peer.draft=d.draft AND peer.revision=d.revision
        AND peer.commitment IS NOT (SELECT own.commitment FROM referee_assignments own WHERE own.draft=d.draft AND own.revision=d.revision AND own.reviewer=?) LIMIT 1) END AS peer_verdict
    FROM referee_draws d JOIN referee_draw_rosters roster ON roster.id=d.roster
    WHERE d.owner=? AND d.drawn_at>=? AND d.drawn_at<strftime('%Y-%m-%d',?,'+1 month')
      AND EXISTS(SELECT 1 FROM json_each(roster.members) WHERE value=?)
      AND NOT EXISTS(SELECT 1 FROM review_controls c WHERE c.owner=d.owner AND c.revision=d.revision)
    ORDER BY d.id`,reviewer,reviewer,reviewer,author,month+"-01",month+"-01",reviewer);
  let expected=0,selected=0,accepted=0,rejected=0,agreements=0;
  for(const row of rows){
    const chance=row.seats/row.pool;
    expected+=chance;
    selected+=row.selected;
    if(row.selected && row.verdict && row.verdict===row.peer_verdict)agreements++;
    if(row.selected && row.verdict==="accept")accepted++;
    if(row.selected && row.verdict==="reject")rejected++;
  }
  return {eligible_draws:rows.length,expected_selections:expected.toFixed(3),selections:selected,
    sealed_accepts:accepted,sealed_rejections:rejected,peer_agreements:agreements,selection_model:"preferential-mixture/1",log_selection_evidence:selectionEvidence(rows)};
}

async function pairStatistics(env,a,b,month){
  return {first:a,second:b,month,first_as_author:await pairHistory(env,a,b,month),second_as_author:await pairHistory(env,b,a,month)};
}
export async function editorPairHistory(env,account,params){
  insist(account?.role==="editor","Editor account required",403);
  const a=params.get("first"),b=params.get("second"),month=params.get("month");
  insist(a && b && a!==b && a.length<=128 && b.length<=128 && /^\d{4}-(0[1-9]|1[012])$/.test(month),"Supply two different accounts and a calendar month",400);
  const [low,high]=[a,b].sort();
  const hold=await first(env,"SELECT held_at,month FROM referee_pair_holds WHERE first=? AND second=?",low,high);
  const audit=hold ? await all(env,`SELECT c.contribution,c.record,c.revision,c.publication,f.body AS disposition
    FROM referee_pair_certificate_audits t JOIN contribution_certificates c ON c.contribution=t.contribution
    LEFT JOIN referee_pair_audit_findings f ON f.first=t.first AND f.second=t.second AND f.contribution=t.contribution
    WHERE t.first=? AND t.second=? ORDER BY c.publication`,low,high) : [];
  return {...await pairStatistics(env,a,b,month),hold:hold||null,certificate_audits:audit.map(row=>({...row,disposition:row.disposition?JSON.parse(row.disposition):null}))};
}

// A private pair hold removes unsealed seats. A past certificate stays intact and enters editorial audit.
export const pairHolds=`CREATE TABLE IF NOT EXISTS referee_pair_holds(
  first TEXT NOT NULL REFERENCES desk_accounts(id),second TEXT NOT NULL REFERENCES desk_accounts(id),
  month TEXT NOT NULL,evidence TEXT NOT NULL,held_at TEXT NOT NULL,
  PRIMARY KEY(first,second),CHECK(first<second))`;
const pairAudits=`CREATE TABLE IF NOT EXISTS referee_pair_certificate_audits(
  first TEXT NOT NULL,second TEXT NOT NULL,contribution TEXT NOT NULL REFERENCES contribution_certificates(contribution),
  PRIMARY KEY(first,second,contribution),FOREIGN KEY(first,second) REFERENCES referee_pair_holds(first,second))`;
export const noPairHold=(author,reviewer)=>`NOT EXISTS(SELECT 1 FROM referee_pair_holds h
  WHERE h.first=min(${author},${reviewer}) AND h.second=max(${author},${reviewer}))`;
const heldAssignment=table=>`EXISTS(SELECT 1 FROM drafts d WHERE d.id=${table}.draft AND
  ((d.owner=NEW.first AND ${table}.reviewer=NEW.second) OR (d.owner=NEW.second AND ${table}.reviewer=NEW.first)))`;
const authorCertificate=(certificate,first,second)=>"("+["referee_assignments","senior_reviews"].map(table=>
  `EXISTS(SELECT 1 FROM ${table} a WHERE a.draft=${certificate}.draft AND a.revision=${certificate}.draft_revision
   AND a.commitment IS NOT NULL AND ((${certificate}.account=${first} AND a.reviewer=${second})
   OR (${certificate}.account=${second} AND a.reviewer=${first})))`).join(" OR ")+")";
// A service certificate belongs to the referee. Its private revision is the
// submitted assessment commitment, while an author's award identifies the draft revision.
const serviceCertificate=(certificate,first,second)=>`EXISTS(
  SELECT 1 FROM referee_assignments r JOIN drafts d ON d.id=r.draft
  WHERE r.draft=${certificate}.draft AND r.commitment=${certificate}.draft_revision
    AND r.reviewer=${certificate}.account AND ((d.owner=${first} AND r.reviewer=${second})
      OR (d.owner=${second} AND r.reviewer=${first})))`;
const affectedCertificate=(c,a,b)=>`(${authorCertificate(c,a,b)} OR ${serviceCertificate(c,a,b)})`;
// Recusal after a draw and before a hold leaves its original selection in the history.
const applyHold=`CREATE TRIGGER IF NOT EXISTS apply_referee_pair_hold AFTER INSERT ON referee_pair_holds BEGIN
  DELETE FROM referee_assignments WHERE commitment IS NULL AND ${heldAssignment("referee_assignments")};
  DELETE FROM senior_reviews WHERE commitment IS NULL AND ${heldAssignment("senior_reviews")};
  INSERT OR IGNORE INTO referee_pair_certificate_audits
    SELECT NEW.first,NEW.second,c.contribution FROM contribution_certificates c
    WHERE ${affectedCertificate("c","NEW.first","NEW.second")}; END`;
const auditLater=`CREATE TRIGGER IF NOT EXISTS audit_pair_certificate_v2 AFTER INSERT ON contribution_certificates BEGIN
  INSERT OR IGNORE INTO referee_pair_certificate_audits SELECT h.first,h.second,NEW.contribution
  FROM referee_pair_holds h WHERE ${affectedCertificate("NEW","h.first","h.second")}; END`;

export async function preparePairHolds(env){
  if(await first(env,"SELECT 1 FROM sqlite_master WHERE name='audit_pair_certificate_v2' AND type='trigger'"))return;
  await env.DB.batch([sql(env,pairHolds),sql(env,pairAudits),sql(env,pairFindings)]);
  await env.DB.batch([
    sql(env,"DROP TRIGGER IF EXISTS apply_referee_pair_hold"),
    sql(env,"DROP TRIGGER IF EXISTS audit_future_pair_certificate"),
    sql(env,applyHold),sql(env,auditLater),
    sql(env,`INSERT OR IGNORE INTO referee_pair_certificate_audits
      SELECT h.first,h.second,c.contribution FROM referee_pair_holds h JOIN contribution_certificates c
      ON c.account IN (h.first,h.second) WHERE ${serviceCertificate("c","h.first","h.second")}`),
  ]);
}

export async function checkReciprocalPair(env,draft,reviewer){
  if(!env.REVIEW_PAIR_POLICY)return;
  const policy=JSON.parse(env.REVIEW_PAIR_POLICY);
  insist(policy.version && Number.isSafeInteger(policy.odds) && policy.odds>1 &&
    Number.isSafeInteger(policy.approvals) && policy.approvals>=2,"Invalid private review integrity policy",503);
  const entry=await first(env,`SELECT d.owner,substr(d.drawn_at,1,7) AS month FROM referee_draws d
    WHERE d.draft=? AND d.revision=? AND EXISTS(SELECT 1 FROM json_each(d.picks) WHERE value=?)
    AND (SELECT COUNT(commitment) FROM ${reviewSeats} WHERE draft=d.draft AND revision=d.revision)=2
    ORDER BY d.id DESC LIMIT 1`,draft.id,draft.nonce,reviewer);
  if(!entry || entry.owner===reviewer)return;
  if(!await first(env,"SELECT 1 FROM referee_draws WHERE owner=? AND drawn_at>=? LIMIT 1",reviewer,entry.month+"-01"))return;
  const [a,b]=[entry.owner,reviewer].sort();
  if(await first(env,"SELECT 1 FROM referee_pair_holds WHERE first=? AND second=?",a,b))return;
  const report=await pairStatistics(env,a,b,entry.month);
  if(![report.first_as_author,report.second_as_author].every(r=>r.log_selection_evidence>=Math.log(policy.odds) && r.sealed_accepts>=policy.approvals))return;
  const evidence=JSON.stringify({policy:policy.version,report});
  await sql(env,`INSERT INTO referee_pair_holds(first,second,month,evidence,held_at)
    VALUES(?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT DO NOTHING`,a,b,entry.month,evidence).run();
}

const pairFindings=`CREATE TABLE IF NOT EXISTS referee_pair_audit_findings(
  first TEXT NOT NULL,second TEXT NOT NULL,contribution TEXT NOT NULL,editor TEXT NOT NULL REFERENCES desk_accounts(id),
  body TEXT NOT NULL,PRIMARY KEY(first,second,contribution),FOREIGN KEY(first,second,contribution)
  REFERENCES referee_pair_certificate_audits(first,second,contribution))`;

export async function recordPairAudit(env,editor,form){
  insist(editor?.role==="editor","Editor account required",403);
  const [a,b]=[form.first,form.second].sort();
  insist(a && b && a!==b && editor.id!==a && editor.id!==b && hex(form.contribution),"Supply the flagged pair and its certificate",422);
  const entry=await first(env,`SELECT c.record,c.revision FROM referee_pair_certificate_audits t
    JOIN contribution_certificates c ON c.contribution=t.contribution WHERE t.first=? AND t.second=? AND c.contribution=?
    AND NOT EXISTS(SELECT 1 FROM referee_assignments r WHERE r.draft=c.draft AND r.revision=c.draft_revision AND r.reviewer=?)
    AND NOT EXISTS(SELECT 1 FROM senior_reviews r WHERE r.draft=c.draft AND r.revision=c.draft_revision AND r.reviewer=?)`,a,b,form.contribution,editor.id,editor.id);
  insist(entry && entry.revision===form.revision,"The certificate or audited scientific revision changed",409);
  insist(["supported","requires_correction"].includes(form.outcome),"Give the disposition of the scientific audit");
  const body=canonical({...entry,outcome:form.outcome,evidence:words(form.evidence,"scientific evidence independently inspected",3000)});
  await sql(env,"INSERT INTO referee_pair_audit_findings(first,second,contribution,editor,body) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",a,b,form.contribution,editor.id,body).run();
  const found=await first(env,"SELECT editor,body FROM referee_pair_audit_findings WHERE first=? AND second=? AND contribution=?",a,b,form.contribution);
  insist(found.editor===editor.id && found.body===body,"A different audit was already recorded",409);
  return {contribution:form.contribution,...JSON.parse(found.body)};
}
