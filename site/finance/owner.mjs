// Shared, private owner credentials are served by the Sepolia ledger object.
import { sha } from "../record.mjs";
import { requireValue } from "./ledger.mjs";

export const randomToken = () => crypto.randomUUID() + crypto.randomUUID();
export const originalOrigin =
  "https://xeroth-atlas-sepolia.graham-8a8.workers.dev";
export const accountOrigin = "https://atlas-sepolia.xeroth.ai";
export const ownerCookie = "__Host-atlas_owner";
export function cookie(req, name) {
  return (req.headers.get("cookie") || "")
    .split(/;\s*/)
    .find((v) => v.startsWith(name + "="))
    ?.slice(name.length + 1);
}
export function setCookie(name, value, seconds, sameSite = "Strict") {
  return (
    name +
    "=" +
    value +
    "; Path=/; HttpOnly; Secure; SameSite=" +
    sameSite +
    "; Max-Age=" +
    seconds
  );
}
export function validSession(db, session, now = Date.now()) {
  return (
    !!session &&
    session.expires > now &&
    (session.idleUntil ?? session.expires) > now &&
    (session.epoch || 0) === (db.get("session-epoch", session.owner) || 0) &&
    session.created >= (db.get("revoked-before", session.owner) || 0)
  );
}
export function newSession(db, digest, owner, method, extra = {}) {
  const now = Date.now();
  return db.put("session", digest, {
    owner,
    method,
    created: now,
    epoch: db.get("session-epoch", owner) || 0,
    expires: now + 8 * 3600000,
    idleUntil: now + 30 * 60000,
    ...extra,
  });
}
export function fresh(session) {
  return (
    !!session &&
    (session.method ?? "passkey") === "passkey" &&
    Date.now() - session.created < 300000
  );
}
export function financial(session) {
  return (
    !!session &&
    (session.method ?? "passkey") === "passkey" &&
    Date.now() - session.created < 900000
  );
}
export function ownedRows(db, kind, owner) {
  return db.sql
    .exec(
      "SELECT id,value FROM objects WHERE kind=? AND json_extract(value,'$.owner')=?",
      kind,
      owner,
    )
    .toArray()
    .map((r) => ({ id: r.id, ...JSON.parse(r.value) }));
}
export function audit(db, owner, event) {
  db.put("owner-event", crypto.randomUUID(), {
    owner,
    event,
    time: Date.now(),
  });
}
export function limit(db, key, maximum, ms) {
  const old = db.get("auth-limit", key),
    now = Date.now();
  const entry = old?.until > now ? old : { until: now + ms, count: 0 };
  requireValue(
    entry.count < maximum,
    "Too many attempts. Please try again later.",
  );
  db.put("auth-limit", key, { ...entry, count: entry.count + 1 });
}
export async function sessionDigest(req) {
  const raw = cookie(req, ownerCookie) || cookie(req, "atlas_fin");
  return raw && /^[a-f0-9-]{32,90}$/.test(raw) ? sha(raw) : null;
}
