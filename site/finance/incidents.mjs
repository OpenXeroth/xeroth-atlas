import { audit, ownedRows } from "./owner.mjs";
import { requireValue } from "./ledger.mjs";

// The case closes only after both stores have applied the same decision.
// Repeating the same request completes an interrupted D1 update.
export async function accountStatus(service, { owner, caseId, decision }) {
  const { db, env } = service;
  requireValue(
    typeof caseId === "string" && /^[a-zA-Z0-9-]{8,90}$/.test(caseId),
    "Name the private support case",
  );
  requireValue(
    ["suspend", "restore", "close"].includes(decision),
    "Unknown account decision",
  );
  const account = await env.DB.prepare(
    "SELECT id FROM desk_accounts WHERE id=?",
  )
    .bind(owner)
    .first();
  requireValue(account, "Unknown Atlas account");
  const incident = service.atomic(() => {
    const current = db.get("account-status", owner);
    const prior = db.get("support-decision", caseId);
    if (prior) {
      requireValue(
        prior.owner === owner && prior.decision === decision,
        "Case decision already recorded",
      );
      return prior;
    }
    requireValue(
      !current || current.applied,
      "Complete the pending case decision first",
    );
    requireValue(current?.decision !== "close", "Account is closed");
    if (decision === "close") {
      const a = db.account(owner);
      requireValue(
        Object.values(a.balances).every((asset) =>
          Object.values(asset).every((x) => x === "0"),
        ) &&
          ownedRows(db, "award", owner).every((a) => a.status === "earned") &&
          !ownedRows(db, "offer", owner).some((o) => o.status === "offered"),
        "Resolve funds and commissions before closing the account",
      );
    }
    for (const order of db.orders().filter((o) => o.owner === owner))
      db.close(order, "case:" + caseId);
    for (const agent of ownedRows(db, "agent", owner))
      db.put("agent", agent.id, null);
    db.put("session-epoch", owner, (db.get("session-epoch", owner) || 0) + 1);
    const record = { owner, caseId, decision, applied: false };
    db.put("account-status", owner, record);
    audit(db, owner, "Account decision: " + decision);
    return db.put("support-decision", caseId, record);
  });
  if (incident.applied) return incident;
  // The D1 update is idempotent. Serialize changes for a single owner with the pending record above.
  await env.DB.prepare("UPDATE desk_accounts SET disabled=? WHERE id=?")
    .bind(decision === "restore" ? 0 : 1, owner)
    .run();
  return service.atomic(() => {
    const current = db.get("account-status", owner);
    if (current.caseId !== caseId) return db.get("support-decision", caseId);
    const completed = { ...incident, applied: true };
    db.put("account-status", owner, completed);
    return db.put("support-decision", caseId, completed);
  });
}
export function available(db, owner) {
  const status = db.get("account-status", owner);
  return !status || (status.applied && status.decision === "restore");
}
