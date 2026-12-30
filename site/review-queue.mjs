import {reviewMode} from "./contribution-certificates.mjs";
import {founder,offerRulings,activeFounder,foundingRuling} from "./founding-review.mjs";
import {reviewView} from "./mission-review.mjs";
import {legacyReports,outputNotice} from "./saved-output.mjs";
import {companions} from "./evidence-context.mjs";
import {delegated,workingAssistant,reviewSeats} from "./paired-review.mjs";
import {contributedReadings} from "./blind-contributor.mjs";
import { drawRounds, prepareRounds } from "./referee-round.mjs";
import { all, canonical, first, insist, sha } from "./record.mjs";
import {isReferee} from "./referee-fields.mjs";

const open = ["received", "screening", "review"];

export function missionEvidence(draft) {
  return open.includes(draft.status) && !draft.proposal.gap &&
    (draft.proposal.mode === "mission" || Boolean(draft.proposal.calculator || draft.proposal.proof_review_version || draft.proposal.milestone || (draft.proposal.printed_number && !draft.proposal.code_review_version)));
}

export function missionReader(req, account, id) {
  if (!account || account.id !== id) return account;
  const path = new URL(req.url).pathname;
  if (req.method === "GET" && (["/api/v1/desk/queue", "/api/v1/account"].includes(path) ||
      /^\/draft-files\/[a-f0-9-]{36}\/[a-f0-9]{64}$/.test(path))) {
    return { id: account.id, role: "mission_reader" };
  }
  return null;
}

export async function reviewPage(env, account, desk = false, after = "", limit = desk ? 24 : 50, only = null) {
  const role = isReferee(account) ? "reviewer" : account?.role;
  const editor = role === "editor";
  const machine = role === "mission_reader";
  insist(editor || role === "reviewer" || (machine && !desk), "Reviewer account required", 403);
  insist(Number.isInteger(limit) && limit >= 1 && limit <= 50, "Choose a queue page size from 1 to 50", 400);
  insist(!after || /^[a-f0-9-]{36}$/.test(after), "Invalid queue cursor", 400);
  const cursor = after && await first(env,"SELECT rowid AS position FROM drafts WHERE id=?",after);
  insist(!after || cursor, "The review queue cursor has expired", 409);
  const status = desk ? [...open, "revision requested"] : open;
  if (role === "reviewer") await drawRounds(env);
  else await prepareRounds(env);
  if(role==="reviewer" && desk)await offerRulings(env,account);
  const phase=role==="reviewer" && desk && (!account.agentKey || await workingAssistant(env,account)) && reviewMode(env)==="human" && !!await first(env,`SELECT 1 WHERE ?=${founder}`,account.id);
  // The connector needs the same form pins as the desk. Restrict this path to
  // one open report. A chat that writes a report never becomes the adjudicator.
  const ownForm=role==="reviewer" && desk && only && account.agentKey && reviewMode(env)==="human" &&
    await first(env,`SELECT 1 FROM drafts d JOIN referee_assignments r ON r.draft=d.id AND r.revision=d.nonce AND r.reviewer=d.owner
      LEFT JOIN referee_companions c ON c.draft=d.id AND c.revision=d.nonce
      WHERE d.id=? AND d.owner=? AND ${activeFounder("d.owner")} AND ${delegated("d.owner")}
      AND (r.commitment IS NULL OR c.commitment IS NULL)
      AND NOT EXISTS(SELECT 1 FROM senior_reviews s WHERE s.draft=d.id AND s.revision=d.nonce)`,only,account.id);
  const proofs=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='milestone_proof_receipts'");
  const proofReceipt=proofs ? "(SELECT json_object('digest',digest,'body',json(body)) FROM milestone_proof_receipts WHERE draft=d.id AND revision=d.nonce)" : "NULL";
  const calc=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='milestone_calculation_receipts'");
  const calculation=calc ? "(SELECT json_object('digest',digest,'receipt',json(body),'excerpts',json(excerpts)) FROM milestone_calculation_receipts WHERE draft=d.id AND revision=d.nonce)" : "NULL";
  const trials=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='calculator_trials'");
  const trial=trials ? "(SELECT body FROM calculator_trials WHERE draft=d.id AND revision=d.nonce)" : "NULL";
  const openings=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='mission_proof_openings'");
  const opening= openings ? "(SELECT json_object('digest',digest,'body',json(body)) FROM mission_proof_openings WHERE draft=d.id AND revision=d.nonce)" : "NULL";
  const rows = await all(env, `SELECT d.id,d.nonce,d.status,d.proposal,${trial} AS calculator_trial,${proofReceipt} AS proof_replay,${calculation} AS calculation_replay,${opening} AS proof_opening,
      CASE WHEN ? THEN d.feedback END AS feedback,
      CASE WHEN ? THEN o.credit END AS owner_credit, CASE WHEN ? THEN o.role END AS owner_role,
      (SELECT json_group_array(json_object('verdict',json_extract(body,'$.verdict'),'commitment',commitment,
          'body',CASE WHEN ? THEN json(body) WHEN EXISTS(SELECT 1 FROM senior_reviews WHERE draft=d.id AND revision=d.nonce AND reviewer=?)
          THEN json_object('reason',json_extract(body,'$.reason'),'inspected',json_extract(body,'$.inspected')) END,'salt',CASE WHEN ? THEN salt END))
        FROM ${reviewSeats} WHERE draft=d.id AND revision=d.nonce
        HAVING COUNT(commitment)=2) AS revealed,
      (SELECT reviewer=? FROM senior_reviews WHERE draft=d.id AND revision=d.nonce) AS senior,
      (SELECT standing='${foundingRuling}' FROM senior_reviews WHERE draft=d.id AND revision=d.nonce) AS founding_ruling,
      (SELECT json_extract(body,'$.verdict') FROM senior_reviews WHERE draft=d.id AND revision=d.nonce) AS adjudication,
      (SELECT count(*) FROM referee_assignments WHERE draft=d.id AND revision=d.nonce) AS assigned,
      EXISTS(SELECT 1 FROM referee_companions c WHERE c.draft=d.id AND c.revision=d.nonce AND c.reviewer=?) AS paired,
      COALESCE((SELECT json_object('id',commitment,'body',json(body))
         FROM ${reviewSeats} WHERE draft=d.id AND revision=d.nonce AND reviewer=? AND commitment IS NOT NULL),
      (SELECT json_object('id',s.id,'reviewer',s.reviewer,'body',json(s.body)) FROM assessments s
        WHERE s.draft=d.id AND s.proposal_sha=d.nonce AND (? OR s.reviewer=?)
        ORDER BY s.rowid DESC LIMIT 1)) AS assessment
      FROM drafts d JOIN desk_accounts o ON o.id=d.owner
      WHERE d.rowid>? AND (? IS NULL OR d.id=?) AND d.status IN (${status.map(() => "?").join(",")}) AND (? OR d.owner<>? OR (${ownForm?activeFounder("d.owner"):phase?activeFounder("d.owner")+" AND EXISTS(SELECT 1 FROM senior_reviews s WHERE s.draft=d.id AND s.revision=d.nonce AND s.reviewer=d.owner)":"0"}))
      AND (? OR COALESCE(json_extract(d.proposal,'$.mode'),'') NOT IN ('mission','question')
           OR ((length(json_extract(d.proposal,'$.proposal_pack_sha256'))=64 OR
               (json_extract(d.proposal,'$.mode')='mission' AND json_type(d.proposal,'$.proposal_pack_sha256') IS NULL
                AND json_type(d.proposal,'$.mission_referee_pack') IS NULL))
               AND length(trim(json_extract(d.proposal,'$.opportunity.review_criteria')))>0
               AND json_array_length(d.proposal,'$.milestones')>0
               AND json_array_length(d.proposal,'$.opportunity.prior_work_search.sources')>0))
      AND (? OR EXISTS (SELECT 1 FROM referee_assignments WHERE draft=d.id AND revision=d.nonce AND reviewer=?) OR EXISTS (SELECT 1 FROM senior_reviews WHERE draft=d.id AND revision=d.nonce AND reviewer=?))
      AND (?=0 OR (json_type(d.proposal,'$.gap') IS NULL AND (json_extract(d.proposal,'$.mode')='mission' OR json_type(d.proposal,'$.calculator')='object' OR json_extract(d.proposal,'$.proof_review_version')=1 OR json_type(d.proposal,'$.milestone')='object' OR (json_type(d.proposal,'$.printed_number')='object' AND json_type(d.proposal,'$.code_review_version') IS NULL))
        AND NOT EXISTS(SELECT 1 FROM review_controls c WHERE c.owner=d.owner AND c.revision=d.nonce)))
      ORDER BY d.rowid LIMIT ?`,
      +editor, +editor, +editor, +editor, account.id, +editor, account.id, account.id, account.id, +editor, account.id, cursor?.position || 0, only, only, ...status,
      +editor, account.id, +(role !== "reviewer"), +(role !== "reviewer"), account.id, account.id, +machine, limit + 1);
  const next = rows.length > limit ? rows[limit-1].id : null;
  const results = [];
  for(const row of rows.slice(0,limit)){
    const proposal = role==="reviewer" ? await reviewView(row) : JSON.parse(row.proposal);
    if(role==="reviewer" && proposal.mode==="mission" && !proposal.proposal_pack_sha256)continue;
    if(row.calculator_trial)row.calculator_trial=JSON.parse(row.calculator_trial);else delete row.calculator_trial;
    if(row.proof_opening){const opening=JSON.parse(row.proof_opening);row.proof_opening_sha=opening.digest;row.proof_opening=opening.body;}
    else delete row.proof_opening;
    if(row.calculation_replay)row.calculation_replay=JSON.parse(row.calculation_replay);
    else delete row.calculation_replay;
    if(proposal.target_disproof)row.disproof_sha256=await sha(canonical(proposal.target_disproof));
    if(row.proof_replay){
      const receipt=JSON.parse(row.proof_replay);
      row.proof_replay_sha256=receipt.digest;
      row.proof_replay=receipt.body;
    }
    else delete row.proof_replay;
    if (!editor) {
      delete proposal.credit;
      delete proposal.proposed_by;
      delete proposal.assistance;
      delete proposal.author_models;
      delete proposal.reported_ai;
      if(proposal.text_correction)proposal.text_correction={previous:proposal.text_correction.previous,changes:proposal.text_correction.changes};
      delete row.owner_credit;
      delete row.owner_role;
      delete row.feedback;
    }
    const revealed = row.revealed ? JSON.parse(row.revealed) : [];
    const round = !machine && row.assigned ? {
      outcome: row.adjudication || (revealed.length === 0 ? "awaiting verdicts" :
        revealed[0].verdict === revealed[1].verdict ? revealed[0].verdict :
        row.status==="revision requested" ? "Split. Revision requested" : "senior review required"),
      reports: revealed.map(r => editor ? r : {verdict:r.verdict,commitment:r.commitment,...(row.senior ? {body:r.body} : {})}),
    } : null;
    if (row.paired && round && !revealed.length) {
      row.assessment=null;
      round.outcome="Waiting for both assistant reviews";
    }
    if(!row.paired)delete row.paired;
    if(row.founding_ruling && row.senior){
      if(!phase || row.adjudication)continue;
      row.assessment=null;
      delete row.paired;
      round.founding_ruling=true;
    }
    delete row.founding_ruling;
    if (!machine && row.senior) round.senior_assignment = true;
    delete row.senior;
    delete row.adjudication;
    delete row.revealed;
    delete row.assigned;
    results.push({
      ...row, proposal, round, assessment: !machine && row.assessment ? JSON.parse(row.assessment) : null,
      files: proposal.artifacts?.map(x => "/draft-files/" + row.id + "/" + x.sha256),
    });
  }
  if(!machine){
    for(const row of results)if(row.proposal.milestone){
      row.related_evidence=await companions(env,row.id,row.proposal);
      const run=row.calculation_replay;
      if(run)row.legacy_reports=await legacyReports(env,row,row.proposal,run.receipt,run.excerpts);
      if(row.legacy_reports)row.legacy_reports.note=await outputNotice(row.legacy_reports,run.receipt,run.excerpts);
    }
    for(const row of results)if(row.proposal.formal_statement)row.contributor_readings=await contributedReadings(env,row.id,row.nonce);
  }
  return {results,next};
}
