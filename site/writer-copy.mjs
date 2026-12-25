// The whole private state as one JSON document, {"schema":[…],"data":{"table":[…]}}, with one row on each line. A message between two
// parts of the Worker holds 32 MiB at most, so the document goes through private storage. Both ends read and write it row by row.
import {sha256} from "@noble/hashes/sha2.js";
import {bytesToHex} from "@noble/hashes/utils.js";
import {enc, Failure, insist} from "./record.mjs";

export const copyKey = digest => "backups/native/writer/" + digest + ".json";
const page = 50;
// A few rows at a time, so that no query stays open while the writer waits for storage.
export function* rowsOf(db, table) {
  const name = '"' + table.replaceAll('"', '""') + '"';
  for (let after = null, found = page; found === page;) {
    const rows = db.exec("SELECT rowid AS copied_rowid,* FROM " + name + (after === null ? "" : " WHERE rowid>?") + " ORDER BY rowid LIMIT " + page,
      ...(after === null ? [] : [after])).toArray();
    found = rows.length;
    for (const {copied_rowid, ...row} of rows) { after = copied_rowid; yield row; }
  }
}
function* lines({schema, tables, rows}) {
  yield '{"schema":' + JSON.stringify(schema) + ',"data":{\n';
  for (const [i, table] of tables.entries()) {
    yield JSON.stringify(table) + ":[\n";
    let before = "";
    for (const row of rows(table)) { yield before + JSON.stringify(row); before = ",\n"; }
    yield "\n]" + (i + 1 < tables.length ? "," : "") + "\n";
  }
  yield "}}\n";
}
// The document in pieces of one size, as private storage takes them.
export function* pieces(state, size = 8 * 1024 * 1024) {
  let piece = new Uint8Array(size), used = 0;
  for (const line of lines(state))
    for (let rest = enc.encode(line); rest.length;) {
      const part = rest.subarray(0, size - used);
      piece.set(part, used);
      used += part.length;
      rest = rest.subarray(part.length);
      if (used === size) { yield piece; piece = new Uint8Array(size); used = 0; }
    }
  if (used) yield piece.subarray(0, used);
}
async function* texts(stream) {
  const reader = stream.getReader(), decoder = new TextDecoder("utf-8", {fatal:true});
  for (let rest = "", done = false; !done;) {
    const next = await reader.read();
    done = next.done;
    const found = (rest + (done ? decoder.decode() : decoder.decode(next.value, {stream:true}))).split("\n");
    rest = done ? "" : found.pop();
    for (const text of found) if (text) yield text;
  }
}
// Reads a document of this form, also one that scripts/restore_writer.py wrote.
export async function read(stream) {
  const rest = texts(stream), whole = ok => insist(ok, "This copy of the writer is damaged", 409);
  const head = /^\{"schema":(\[[^]*\]),"data":\{$/.exec((await rest.next()).value ?? "");
  whole(head);
  return {schema: JSON.parse(head[1]), async *entries() {
    let table = null;
    for await (const text of rest) {
      if (table === null) {
        if (text === "}}") return whole((await rest.next()).done);
        whole(/^"[^"\\]+":\[$/.test(text));
        table = text.slice(1, -3);
        yield {table};
      } else if (text === "]" || text === "],") table = null;
      else yield {table, row: JSON.parse(text.endsWith(",") ? text.slice(0, -1) : text)};
    }
    whole(false);
  }};
}
export function* entriesOf({tables, rows}) {
  for (const table of tables) { yield {table}; for (const row of rows(table)) yield {table, row}; }
}
// Two states with the same tables and the same rows in the same order have the same fingerprint.
export async function fingerprint(schema, entries) {
  const each = new Map(), hash = sha256.create();
  for await (const {table, row} of entries) {
    if (!each.has(table)) each.set(table, sha256.create());
    if (row) each.get(table).update(enc.encode(JSON.stringify(row) + "\n"));
  }
  hash.update(enc.encode(JSON.stringify([schema, [...each.keys()].sort().map(table => [table, bytesToHex(each.get(table).digest())])])));
  return bytesToHex(hash.digest());
}
// Writes the document to private storage under its own SHA-256, and says where it is. Everything else in the writer waits for it, and
// the runtime restarts a writer that lets others wait for 30 seconds, with every request that waits. So the copy gives up before that.
export async function store(bucket, state, patience = 20000) {
  let clock;
  const late = new Promise((_, stop) => { clock = setTimeout(() => stop(new Failure(503, "Private storage took too long for the copy of the writer")), patience); });
  late.catch(() => {});
  const soon = work => Promise.race([work, late]);
  try {
    const hash = sha256.create();
    let bytes = 0;
    for (const piece of pieces(state())) { hash.update(piece); bytes += piece.length; }
    const digest = bytesToHex(hash.digest()), key = copyKey(digest);
    if ((await soon(bucket.head(key)))?.size !== bytes) {
      const upload = await soon(bucket.createMultipartUpload(key)), sent = [];
      try {
        for (const piece of pieces(state())) sent.push(await soon(upload.uploadPart(sent.length + 1, piece)));
        await soon(upload.complete(sent));
      } catch (error) {
        await soon(upload.abort()).catch(() => {});
        throw error;
      }
    }
    return {digest, key, bytes};
  } finally {
    clearTimeout(clock);
  }
}
