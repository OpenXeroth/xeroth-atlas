import {activeFounder,foundingRuling} from "./founding-review.mjs";
import {companions,reviewSeats} from "./paired-review.mjs";
import {stamp} from "./ai-disclosure.mjs";
import {independentChallengerReview} from "./scientific-challenge.mjs";
import {prepareExchanges} from "./author-response.mjs";
import {seniorCreditStatements} from "./senior-service.mjs";
import {pairHolds,noPairHold} from "./referee-draws.mjs";
import {suspendedSeat} from "./review-standing.mjs";
import {partiesTable} from "./gap-resolution.mjs";
import { reviewMode, prepareCertificates } from "./contribution-certificates.mjs";
import { recusals } from "./review-recusal.mjs";
import { prepareControls } from "./review-controls.mjs";
import { canonical, first, insist, sha, sql, words } from "./record.mjs";
import { broadField, broadSQL } from "./referee-fields.mjs";

export const seniorTable = `CREATE TABLE IF NOT EXISTS senior_reviews (
  draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL, reviewer TEXT NOT NULL REFERENCES desk_accounts(id),
  field TEXT NOT NULL, standing TEXT NOT NULL, assigned_at TEXT NOT NULL, body TEXT, salt TEXT, commitment TEXT UNIQUE,
  PRIMARY KEY(draft,revision), CHECK ((body IS NULL AND salt IS NULL AND commitment IS NULL) OR
    (body IS NOT NULL AND salt IS NOT NULL AND commitment IS NOT NULL)))`;

// A named field specialist is appointed by the operator for one disputed revision, in the broad field of its mission.
export async function appointSenior(env, appointment) {
  const {draft,revision,reviewer} = appointment;
  const field = broadField(words(appointment.field,"research field",120));
  const standing = words(appointment.standing,"evidence of field standing",1500);
  const mode = reviewMode(env);
  insist(mode, "Verified referee identity required", 409);
  await prepareControls(env);
  await sql(env,seniorTable).run();
  await sql(env,companions).run();
  await sql(env,pairHolds).run();
  await sql(env,partiesTable).run();
  await prepareCertificates(env);
  await prepareExchanges(env);
  await sql(env,recusals).run();
  await sql(env,`INSERT INTO senior_reviews(draft,revision,reviewer,field,standing,assigned_at)
    SELECT d.id,d.nonce,a.id,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    FROM drafts d JOIN desk_accounts a ON a.id=? AND a.role IN ('contributor','reviewer') AND a.disabled=0
    JOIN referee_identity i ON i.account=a.id AND i.mode=? AND i.verified_at IS NOT NULL
    JOIN reviewer_fields f ON f.reviewer=a.id AND f.mode=i.mode AND f.field=?
    WHERE d.id=? AND d.nonce=? AND d.status='review' AND d.owner<>a.id AND a.id<>? AND ${noPairHold('d.owner','a.id')}
    AND ${independentChallengerReview}
        AND NOT EXISTS(SELECT 1 FROM author_exchanges x WHERE x.id=json_extract(d.proposal,'$.author_response.exchange') AND x.recipient=a.id)
        AND NOT EXISTS(SELECT 1 FROM original_gap_parties x WHERE json_extract(d.proposal,'$.gap_resolution.outcome')='refuted'
        AND x.id=json_extract(d.proposal,'$.gap_resolution.gap.id') AND x.revision=json_extract(d.proposal,'$.gap_resolution.gap.revision') AND x.account=a.id)
    AND ${broadSQL(`COALESCE(json_extract(d.proposal,'$.field'),
      (SELECT json_extract(r.body,'$.content.field') FROM revisions r WHERE r.id=json_extract(d.proposal,'$.target.id')
       AND r.revision=json_extract(d.proposal,'$.target.revision')))`)}=? COLLATE NOCASE
    AND NOT EXISTS (SELECT 1 FROM review_recusals WHERE draft=d.id AND reviewer=a.id)
    AND NOT EXISTS (SELECT 1 FROM review_holds WHERE reviewer=a.id AND cleared_score IS NULL)
    AND NOT EXISTS (SELECT 1 FROM review_controls WHERE owner=d.owner AND revision=d.nonce)
    AND NOT EXISTS (SELECT 1 FROM assessments WHERE draft=d.id AND proposal_sha=d.nonce AND reviewer=a.id)
    AND EXISTS (SELECT 1 FROM ${reviewSeats} WHERE draft=d.id AND revision=d.nonce
      GROUP BY draft,revision HAVING COUNT(commitment)=2 AND COUNT(DISTINCT json_extract(body,'$.verdict'))=2)
    ON CONFLICT(draft,revision) DO NOTHING`,field,standing,reviewer,mode,field,draft,revision,env.MISSION_READER_ACCOUNT || "",field).run();
  const row = await first(env,"SELECT reviewer,field,standing FROM senior_reviews WHERE draft=? AND revision=?",draft,revision);
  insist(row && row.reviewer===reviewer && row.field===field && row.standing===standing, "No matching independent appointment for this split",409);
  return {draft,revision,field,reviewer};
}

export async function adjudicate(env,draft,account,fields,verdict) {
  insist((fields.founding_ruling && fields.basis==="self") || fields.basis==="independent_person" || fields.basis==="second_model" && fields.independence?.reviewer_models?.length, "Name the models used for this review",422);
  insist(["accept","reject"].includes(verdict),"Choose a verdict");
  const body=canonical({...fields,verdict});
  const salt=crypto.randomUUID();
  const commitment=await sha(canonical([draft.id,draft.nonce,salt,JSON.parse(body)]));
  const key=[draft.id,draft.nonce,account.id];
  const ownerRuling=fields.founding_ruling===true;
  const credit=ownerRuling ? [] : await seniorCreditStatements(env,draft,account.id,commitment);
  const results=await env.DB.batch([
    sql(env,`UPDATE senior_reviews SET body=?,salt=?,commitment=? WHERE draft=? AND revision=? AND reviewer=? AND body IS NULL
      AND EXISTS(SELECT 1 FROM drafts d JOIN desk_accounts a ON a.id=senior_reviews.reviewer WHERE d.id=senior_reviews.draft
        AND d.nonce=senior_reviews.revision AND d.status='review' AND a.role IN ('contributor','reviewer') AND a.disabled=0
        AND ${ownerRuling && reviewMode(env)==="human"?`senior_reviews.standing='${foundingRuling}' AND ${activeFounder("a.id")}
          AND EXISTS(SELECT 1 FROM referee_companions c JOIN referee_assignments r USING(draft,revision,reviewer)
            WHERE c.reviewer=a.id AND c.draft=d.id AND c.revision=d.nonce AND c.commitment IS NOT NULL AND r.commitment IS NOT NULL
            AND json_extract(c.body,'$.verdict')<>json_extract(r.body,'$.verdict'))`:`d.owner<>a.id AND senior_reviews.standing<>'${foundingRuling}'`})
      AND NOT (${suspendedSeat("senior_reviews")})`,body,salt,commitment,...key),
    ...(fields.reported_ai ? stamp(env,"senior_reviews",draft.id,commitment) : []),
    sql(env,`INSERT INTO assessments(id,draft,reviewer,proposal_sha,body)
      SELECT commitment,draft,reviewer,revision,body FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=? AND commitment=?
      ON CONFLICT(id) DO NOTHING`,...key,commitment),
    ...credit,
    sql(env,"SELECT body,commitment FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=?",...key),
  ]);
  const stored=results.at(-1).results[0];
  insist(stored?.commitment && stored.body===body,"Senior decision unavailable or already sealed",409);
  return {data:{assessment:stored.commitment,status:draft.status}};
}
