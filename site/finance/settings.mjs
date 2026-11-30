import { sha } from "../record.mjs";
import { requireValue } from "./ledger.mjs";
import {
  accountOrigin,
  originalOrigin,
  audit,
  fresh,
  ownedRows,
  randomToken,
  validSession,
} from "./owner.mjs";

export async function settings(service, route, b, session, digest, origin) {
  const { db } = service,
    owner = session.owner;
  const credentials = () => ownedRows(db, "credential", owner);
  if (route === "settings")
    return {
      owner,
      passkeyFresh: fresh(session),
      method: session.method || "passkey",
      caseAccount: db.get("owner-case", owner),
      identities: ownedRows(db, "identity", owner).map(
        ({ id, provider, email }) => ({ id, provider, email }),
      ),
      devices: credentials().map(({ id, label, lastUsed }) => ({
        id,
        label: label || "Original passkey",
        lastUsed,
      })),
      sessions: ownedRows(db, "session", owner)
        .filter((s) => validSession(db, s))
        .map(({ id, method, created, expires }) => ({
          id,
          current: id === digest,
          method: method || "passkey",
          created,
          expires,
        })),
      agents: ownedRows(db, "agent", owner).map(({ id, target, label }) => ({
        id,
        target,
        label,
      })),
      enrolled: !!db.get("enrolled", owner),
      holdUntil: db.get("recovery-hold", owner) || 0,
      events: ownedRows(db, "owner-event", owner)
        .sort((a, b) => b.time - a.time)
        .slice(0, 20),
    };
  if (route === "settings/enroll") {
    const enrolled = db.get("enrolled", owner);
    requireValue(
      fresh(session) ||
        (!enrolled &&
          ["google", "password"].includes(session.method) &&
          Date.now() - session.created < 300000),
      enrolled
        ? "Confirm your existing passkey first"
        : "Sign in again with Google or email, then add your first passkey within five minutes",
    );
    const invite = randomToken();
    db.put("invite", await sha(invite), {
      owner,
      expires: Date.now() + 300000,
      additional: !!enrolled,
      origin,
      grant: digest,
      label: String(b.label || "Passkey").slice(0, 80),
    });
    return { invite };
  }
  requireValue(
    fresh(session),
    "Confirm your passkey within the last five minutes",
  );
  if (route === "settings/link-case") {
    requireValue(
      typeof b.key === "string" && /^[a-f0-9]{64}$/.test(b.key),
      "Enter the historical case account key",
    );
    const record = await service.env.CASE_DESK.proveKey(b.key);
    requireValue(
      record,
      "Historical key was not recognised by the Sepolia case desk",
    );
    return service.atomic(() => {
      const current = db.get("session", digest);
      requireValue(
        validSession(db, current) && fresh(current) && current.owner === owner,
        "Confirm your passkey again",
      );
      const previous = db.get("case-owner", record.id),
        linked = db.get("owner-case", owner);
      requireValue(
        (!previous || previous === owner) &&
          (!linked || linked.id === record.id),
        "These accounts already have a different link",
      );
      db.put("case-owner", record.id, owner);
      db.put("owner-case", owner, record);
      audit(db, owner, "Linked historical case account");
      return { linked: true };
    });
  }
  if (route === "settings/transfer") {
    requireValue(
      origin === originalOrigin,
      "Start the transfer on the original Sepolia desk",
    );
    const invite = randomToken();
    db.put("invite", await sha(invite), {
      owner,
      additional: true,
      origin: accountOrigin,
      transferSession: digest,
      expires: Date.now() + 300000,
      label: "Atlas Sepolia passkey",
    });
    audit(db, owner, "Requested passkey transfer to the Atlas Sepolia domain");
    return { invite, destination: accountOrigin + "/account" };
  }
  if (route === "settings/logout-all") {
    db.put("session-epoch", owner, (db.get("session-epoch", owner) || 0) + 1);
    audit(db, owner, "Signed out all devices");
    return { ok: true };
  }
  if (route === "settings/revoke-session") {
    requireValue(db.get("session", b.id)?.owner === owner, "Unknown session");
    db.put("session", b.id, null);
    return { ok: true };
  }
  if (route === "settings/remove-passkey") {
    requireValue(
      db.get("credential", b.id)?.owner === owner && credentials().length > 1,
      "Keep another working passkey",
    );
    db.put("credential", b.id, null);
    db.put("session-epoch", owner, (db.get("session-epoch", owner) || 0) + 1);
    audit(db, owner, "Removed a passkey and signed out all devices");
    return { ok: true };
  }
  if (route === "settings/unlink") {
    requireValue(
      db.get("identity", b.id)?.owner === owner && credentials().length,
      "Keep a working passkey",
    );
    db.put("identity", b.id, null);
    db.put("session-epoch", owner, (db.get("session-epoch", owner) || 0) + 1);
    audit(db, owner, "Removed linked sign-in");
    return { ok: true };
  }
  if (route === "settings/recovery") {
    const code = randomToken(),
      key = await sha(code);
    service.atomic(() => {
      for (const r of ownedRows(db, "recovery", owner))
        db.put("recovery", r.id, null);
      db.put("recovery", key, { owner });
      audit(db, owner, "Replaced recovery code");
    });
    return { recoveryCode: code };
  }
  if (route === "settings/agent") {
    requireValue(
      typeof b.target === "string" &&
        (await service.env.DB.prepare("SELECT id FROM heads WHERE id=?")
          .bind(b.target)
          .first()),
      "Choose an existing record ID",
    );
    const raw = "atlas_agent_" + randomToken();
    db.put("agent", await sha(raw), {
      owner,
      target: b.target,
      label: String(b.label || "Research agent").slice(0, 80),
    });
    audit(db, owner, "Issued scoped research credential");
    return { researchKey: raw };
  }
  if (route === "settings/revoke-agent") {
    requireValue(
      db.get("agent", b.id)?.owner === owner,
      "Unknown research credential",
    );
    db.put("agent", b.id, null);
    audit(db, owner, "Revoked research credential");
    return { ok: true };
  }
  if (route === "settings/remove-wallet") {
    db.put("owner-pair", owner, null);
    db.put("wallet", owner, null);
    db.put("wallet-challenge", owner, null);
    db.put("recovery-hold", owner, Date.now() + 48 * 3600000);
    audit(db, owner, "Removed withdrawal destination");
    return { ok: true };
  }
  throw Error("Unknown account setting");
}
