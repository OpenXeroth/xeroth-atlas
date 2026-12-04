import {first,sha,sql} from "./record.mjs";

export const returnGateTable=`CREATE TABLE IF NOT EXISTS technical_returns(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,evidence TEXT NOT NULL,
  reason TEXT NOT NULL,PRIMARY KEY(draft,revision))`;

// Sealed opinions and checker receipts are both retained. An editor can return work
// when the exact revision failed its mechanical gate. This never permits acceptance.
export async function technicalReturn(env,draft){
  for (const [table,kind] of [["milestone_proof_receipts","proof"],["mission_proof_openings","opening"]]){
    if (!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table)) continue;
    const row=await first(env,"SELECT body,digest FROM "+table+" WHERE draft=? AND revision=?",draft.id,draft.nonce);
    if (!row || await sha(row.body)!==row.digest) continue;
    const body=JSON.parse(row.body);
    const reason=kind==="proof" && body.objections?.length ? "Submitted proof did not pass the fixed replay" :
      kind==="opening" && body.some(c=>c.status==="closed") ? "Standard automation independently proved the proposed target" :
      kind==="opening" && body.some(c=>c.prior_search?.native_proof) ? "An earlier accepted proof already exists" : null;
    if(reason) return {reason,digest:row.digest};
  }
  return null;
}
