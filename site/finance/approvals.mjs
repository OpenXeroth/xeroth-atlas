import { requireValue } from "./ledger.mjs";

export async function deliverAward(service, id) {
  const { env, db } = service;
  const record = await env.DB.prepare(
    "SELECT * FROM research_award_outbox WHERE award=?",
  )
    .bind(id)
    .first();
  requireValue(record, "Approval instruction unavailable");
  const award = service.atomic(() => {
    const a = db.get("award", id);
    requireValue(
      a &&
        a.owner === record.beneficiary &&
        a.units === record.units &&
        a.role === record.role &&
        a.revision === record.revision,
      "Approval terms differ from the commission",
    );
    if (a.status !== "reserved") return a;
    return db.put("award", id, {
      ...a,
      status: "approved",
      assessment: record.assessment,
      publication: record.publication,
    });
  });
  if (!record.delivered)
    await env.DB.prepare(
      "UPDATE research_award_outbox SET delivered=1 WHERE award=?",
    )
      .bind(id)
      .run();
  return award;
}

export async function approveAward(service, award, draft, assessment) {
  await service.env.DB.prepare(
    `INSERT OR IGNORE INTO research_award_outbox
    (award,beneficiary,units,role,revision,assessment,publication)
    SELECT ?,?,?,?,?,?,publication FROM drafts WHERE id=? AND nonce=? AND status=?`,
  )
    .bind(
      award.id,
      award.owner,
      award.units,
      award.role,
      award.revision,
      assessment.id,
      draft.id,
      draft.nonce,
      draft.status,
    )
    .run();
  return deliverAward(service, award.id);
}
