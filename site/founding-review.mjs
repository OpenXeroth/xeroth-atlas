// One existing waiver, one review setting. No new identity, appointment or certificate.
import {pairedDispute} from "./revision-loop.mjs";
import {pin} from "./founding-decision.mjs";
import {first,sql,insist} from "./record.mjs";
import {applicationSchema,waiverMethod} from "./referee-eligibility.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {delegated,workingAssistant} from "./paired-review.mjs";
import {draftField} from "./referee-fields.mjs";
import {byCheckersSQL} from "./proof-admission.mjs";

const waiver=`SELECT applicant FROM referee_applications WHERE method='${waiverMethod}'
 AND verifier IS NULL AND decision IS NULL AND decided IS NOT NULL`;
export const phaseSchema=`CREATE TABLE IF NOT EXISTS founding_phase(
 account TEXT PRIMARY KEY REFERENCES desk_accounts(id), enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
 changed TEXT NOT NULL)`;
export const founder=`(SELECT account FROM founding_phase WHERE enabled=1 AND account IN (${waiver})
 AND (SELECT count(*) FROM (${waiver}))=1)`;

export async function preparePhase(env){
  if(reviewMode(env)!=="human")return;
  await env.DB.batch([sql(env,applicationSchema),sql(env,phaseSchema)]);
  // The owner authorized activation for the original production decision only.
  // Never restore a switch the owner has turned off.
  // Durable Object SQLite refuses LIKE patterns over 50 bytes, so compare the exact decision suffix.
  if(env.NATIVE_ORIGIN==="https://atlas.xeroth.ai" && env.NATIVE_STATE==="active" && !env.PREVIEW_KEY)
    await sql(env,`INSERT OR IGNORE INTO founding_phase
      SELECT applicant,1,datetime('now') FROM (${waiver} AND substr(reason,-length(?))=?)
      WHERE (SELECT count(*) FROM (${waiver}))=1`,"Decision "+pin,"Decision "+pin).run();
}

export async function founderActive(env,id){
  if(reviewMode(env)!=="human")return false;
  await preparePhase(env);
  return !!await first(env,`SELECT 1 WHERE ?=${founder}`,id);
}
export async function phaseControl(env,id,value=null,onDisable=[]){
  await preparePhase(env);
  const allowed=reviewMode(env)==="human" && await first(env,`SELECT 1 WHERE ? IN (${waiver}) AND (SELECT count(*) FROM (${waiver}))=1`,id);
  if(value!==null){
    insist(allowed && ["on","off"].includes(value),"Founding account required",403);
    await env.DB.batch([sql(env,`INSERT INTO founding_phase VALUES(?,?,datetime('now'))
      ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled,changed=excluded.changed`,id,Number(value==="on")),...(value==="off"?onDisable:[])]);
  }
  if(!allowed)return "";
  const active=await first(env,`SELECT 1 WHERE ?=${founder}`,id);
  return '<h2>Founding phase is '+(active?'on':'off')+'</h2><p>Two chats with your assistants may check your own submissions. When they disagree on a mission, a milestone, an error report or any work of yours, it goes back to its author with both reasons. A challenge of yours to an accepted result does not go back. You settle that yourself on this website, and no assistant can. You or your working assistant can settle remaining splits over other people’s work, and audit work you participated in. An assistant you gave review permission may take your field assessments and submit them. These decisions are labelled publicly and carry no certificates. Turning this off stops new exceptions and pauses unfinished ones.</p>'+
    '<form method=post><button name=phase value='+(active?'off>Turn off':'on>Turn on')+' founding phase</button></form>';
}
export const phaseField=draftField;
export const activeFounder=account=>`${account}=${founder}
 AND EXISTS(SELECT 1 FROM desk_accounts fa JOIN reviewer_fields ff ON ff.reviewer=fa.id
   WHERE fa.id=${account} AND fa.disabled=0 AND fa.role IN ('reviewer','contributor')
   AND ff.mode='human' AND ff.field=${phaseField})
 AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=${account} AND h.cleared_score IS NULL)
 AND NOT EXISTS(SELECT 1 FROM review_controls ctl WHERE ctl.owner=d.owner AND ctl.revision=d.nonce)`;

export async function foundership(env,draft,account){
  return reviewMode(env)==="human" && !!await first(env,`SELECT 1 FROM drafts d
   JOIN founding_phase fp ON fp.account=? WHERE d.id=? AND d.nonce=? AND ${activeFounder("fp.account")}`,account,draft.id,draft.nonce);
}

export const extraKinds=["claim_check","reading_gap","source_claim","gap_resolution","proof_plan","prior_work","replication","measurement","author_response","metadata_correction",
  "scientific_correction","scientific_challenge","error_report","explanation","target_disproof","formal_statement","printed_number","calculator","proof_port","job"];
// A result about a source on its own, such as a field study, that is none of the kinds of contribution with acceptance rules of
// their own. A new one that answers a question is not among them, because an editor also says what it does to the question.
// A published one that Atlas offers for review again is.
const ownRules=["milestone","gap",...extraKinds],plainAt=(body,at)=>ownRules.map(k=>`json_type(${body},'${at}.${k}') IS NULL`).join(" AND ");
export const plainSQL=r=>plainAt(r+".body","$.content");
const aboutSource="urn:xeroth-atlas:source:";
export const plainDraft=d=>`(json_extract(${d}.proposal,'$.mode')='investigation' AND (json_extract(${d}.proposal,'$.new_source')=1 OR json_extract(${d}.proposal,'$.target.id') LIKE '${aboutSource}%' OR json_type(${d}.proposal,'$.republishes')='object') AND ${plainAt(d+".proposal","$")})`;
export const plainResult=p=>p.mode==="investigation" && Boolean(p.new_source || p.target?.id.startsWith(aboutSource) || p.republishes) && !ownRules.some(k=>p[k]);
// Published work that Atlas can put through the ordinary review again as it stands.
export const reviewedAgainSQL=r=>`(json_type(${r}.body,'$.content.gap') IS NULL AND (json_type(${r}.body,'$.content.milestone') IS 'object' OR json_type(${r}.body,'$.content.job') IS 'object' OR ${plainSQL(r)}))`;

// Called after the ordinary draw. Never displace a real assignee or mix seats.
export async function foundDraw(env,draft){
  if(reviewMode(env)!=="human")return;
  await sql(env,`INSERT INTO referee_draw_input(draft,revision,owner,field,mode,members,picks,previous_seat)
    SELECT d.id,d.nonce,d.owner,${phaseField},'human',json_array(d.owner),json_array(d.owner),NULL
    FROM drafts d WHERE ${delegated("d.owner")} AND (? IS NULL OR d.id=?) AND d.status IN ('received','screening','review') AND NOT ${byCheckersSQL("d")}
    AND (json_type(d.proposal,'$.milestone')='object' OR json_extract(d.proposal,'$.mode')='mission' OR ${plainDraft("d")}
      OR ${extraKinds.map(k=>"json_type(d.proposal,'$."+k+"')='object'").join(" OR ")})
    AND ${activeFounder("d.owner")}
    AND NOT EXISTS(SELECT 1 FROM referee_assignments r WHERE r.draft=d.id AND r.revision=d.nonce)
    AND NOT EXISTS(SELECT 1 FROM review_recusals r WHERE r.draft=d.id AND r.revision=d.nonce AND r.reviewer=d.owner)
    AND NOT EXISTS(SELECT 1 FROM assessments a WHERE a.draft=d.id AND a.proposal_sha=d.nonce)
    ORDER BY d.rowid LIMIT 32`,draft,draft).run();
}

// A founding ruling belongs to the responsible person or their working assistant, never a chat that wrote one of the two reports.
export const foundingRuling="Founding phase: accountable referee resolves own assistant split";
export async function offerRulings(env,account){
  if(reviewMode(env)!=="human" || account.agentKey && !await workingAssistant(env,account))return;
  // Opening the desk must not preempt a pending automatic return.
  await sql(env,`INSERT OR IGNORE INTO senior_reviews(draft,revision,reviewer,field,standing,assigned_at)
    SELECT d.id,d.nonce,c.reviewer,${phaseField},?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    FROM drafts d JOIN referee_companions c ON c.draft=d.id AND c.revision=d.nonce
    JOIN referee_assignments r USING(draft,revision,reviewer)
    WHERE c.reviewer=? AND d.status='review' AND ${activeFounder("c.reviewer")}${account.agentKey ? " AND d.owner<>c.reviewer" : ""}
    AND NOT COALESCE(${pairedDispute("d")},0)
    AND c.commitment IS NOT NULL AND r.commitment IS NOT NULL
    AND json_extract(c.body,'$.verdict')<>json_extract(r.body,'$.verdict')
    AND NOT EXISTS(SELECT 1 FROM referee_pair_holds h WHERE h.first=min(d.owner,c.reviewer) AND h.second=max(d.owner,c.reviewer))`,foundingRuling,account.id).run();
}
