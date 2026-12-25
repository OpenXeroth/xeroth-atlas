import {foundDraw,preparePhase,activeFounder} from "./founding-review.mjs";
import {byCheckersSQL} from "./proof-admission.mjs";
import {pauseIndex,assignmentsTable,boundSide,delegated,prepareDelegations,reviewSeats,sideTable,teamRules,teamSchema,pairedGuard,unreservedSeat} from "./paired-review.mjs";
import {pairedDispute,answerRequired} from "./revision-loop.mjs";
import {correctionGate,textReturn} from "./review-report.mjs";
import {stamp} from "./ai-disclosure.mjs";
import {independentChallengerReview} from "./scientific-challenge.mjs";
import {prepareExchanges} from "./author-response.mjs";
import {accrueCodeReview} from "./calculation-review.mjs";
import {accrueMissionReview} from "./mission-review.mjs";
import {codeStore,missionStore,prepareServiceCredits} from "./review-service-store.mjs";
import {accrueErrorReview,prepareErrorReviewCredits} from "./error-review-service.mjs";
import {prepareReadingCredits,accrueReadingReview} from "./reading-review.mjs";
import {prepareDraws,preparePairHolds,noPairHold,checkReciprocalPair} from "./referee-draws.mjs";
import {installStandingRelease,suspendedSeat} from "./review-standing.mjs";
import {partiesTable} from "./gap-resolution.mjs";
import {returnGateTable} from "./technical-return.mjs";
import { recusals } from "./review-recusal.mjs";
import { all, canonical, first, insist, sha, sql } from "./record.mjs";
import { broadSQL } from "./referee-fields.mjs";

import {reviewEligibility} from "./referee-eligibility.mjs";
import { reviewMode, prepareCertificates } from "./contribution-certificates.mjs";
import { prepareControls, scoreControls } from "./review-controls.mjs";
import { seniorTable } from "./senior-review.mjs";

export {assignmentsTable};
// Protect the final transaction even if the roster changes during publication.
const decisionGate = () => `CREATE TRIGGER IF NOT EXISTS referee_decision_gate_v9
  BEFORE UPDATE OF status ON drafts
  WHEN NEW.status IN ('accepted','closed','revision requested') AND OLD.status<>NEW.status
  AND NOT (NEW.status='revision requested' AND (COALESCE(${pairedDispute("OLD")},0) OR ${textReturn("OLD")}))
  AND NOT (NEW.status IN ('closed','revision requested') AND EXISTS (SELECT 1 FROM technical_returns t WHERE t.draft=OLD.id AND t.revision=OLD.nonce))
  AND (EXISTS (SELECT 1 FROM ${reviewSeats} WHERE draft=OLD.id AND revision=OLD.nonce)
    OR EXISTS (SELECT 1 FROM review_recusals WHERE draft=OLD.id AND revision=OLD.nonce))
  AND NOT EXISTS (SELECT 1 FROM ${reviewSeats} WHERE draft=OLD.id AND revision=OLD.nonce
    GROUP BY draft,revision HAVING COUNT(commitment)=2 AND
    (NEW.status='accepted' AND MIN(json_extract(body,'$.verdict'))='accept' AND MAX(json_extract(body,'$.verdict'))='accept'
     OR NEW.status IN ('closed','revision requested') AND MIN(json_extract(body,'$.verdict'))='reject' AND MAX(json_extract(body,'$.verdict'))='reject'))
  AND NOT EXISTS (SELECT 1 FROM senior_reviews s WHERE s.draft=OLD.id AND s.revision=OLD.nonce AND s.commitment IS NOT NULL
    AND ((NEW.status='accepted' AND json_extract(s.body,'$.verdict')='accept') OR
         (NEW.status IN ('closed','revision requested') AND json_extract(s.body,'$.verdict')='reject'))
    AND EXISTS (SELECT 1 FROM ${reviewSeats} WHERE draft=OLD.id AND revision=OLD.nonce
      GROUP BY draft,revision HAVING COUNT(commitment)=2 AND COUNT(DISTINCT json_extract(body,'$.verdict'))=2))
  BEGIN SELECT RAISE(ABORT,'Assigned referee verdicts conflict with this decision'); END`;

export async function prepareRounds(env) {
  await prepareControls(env);
  await prepareExchanges(env);
  await sql(env,recusals).run();
  await env.DB.batch([sql(env, assignmentsTable), sql(env, seniorTable), sql(env,returnGateTable), sql(env,partiesTable)]);
  await prepareDelegations(env);
  await env.DB.batch(teamSchema.map(q=>sql(env,q)));
  await env.DB.batch([...teamRules.map(q=>sql(env,q)), sql(env, decisionGate()),sql(env,correctionGate()),sql(env,answerRequired),sql(env,"DROP TRIGGER IF EXISTS referee_decision_gate_v8"),sql(env,"DROP TRIGGER IF EXISTS referee_decision_gate_v7"),sql(env,"DROP TRIGGER IF EXISTS referee_decision_gate_v6"),sql(env,"DROP TRIGGER IF EXISTS referee_decision_gate_v5"),sql(env,"DROP TRIGGER IF EXISTS referee_decision_gate_v4"), sql(env,"DROP TRIGGER IF EXISTS referee_decision_gate_v3"), sql(env, "DROP TRIGGER IF EXISTS referee_decision_gate"), sql(env, "DROP TRIGGER IF EXISTS referee_decision_gate_v2")]);
  await sql(env,pauseIndex).run();
  await prepareCertificates(env);
  await preparePhase(env);
  await preparePairHolds(env);
  await prepareDraws(env);
  await installStandingRelease(env);
}

// A version that changes only sentences its referees quoted goes back to the same referees, who check the difference.
// An ordinary draw fills the seat of anyone who can no longer take it.
const returning=(env,mode,draft)=>sql(env,`INSERT OR IGNORE INTO referee_assignments(draft,revision,seat,reviewer,assigned_at)
  SELECT d.id,d.nonce,p.seat,p.reviewer,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM drafts d
    JOIN referee_assignments p ON p.draft=d.id AND p.revision=json_extract(d.proposal,'$.text_correction.previous') AND p.commitment IS NOT NULL
    JOIN desk_accounts a ON a.id=p.reviewer AND a.role IN ('contributor','reviewer') AND a.disabled=0
    JOIN ${reviewEligibility(mode)} i ON i.account=a.id AND i.mode=?
  WHERE (? IS NULL OR d.id=?) AND d.status IN ('received','screening','review') AND p.reviewer<>d.owner AND ${noPairHold("d.owner","p.reviewer")}
    AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=p.reviewer AND h.cleared_score IS NULL)
    AND NOT EXISTS(SELECT 1 FROM review_recusals c WHERE c.draft=d.id AND c.reviewer=p.reviewer)
    AND NOT EXISTS(SELECT 1 FROM referee_companions c WHERE c.draft=d.id AND c.revision=d.nonce)
    AND NOT EXISTS(SELECT 1 FROM referee_assignments r WHERE r.draft=d.id AND r.revision=d.nonce)`,mode,draft,draft);
// The same draw serves the whole desk. A request never supplies the desired reviewer.
export async function drawRounds(env, draft = null) {
  await prepareRounds(env);
  const mode = reviewMode(env);
  if (!mode) return;
  // An idle self-assignment must not freeze the ordinary draw once the exception ends.
  // The existing companion trigger protects even a single sealed second report.
  if(mode==="human")await sql(env,`DELETE FROM referee_assignments AS r WHERE r.commitment IS NULL
    AND EXISTS(SELECT 1 FROM drafts d WHERE d.id=r.draft AND d.nonce=r.revision AND d.owner=r.reviewer
      AND (NOT coalesce((${activeFounder("d.owner")}),0) OR NOT ${delegated("d.owner")}))`).run();
  await returning(env,mode,draft).run();
  await sql(env, `WITH vacancies AS MATERIALIZED (
    SELECT d.id,d.nonce,d.owner,d.proposal,${broadSQL(`COALESCE(NULLIF(json_extract(d.proposal,'$.field'),''),
      (SELECT json_extract(v.body,'$.content.field') FROM revisions v WHERE v.id=json_extract(d.proposal,'$.target.id')
       AND v.revision=json_extract(d.proposal,'$.target.revision')))`)} AS field,COUNT(r.seat) AS filled,MIN(r.seat) AS occupied
    FROM drafts d LEFT JOIN referee_assignments r ON r.draft=d.id AND r.revision=d.nonce
    WHERE (? IS NULL OR d.id=?) AND NOT EXISTS(SELECT 1 FROM referee_assignments own WHERE own.draft=d.id AND own.revision=d.nonce AND own.reviewer=d.owner) AND NOT EXISTS(SELECT 1 FROM referee_companions c WHERE c.draft=d.id AND c.revision=d.nonce) AND d.status IN ('received','screening','review')
      AND NOT ${byCheckersSQL("d")}
    GROUP BY d.id,d.nonce HAVING COUNT(r.seat)<2
  ), pools AS MATERIALIZED (
    SELECT d.id,d.nonce,d.owner,d.field,d.filled,d.occupied,(SELECT json_group_array(id) FROM (
      SELECT a.id FROM desk_accounts a
        JOIN ${reviewEligibility(mode)} i ON i.account=a.id AND i.mode=?
        JOIN reviewer_fields f ON f.reviewer=a.id AND f.mode=i.mode AND f.field=d.field
        WHERE a.role IN ('contributor','reviewer') AND a.disabled=0 AND a.id<>d.owner AND ${noPairHold("d.owner","a.id")}
        AND ${independentChallengerReview}
        AND NOT EXISTS(SELECT 1 FROM author_exchanges x WHERE x.id=json_extract(d.proposal,'$.author_response.exchange') AND x.recipient=a.id)
        AND NOT EXISTS(SELECT 1 FROM original_gap_parties x WHERE json_extract(d.proposal,'$.gap_resolution.outcome')='refuted'
        AND x.id=json_extract(d.proposal,'$.gap_resolution.gap.id') AND x.revision=json_extract(d.proposal,'$.gap_resolution.gap.revision') AND x.account=a.id)
        AND NOT EXISTS(SELECT 1 FROM review_controls c WHERE c.owner=d.owner AND c.revision=d.nonce AND ${broadSQL("c.field")}<>f.field)
        AND (NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=a.id AND h.cleared_score IS NULL)
          OR EXISTS(SELECT 1 FROM review_controls c JOIN review_holds h ON h.reviewer=a.id AND h.field=c.field
            WHERE c.owner=d.owner AND c.revision=d.nonce AND ${broadSQL("c.field")}=f.field AND c.kind='requalification' AND h.cleared_score IS NULL))
        AND NOT EXISTS (SELECT 1 FROM review_recusals c WHERE c.draft=d.id AND c.reviewer=a.id)
        AND NOT EXISTS (SELECT 1 FROM referee_assignments r WHERE r.draft=d.id AND r.revision=d.nonce AND r.reviewer=a.id)
        AND a.id<>? AND NOT EXISTS (SELECT 1 FROM assessments s
          WHERE s.draft=d.id AND s.proposal_sha=d.nonce AND s.reviewer=a.id)
      ORDER BY a.id)) AS members
    FROM vacancies d), ready AS MATERIALIZED (
      SELECT * FROM pools WHERE json_array_length(members)>0 ORDER BY filled DESC,id LIMIT 32)
    INSERT INTO referee_draw_input(draft,revision,owner,field,mode,members,picks,previous_seat)
    SELECT d.id,d.nonce,d.owner,d.field,?,d.members,
      (SELECT json_group_array(value) FROM json_each((
        SELECT json_group_array(value) FROM (SELECT value FROM json_each(d.members) ORDER BY random() LIMIT 2)
      )) WHERE key<2-d.filled),
      d.occupied FROM ready d`,
    draft, draft, mode, env.MISSION_READER_ACCOUNT || "", mode).run();
  await foundDraw(env,draft);
}

export async function assigned(env, id, nonce, account) {
  await prepareRounds(env);
  return first(env, "SELECT 1 AS ok FROM referee_assignments WHERE draft=? AND revision=? AND reviewer=? UNION ALL SELECT 1 FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=?", id, nonce, account, id, nonce, account);
}

export async function sealReview(env, draft, account, fields, verdict, source=null, errorReport=null, missionReview=null, codeReview=null) {
  await prepareRounds(env);
  const key = [draft.id, draft.nonce, account.id];
  const legacy = await first(env, `SELECT id,body FROM assessments WHERE draft=? AND proposal_sha=? AND reviewer=?
    AND NOT EXISTS (SELECT 1 FROM referee_assignments WHERE commitment=assessments.id) ORDER BY rowid DESC LIMIT 1`, ...key);
  if (legacy) {
    insist(legacy.body === canonical(fields) && !verdict, "Your assessment is already retained for this revision", 409);
    return {data: {assessment: legacy.id, status: draft.status}};
  }
  insist(await first(env, "SELECT 1 FROM referee_assignments WHERE draft=? AND revision=? AND reviewer=?", ...key), "This revision is not assigned to you", 403);
  insist(["accept","reject"].includes(verdict), "Choose a verdict for this revision");
  const body = canonical({...fields, verdict});
  const salt = crypto.randomUUID();
  const commitment = await sha(canonical([draft.id, draft.nonce, salt, JSON.parse(body)]));
  const side=account.paired,table=sideTable(side);
  const bound=side ? boundSide(side) : account.guardPair ? `${pairedGuard} AND ${unreservedSeat}` : pairedGuard;
  const live = `EXISTS (SELECT 1 FROM drafts d JOIN desk_accounts a ON a.id=${table}.reviewer
    WHERE d.id=${table}.draft AND d.nonce=${table}.revision AND (d.owner<>a.id OR (${side && reviewMode(env)==="human"?activeFounder("a.id"):"0"}))
    AND d.status IN ('received','screening','review') AND a.role IN ('contributor','reviewer') AND a.disabled=0)`;
  if(source)await prepareReadingCredits(env);
  if(codeReview)await prepareServiceCredits(env,codeStore);
  if(missionReview)await prepareServiceCredits(env,missionStore);
  if(errorReport)await prepareErrorReviewCredits(env);
  const results = await env.DB.batch([
    sql(env, `UPDATE ${table} SET body=?,salt=?,commitment=?
      WHERE draft=? AND revision=? AND reviewer=? AND commitment IS NULL AND ${live} AND ${bound} AND NOT (${suspendedSeat(table)})`, body, salt, commitment, ...key,...(side?[side.key,side.packet,side.conversation]:[])),
    sql(env, `UPDATE drafts SET status='review' WHERE id=? AND nonce=? AND status IN ('received','screening')
      AND EXISTS (SELECT 1 FROM ${table} WHERE draft=drafts.id AND revision=drafts.nonce AND commitment=?)`, draft.id,draft.nonce,commitment),
    ...(fields.reported_ai ? stamp(env,table,draft.id,commitment) : []),
    // No assessment enters the editorial or finance views until both reports are committed.
    sql(env, `INSERT INTO assessments(id,draft,reviewer,proposal_sha,body)
      SELECT commitment,draft,reviewer,revision,body FROM ${reviewSeats} WHERE draft=? AND revision=?
      AND (SELECT COUNT(commitment) FROM ${reviewSeats} WHERE draft=? AND revision=?)=2
      ORDER BY seat ON CONFLICT(id) DO NOTHING`, draft.id,draft.nonce,draft.id,draft.nonce),
    ...scoreControls(env,draft.id,draft.nonce),
    ...accrueReadingReview(env,draft,account.id,source,commitment),
    ...(codeReview ? accrueCodeReview(env,draft,account.id,codeReview,commitment) : []),
    ...(missionReview ? accrueMissionReview(env,draft,account.id,missionReview,commitment) : []),
    ...(errorReport ? accrueErrorReview(env,draft,account.id,errorReport,JSON.parse(draft.proposal).field,commitment) : []),
    sql(env, `SELECT body,commitment,(SELECT status FROM drafts WHERE id=draft) AS status FROM ${table}
      WHERE draft=? AND revision=? AND reviewer=? AND commitment IS NOT NULL`, ...key),
  ]);
  const stored = results.at(-1).results[0];
  insist(stored?.commitment, "The revision or referee appointment changed", 409);
  insist(stored.body === body, "Your verdict is already sealed for this revision", 409);
  if(env.REVIEW_PAIR_POLICY){
    const peers=await all(env,`SELECT reviewer FROM ${reviewSeats} WHERE draft=? AND revision=? AND commitment IS NOT NULL`,draft.id,draft.nonce);
    if(peers.length===2)for(const peer of peers.slice(0,side?1:2))await checkReciprocalPair(env,draft,peer.reviewer);
  }
  return {data: {assessment: stored.commitment, status: stored.status}};
}
