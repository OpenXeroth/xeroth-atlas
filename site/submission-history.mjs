import { all, first, insist } from "./record.mjs";

export async function submissionHistory(env, account, after, limit, desk = false) {
  insist(account && account.role !== "mission_reader", "Sign in to view your submissions", 401);
  insist(Number.isInteger(limit) && limit >= 1 && limit <= 100, "Choose a page size from 1 to 100", 400);
  const cursor = after && await first(env, "SELECT rowid AS position FROM drafts WHERE owner=? AND id=?", account.id, after);
  insist(!after || cursor, "Submission history cursor unavailable", 400);
  const fields = desk
    ? `p.archived,json_extract(d.proposal,'$.title') AS title,
       (SELECT json_extract(r.body,'$.content.target.id') FROM revisions r WHERE r.seq=p.seq AND r.kind='review_decision' AND json_extract(r.status,'$.question_disposition') IS NULL LIMIT 1) AS output,
       (SELECT json_extract(r.body,'$.content.target.revision') FROM revisions r WHERE r.seq=p.seq AND r.kind='review_decision' AND json_extract(r.status,'$.question_disposition') IS NULL LIMIT 1) AS output_revision`
    : "d.nonce,d.proposal";
  const rows = await all(env, `SELECT d.id,d.status,d.feedback,d.publication,${fields} FROM drafts d
    ${desk ? "LEFT JOIN publications p ON p.id=d.publication" : ""}
    WHERE d.owner=? ${cursor ? "AND d.rowid<?" : ""} ORDER BY d.rowid DESC LIMIT ?`,
    account.id, ...(cursor ? [cursor.position] : []), limit + 1);
  const results = rows.slice(0, limit);
  if (!desk) for (const row of results) row.proposal = JSON.parse(row.proposal);
  return { results, next: rows.length > limit ? results.at(-1).id : null };
}
