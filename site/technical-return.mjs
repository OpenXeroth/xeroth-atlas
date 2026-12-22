import {savedOutputs} from "./saved-output.mjs";
import { all, canonical, first, sha } from "./record.mjs";

export const returnGateTable=`CREATE TABLE IF NOT EXISTS technical_returns(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,evidence TEXT NOT NULL,
  reason TEXT NOT NULL,PRIMARY KEY(draft,revision))`;

// Sealed opinions and checker receipts are both retained. An editor can return work
// when the exact revision failed its mechanical gate. This never permits acceptance.
export async function technicalReturn(env,draft,decision){
  const proposal=draft.proposal ? JSON.parse(draft.proposal) : {};
  for (const [table,kind] of [["milestone_proof_receipts","proof"],["milestone_calculation_receipts","calculation"],["mission_proof_openings","opening"]]){
    if (!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table)) continue;
    const row=await first(env,"SELECT body,digest"+(kind==="calculation"?",excerpts":"")+" FROM "+table+" WHERE draft=? AND revision=?",draft.id,draft.nonce);
    if (!row || await sha(row.body)!==row.digest) continue;
    const body=JSON.parse(row.body);
    const saved=kind==="calculation" && body.checks ? savedOutputs(body,JSON.parse(row.excerpts||"{}")) : [];
    const reason=kind==="calculation" && body.calculation_replay && body.calculation_replay.outcome!=="matches" ? "The assigned input replay failed: "+body.calculation_replay.outcome :
      kind==="calculation" && (body.experiment?.outcome==="not_reproduced" || body.checks?.some(c=>c.status!=="succeeded" && !saved.includes(c.file)) || (body.comparison && body.comparison.outcome!=="matches")) ? "Submitted calculation failed the execution or output comparison" :
      kind==="proof" && body.objections?.length ? "Submitted proof did not pass the fixed replay" :
      kind==="opening" && body.some(c=>c.status==="unsupported_statement" && c.reason==="challenge_not_elaborated" && c.build) ? "Lean could not compile the submitted fixed declaration" :
      kind==="opening" && proposal.target_disproof && body.some(c=>c.worked_conclusion?.status==="holds") ? "At the supplied input the original conclusion holds, so it does not disprove the target" :
      kind==="opening" && proposal.mode==="mission" && body.some(c=>c.worked_conclusion?.status==="refuted_at_input") ? "Lean and Nanoda verified that the proposed conclusion is false at the submitted input" :
      kind==="opening" && body.some(c=>c.status==="closed") ? "Standard automation independently proved the proposed target" :
      kind==="opening" && body.some(c=>c.prior_search?.native_proof) ? "An earlier accepted proof already exists" : null;
    if(reason) return {reason,digest:row.digest};
  }
  if (decision==="revision requested") {
    const invalid=await all(env,`SELECT commitment FROM referee_assignments WHERE draft=? AND revision=?
      AND commitment IS NOT NULL AND NOT (
        json_extract(body,'$.basis')='independent_person'
        OR (json_extract(body,'$.basis')='second_model' AND COALESCE(json_array_length(body,'$.independence.reviewer_models'),0)>0))
      ORDER BY seat`,draft.id,draft.nonce);
    if(invalid.length) return {reason:"A sealed report lacks the evidence required for independent review",
      digest:await sha(canonical([draft.id,draft.nonce,invalid.map(r=>r.commitment)]))};
  }
  return null;
}
