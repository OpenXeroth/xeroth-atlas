import { insist, sql, words } from "./record.mjs";
import {isReferee} from "./referee-fields.mjs";

export const recusals = `CREATE TABLE IF NOT EXISTS review_recusals(
  draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  reviewer TEXT NOT NULL REFERENCES desk_accounts(id), reason TEXT NOT NULL,
  seat TEXT NOT NULL, assigned_at TEXT NOT NULL,
  recused_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(draft,revision,reviewer))`;

// Both withdrawal and release of the seat are conditional on the same open,
// unsealed assignment. A racing report either seals first or loses the seat.
export async function recuse(env, draft, account, reason) {
  insist(isReferee(account), "Reviewer account required", 403);
  const disclosure = words(reason, "private reason for recusal", 1500);
  const key = [draft.id, draft.nonce, account.id];
  const current = `EXISTS (SELECT 1 FROM drafts d JOIN desk_accounts a ON a.id=?
    WHERE d.id=? AND d.nonce=? AND d.status IN ('received','screening','review')
    AND a.role IN ('contributor','reviewer') AND a.disabled=0)`;
  const changed = await env.DB.batch([
    ...[["referee_assignments","CAST(seat AS TEXT)"],["senior_reviews","'senior'"]].map(([table,seat]) =>
      sql(env,`INSERT INTO review_recusals(draft,revision,reviewer,reason,seat,assigned_at)
        SELECT draft,revision,reviewer,?,${seat},assigned_at FROM ${table}
        WHERE draft=? AND revision=? AND reviewer=? AND commitment IS NULL AND ${current}
        ON CONFLICT DO NOTHING`, disclosure,...key,account.id,draft.id,draft.nonce)),
    ...["referee_assignments","senior_reviews"].map(table =>
      sql(env,`DELETE FROM ${table} WHERE draft=? AND revision=? AND reviewer=? AND commitment IS NULL
        AND EXISTS(SELECT 1 FROM review_recusals WHERE draft=? AND revision=? AND reviewer=?)`, ...key,...key)),
    sql(env,"SELECT reason FROM review_recusals WHERE draft=? AND revision=? AND reviewer=?",...key),
  ]);
  insist(changed.at(-1).results[0]?.reason === disclosure, "Open unsealed assignment required", 409);
  return {data:{status:"recused"}};
}
