import { all, insist } from "./record.mjs";

const open = ["received", "screening", "review"];

export function missionEvidence(draft) {
  return open.includes(draft.status) &&
    (draft.proposal.mode === "mission" || Boolean(draft.proposal.milestone));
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

export async function reviewQueue(env, account, desk = false) {
  const role = account?.role;
  const editor = role === "editor";
  const machine = role === "mission_reader";
  insist(editor || role === "reviewer" || (machine && !desk), "Reviewer account required", 403);
  const status = desk ? [...open, "revision requested"] : open;
  const rows = await all(env, `SELECT d.id,d.nonce,d.status,d.proposal,
      CASE WHEN ? THEN d.feedback END AS feedback,
      CASE WHEN ? THEN o.credit END AS owner_credit, CASE WHEN ? THEN o.role END AS owner_role,
      (SELECT json_object('id',s.id,'reviewer',s.reviewer,'body',json(s.body)) FROM assessments s
        WHERE s.draft=d.id AND s.proposal_sha=d.nonce AND (? OR s.reviewer=?)
        ORDER BY s.rowid DESC LIMIT 1) AS assessment
      FROM drafts d JOIN desk_accounts o ON o.id=d.owner
      WHERE d.status IN (${status.map(() => "?").join(",")}) AND (? OR d.owner<>?)
      AND (?=0 OR json_extract(d.proposal,'$.mode')='mission' OR json_type(d.proposal,'$.milestone')='object')
      ORDER BY d.rowid LIMIT ?`,
      +editor, +editor, +editor, +editor, account.id, ...status, +editor, account.id, +machine, desk ? 24 : 50);
  return rows.map(row => {
    const proposal = JSON.parse(row.proposal);
    if (!editor) {
      delete proposal.credit;
      delete proposal.proposed_by;
      delete row.owner_credit;
      delete row.owner_role;
      delete row.feedback;
    }
    return {
      ...row, proposal, assessment: !machine && row.assessment ? JSON.parse(row.assessment) : null,
      files: proposal.artifacts?.map(x => "/draft-files/" + row.id + "/" + x.sha256),
    };
  });
}
