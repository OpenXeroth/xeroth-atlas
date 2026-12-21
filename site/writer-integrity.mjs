import { sha256 } from "@noble/hashes/sha2.js";
import { requireGoogleJob } from "./google-job.mjs";
import { enc, hex, insist } from "./record.mjs";

const digest = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const check = ok => insist(ok, "Writer consistency check failed", 409);

// Runs synchronously in the writer. No row, table name or per-table digest leaves it.
// Include optional tables even before backup support is added for them.
export function writerIntegrity(db) {
  check(!db.exec("PRAGMA foreign_key_check").next().value);
  const hash = sha256.create();
  const add = value => hash.update(enc.encode(JSON.stringify(value, (_, v) => {
    if (v instanceof ArrayBuffer) return { blob: digest(new Uint8Array(v)) };
    if (typeof v === "number") check(Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER);
    return v;
  }) + "\n"));
  const schema = db.exec(`SELECT type,name,sql FROM sqlite_master
    WHERE sql IS NOT NULL AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*'
    ORDER BY type,name`).toArray();
  add(schema);
  for (const { type, name } of schema) {
    if (type !== "table") continue;
    add(name);
    for (const row of db.exec('SELECT * FROM "' + name.replaceAll('"', '""') + '" ORDER BY rowid').raw())
      add(row);
  }
  let publication = null, archived = null, pending = false;
  for (const { seq, id, payload, parent, saved } of db.exec(`SELECT seq,id,payload,
    json_extract(payload,'$.parent') AS parent,archived AS saved FROM publications ORDER BY seq`)) {
    check(parent === (publication?.id ?? null) && hex(id) && digest(sha256(enc.encode(payload))) === id);
    check(saved === 0 || (saved === 1 && !pending));
    publication = { seq, id };
    if (saved) archived = publication;
    else pending = true;
  }
  check(publication);
  return { publication, archived, sha256: digest(hash.digest()) };
}

export async function integrityResponse(req, env, keys) {
  const url = new URL(req.url);
  insist(req.method === "GET" && !url.search && env.NATIVE_STATE === "active" &&
    env.NATIVE_ORIGIN === url.origin && env.INTEGRITY_GOOGLE_SUB &&
    env.INTEGRITY_GOOGLE_SUB !== env.PRIVATE_RECOVERY_GOOGLE_SUB, "Integrity reader required", 403);
  await requireGoogleJob(req, env.INTEGRITY_GOOGLE_SUB, url.origin + "/internal/integrity", keys);
  const writer = env.NATIVE_WRITER.getByName("atlas-native-science");
  return Response.json(await writer.integrity(), { headers: { "cache-control": "private,no-store" } });
}
