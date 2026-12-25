import {activeFounder,foundingRuling} from "./founding-review.mjs";
import {reviewSeats} from "./paired-review.mjs";
import { all, first, insist, sha, sql, words } from "./record.mjs";
import {applicationSchema,reviewEligibility,waiverMethod} from "./referee-eligibility.mjs";
import { identitySchema } from "./referee-identity.mjs";
import { broadField, broadFields, fieldOf } from "./referee-fields.mjs";

const fields = `CREATE TABLE IF NOT EXISTS reviewer_fields(
  reviewer TEXT NOT NULL REFERENCES desk_accounts(id), field TEXT NOT NULL COLLATE NOCASE,
  mode TEXT NOT NULL, standing TEXT NOT NULL, appointed_at TEXT NOT NULL,
  PRIMARY KEY(reviewer,field,mode))`;
const awards = `CREATE TABLE IF NOT EXISTS contribution_certificates(
  contribution TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES desk_accounts(id),
  draft TEXT NOT NULL REFERENCES drafts(id), draft_revision TEXT NOT NULL,
  record TEXT NOT NULL, revision TEXT NOT NULL, publication TEXT NOT NULL REFERENCES publications(id),
  field TEXT NOT NULL, mode TEXT NOT NULL, UNIQUE(draft,draft_revision), UNIQUE(record,revision))`;

export function identityMode(env) {
  return env.STRIPE_IDENTITY_MODE === "live" ? "live" :
    env.STRIPE_IDENTITY_MODE === "test" && env.PREVIEW_KEY ? "test" : null;
}
// Human verification authorises scientific review only. It never switches on
// payment, service awards, claims or the certificate ledger.
export function reviewMode(env) {
  if (!env.STRIPE_IDENTITY_MODE && (env.NATIVE_ORIGIN === "https://atlas.xeroth.ai" ||
      (env.PREVIEW_KEY && env.REFEREE_HUMAN_PREVIEW === "yes"))) return "human";
  return identityMode(env);
}
export function prepareCertificates(env) {
  return env.DB.batch([sql(env, identitySchema), sql(env, fields), sql(env, awards), ...(reviewMode(env)==="human" ? [sql(env,applicationSchema)] : [])]);
}
// A researcher or referee with verified identity who has passed a field qualification is appointed to
// that broad field. The appointment keeps the account's role: a contributor stays a contributor.
export async function appointField(env, data) {
  const field = broadField(words(data.field, "field", 120)), standing = words(data.standing, "field qualification evidence", 1500);
  const mode = reviewMode(env);
  insist(mode,"Referee identity verification is closed",409);
  await prepareCertificates(env);
  await sql(env,`INSERT INTO reviewer_fields(reviewer,field,mode,standing,appointed_at)
    SELECT a.id,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM desk_accounts a
    JOIN ${reviewEligibility(mode)} i ON i.account=a.id AND i.mode=?
    WHERE a.id=? AND a.role IN ('contributor','reviewer') AND a.disabled=0 AND a.id<>?
    ON CONFLICT(reviewer,field,mode) DO NOTHING`,field,mode,standing,mode,data.reviewer,env.MISSION_READER_ACCOUNT || "").run();
  const appointment=await first(env,"SELECT field,standing,appointed_at FROM reviewer_fields WHERE reviewer=? AND field=? AND mode=?",data.reviewer,field,mode);
  insist(appointment?.standing===standing,"No matching verified field appointment",409);
  return appointment;
}

// The broad fields in which somebody can review now.
export async function coveredFields(env) {
  const mode=reviewMode(env);
  if(!mode)return [];
  await prepareCertificates(env);
  const covered=(await all(env,`SELECT DISTINCT f.field FROM reviewer_fields f JOIN desk_accounts a ON a.id=f.reviewer AND a.disabled=0
    JOIN ${reviewEligibility(mode)} i ON i.account=f.reviewer AND i.mode=f.mode WHERE f.mode=?`,mode)).map(r=>r.field);
  return broadFields.filter(f=>covered.includes(f));
}

// One statement is proved once, whatever its file calls it.
export async function onceProved(env,round) {
  const declaration=round.prior_proof_qualification?.declaration_sha256;
  if(!declaration)return () => [];
  await sql(env,"CREATE TABLE IF NOT EXISTS proved_statements(declaration TEXT PRIMARY KEY, publication TEXT NOT NULL REFERENCES publications(id))").run();
  return publication => [sql(env,"INSERT INTO proved_statements(declaration,publication) VALUES(?,?)",declaration,publication)];
}
// The science writer calls this in its publication transaction. It owes one certificate
// to the owner of this independently accepted submission, even without a connected wallet.
export async function contributionAward(env,draft,record,round) {
  const mode=reviewMode(env);
  const none = {qualified:false, contribution:null, write:() => []};
  if (!round || !mode || !record.content.field) return none;
  await prepareCertificates(env);
  const contribution=await sha("atlas:accepted-contribution:"+draft.id);
  const field=record.content.field;
  const independentOfGap=round.gap_resolution?.outcome==="refuted" ? `AND NOT EXISTS(
    SELECT 1 FROM original_gap_parties old WHERE old.id=json_extract(d.proposal,'$.gap_resolution.gap.id')
    AND old.revision=json_extract(d.proposal,'$.gap_resolution.gap.revision') AND old.account=a.id)` : "";
  const paired=!!round.assistant_pair;
  if(paired && mode!=="human") return none;
  const identity=mode==="human" ? `(SELECT account,mode,verified_at FROM referee_identity WHERE verified_at IS NOT NULL
    UNION ALL SELECT e.account,e.mode,p.decided FROM ${reviewEligibility(mode)} e JOIN referee_applications p
    ON p.applicant=e.account AND p.method='${waiverMethod}' WHERE e.waived=1)` : "referee_identity";
  const founding=round.founding_review;
  if(founding && (!paired || mode!=="human"))return none;
  const eligible = `FROM drafts d WHERE d.id=? AND d.nonce=?
    AND (SELECT COUNT(*) FROM ${paired?reviewSeats:"referee_assignments"} r
      JOIN reviewer_fields f ON f.reviewer=r.reviewer AND f.field=? AND f.mode=?
      JOIN desk_accounts a ON a.id=r.reviewer AND a.role IN ('contributor','reviewer') AND a.disabled=0
      JOIN ${identity} i ON i.account=r.reviewer AND i.mode=f.mode AND i.verified_at IS NOT NULL
      WHERE r.draft=d.id AND r.revision=d.nonce AND r.commitment IS NOT NULL AND ${founding?.author_pair?"a.id=d.owner":"a.id<>d.owner"} ${independentOfGap}
        ${founding?"AND ("+activeFounder("a.id")+")":""}
        AND f.appointed_at<=r.assigned_at AND i.verified_at<=r.assigned_at
        AND (json_extract(r.body,'$.basis')='independent_person' OR (
          json_extract(r.body,'$.basis')='${founding?.author_pair?"self":"second_model"}' AND json_extract(r.body,'$.independence.basis')='second_model'
          AND ${paired?"json_type(r.body,'$.assistant_review')='object'":"json_type(r.body,'$.independence.author_models')='array'"}
          AND json_array_length(r.body,'$.independence.reviewer_models')>0)))=2
    AND (NOT EXISTS (SELECT 1 FROM senior_reviews s WHERE s.draft=d.id AND s.revision=d.nonce)
      OR EXISTS (SELECT 1 FROM senior_reviews s JOIN reviewer_fields f ON f.reviewer=s.reviewer AND f.field=? AND f.mode=?
        JOIN desk_accounts a ON a.id=s.reviewer AND a.role IN ('contributor','reviewer') AND a.disabled=0
        JOIN ${founding?.owner_ruling?identity:"referee_identity"} i ON i.account=s.reviewer AND i.mode=f.mode AND i.verified_at IS NOT NULL
        ${founding?.owner_ruling?`AND s.standing='${foundingRuling}' AND (${activeFounder("a.id")})`:""}
        WHERE s.draft=d.id AND s.revision=d.nonce AND s.commitment IS NOT NULL ${independentOfGap}
          AND f.appointed_at<=s.assigned_at AND i.verified_at<=s.assigned_at AND json_extract(s.body,'$.verdict')='accept'))`;
  // The reviewers were drawn in this field. A mission filed under "Papers" has its subject beside its number.
  const drawn=broadField(fieldOf(JSON.parse(draft.proposal).target?.id,field));
  const args=[draft.id,draft.nonce,drawn,mode,drawn,mode];
  if (!await first(env,"SELECT 1 "+eligible,...args)) return none;
  if(founding){
    await sql(env,`CREATE TABLE IF NOT EXISTS founding_publications(
      draft TEXT PRIMARY KEY REFERENCES drafts(id), publication TEXT NOT NULL REFERENCES publications(id),
      researcher TEXT NOT NULL REFERENCES desk_accounts(id))`).run();
    return {qualified:true,contribution:null,write:publication=>[
      sql(env,`INSERT INTO founding_publications VALUES(?,?,(SELECT d.owner ${eligible} AND d.status='accepted' AND d.publication=?))`,
        draft.id,publication,...args,publication)]};
  }
  // A change of standing between the preflight and the transaction makes the
  // required account NULL and rolls back both the publication and entitlement.
  if (round.gap_return?.certificate==="none_for_proving") {
    await sql(env,`CREATE TABLE IF NOT EXISTS reviewed_proving_gaps(
      draft TEXT PRIMARY KEY REFERENCES drafts(id), publication TEXT NOT NULL REFERENCES publications(id),
      researcher TEXT NOT NULL REFERENCES desk_accounts(id),evidence TEXT NOT NULL)`).run();
    return {qualified:true,contribution:null,write:publication=>[sql(env,`INSERT INTO reviewed_proving_gaps
      VALUES(?,?,(SELECT d.owner ${eligible} AND d.status='accepted' AND d.publication=?),?)`,
      draft.id,publication,...args,publication,round.gap_return.sha256)]};
  }
  const hold=round.plan_approval && "approved_plan_target_open";
  if (hold) {
    // Recheck the same identities inside the publication transaction, including when no certificate is due.
    await sql(env,`CREATE TABLE IF NOT EXISTS reviewed_proof_awards(
      draft TEXT PRIMARY KEY REFERENCES drafts(id),publication TEXT NOT NULL REFERENCES publications(id),
      researcher TEXT NOT NULL REFERENCES desk_accounts(id),reason TEXT NOT NULL)`).run();
    return {qualified:true,contribution:null,write:publication=>[sql(env,`INSERT INTO reviewed_proof_awards
      (draft,publication,researcher,reason) VALUES(?,?,(SELECT d.owner ${eligible} AND d.status='accepted' AND d.publication=?),?)`,
      draft.id,publication,...args,publication,hold)]};
  }
  if (mode === "human") {
    // Keep the same transactional eligibility guard even without an entitlement.
    await sql(env,`CREATE TABLE IF NOT EXISTS independent_publications(
      draft TEXT PRIMARY KEY REFERENCES drafts(id), publication TEXT NOT NULL REFERENCES publications(id),
      researcher TEXT NOT NULL REFERENCES desk_accounts(id))`).run();
    return {qualified:true,contribution:null,write:publication=>[
      sql(env,`INSERT INTO independent_publications VALUES(?,?,(SELECT d.owner ${eligible} AND d.status='accepted' AND d.publication=?))`,
        draft.id,publication,...args,publication)]};
  }
  return {qualified:true,contribution, write:publication=>[sql(env,`INSERT INTO contribution_certificates
    (contribution,account,draft,draft_revision,record,revision,publication,field,mode)
    VALUES(?,(SELECT d.owner ${eligible} AND d.status='accepted' AND d.publication=?),?,?,?,?,?,?,?)`,
    contribution,...args,publication,draft.id,draft.nonce,record.id,record.revision,publication,field,mode)]};

}
export const proofOnHoldSQL = `json_extract(r.body,'$.content.milestone.evidence_kind')='lean_proof'
    AND NOT EXISTS (SELECT 1 FROM revisions d WHERE d.seq=r.seq AND d.kind='review_decision'
      AND json_extract(d.body,'$.content.target.id')=r.id AND json_extract(d.body,'$.content.target.revision')=r.revision
      AND json_extract(d.body,'$.content.referee_round.decided_by')='proof_checkers')`;

export async function myCertificates(env,account) {
  insist(account && account.role!=="mission_reader","Sign in to your contribution account",401);
  await prepareCertificates(env);
  return all(env,`SELECT c.contribution,c.draft,c.record,c.revision,c.publication,c.field,c.mode,json_extract(r.body,'$.content.title') AS title,CASE WHEN ${proofOnHoldSQL} THEN 'awaiting_statement_qualification' END AS proof_award_hold FROM contribution_certificates c LEFT JOIN revisions r ON r.id=c.record AND r.revision=c.revision WHERE c.account=? ORDER BY c.rowid DESC`,account.id);
}
