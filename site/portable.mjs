import { hostedReference } from "./reference.mjs";
import { catalogueControl } from "./record.mjs";
import { first, insist, sha } from "./record.mjs";
const prefix = "imports/formalpedia/index-v1/",
  jsonCache = new Map();
async function index(env, h) {
  if (jsonCache.has(h)) return jsonCache.get(h);
  const obj = await env.ARCHIVE.get(prefix + h + ".json");
  insist(obj, "Catalogue manifest missing", 503);
  const raw = await obj.arrayBuffer();
  insist((await sha(raw)) === h, "Catalogue manifest differs", 503);
  const value = JSON.parse(new TextDecoder().decode(raw));
  if (jsonCache.size >= 24) jsonCache.clear();
  jsonCache.set(h, value);
  return value;
}
export async function portable(env, snap) {
  const ref = hostedReference(env);
  const key = ref
    ? ref.snapshot === snap
      ? { sha: ref.lookup }
      : null
    : await first(
        catalogueControl(env),
        "SELECT sha FROM library_portable WHERE snapshot=?",
        snap,
      );
  if (!key) return null;
  const m = await index(env, key.sha);
  insist(m.snapshot === snap, "Wrong catalogue snapshot", 503);
  return m;
}
const number = (n) => String(n).padStart(12, "0");
async function read(env, m, table, start, end, limit, exclusive = false) {
  const blocks = await index(env, m.indexes[table]);
  let lo = 0,
    hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid][1] < start) lo = mid + 1;
    else hi = mid;
  }
  const result = [];
  for (let i = lo; i < blocks.length && blocks[i][0] <= end; i++) {
    const [, , offset, length, digest, h] = blocks[i];
    const object = await env.ARCHIVE.get(prefix + h + ".bin", {
      range: { offset, length },
    });
    insist(object, "Catalogue block missing", 503);
    const data = await object.arrayBuffer();
    insist(
      data.byteLength === length && (await sha(data)) === digest,
      "Catalogue block differs",
      503,
    );
    const lines = await new Response(
      new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text();
    for (const line of lines.split("\n")) {
      const row = JSON.parse(line);
      if (row[0] > end) return result;
      if (row[0] < start || (exclusive && row[0] === start)) continue;
      result.push(row);
      if (result.length === limit) return result;
    }
  }
  return result;
}
async function item(env, m, n) {
  const key = number(n),
    r = (await read(env, m, "items", key, key, 1))[0];
  if (!r) return null;
  return {
    snapshot: m.snapshot,
    n: r[1],
    atlas_id: r[2],
    kind: r[3],
    name: r[4],
    title: r[5],
    environment: m.environments[r[6]],
    ...(r.length === 11
      ? {
          source: {
            tag: r[6],
            shard: r[7],
            offset: r[8],
            size: r[9],
            sha: r[10],
          },
        }
      : { body: Uint8Array.from(atob(r[7]), (c) => c.charCodeAt(0)) }),
  };
}
export async function sourceRow(item) {
  if (!item.source)
    return new Response(
      new Blob([new Uint8Array(item.body)])
        .stream()
        .pipeThrough(new DecompressionStream("deflate")),
    ).json();
  const { tag, shard, offset, size, sha: expected } = item.source;
  insist(
    /^[a-f0-9]{40}$/.test(item.snapshot) &&
      /^[a-f0-9]{7,40}$/.test(tag) &&
      /^index-[0-9]+[.]jsonl$/.test(shard) &&
      Number.isSafeInteger(offset) &&
      offset >= 0 &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size <= 4194304 &&
      /^[a-f0-9]{64}$/.test(expected),
    "Invalid upstream record reference",
    503,
  );
  const last = offset + size - 1;
  const src =
    "https://raw.githubusercontent.com/prove2me/formalpedia/" +
    item.snapshot +
    "/envs/" +
    tag +
    "/" +
    shard +
    "?atlas_range=" +
    offset;
  const res = await fetch(src, {
    headers: {
      Range: "bytes=" + offset + "-" + last,
      "Accept-Encoding": "identity",
    },
    signal: AbortSignal.timeout(15000),
  });
  insist(
    res.status === 206 &&
      res.headers
        .get("content-range")
        ?.startsWith("bytes " + offset + "-" + last + "/"),
    "Upstream record range unavailable",
    503,
  );
  const raw = await res.arrayBuffer();
  insist(
    raw.byteLength === size && (await sha(raw)) === expected,
    "Upstream record digest mismatch",
    503,
  );
  return JSON.parse(new TextDecoder().decode(raw));
}
export async function byId(env, m, id) {
  const r = (await read(env, m, "identities", id, id, 1))[0];
  return r ? { item: await item(env, m, r[1]), sid: r[2] } : null;
}
export async function byTarget(env, m, tag, id) {
  const key = tag + ":" + id,
    r = (await read(env, m, "targets", key, key, 1))[0];
  return r ? item(env, m, r[1]) : null;
}
export async function evidenceIds(env, m, n, after, limit) {
  const base = number(n) + ":";
  return (
    await read(env, m, "solutions", base + after, base + "~", limit, !!after)
  ).map((r) => ({ id: r[1], sid: r[2] }));
}
export async function neighbours(env, m, n, incoming, after, limit) {
  const base = number(n) + ":";
  return (
    await read(
      env,
      m,
      incoming ? "incoming" : "outgoing",
      base + number(after),
      base + "~",
      limit,
      true,
    )
  ).map((r) => ({
    cursor: r[1],
    id: r[2],
    name: r[3],
    via: r[4],
    type: "upstream_import",
  }));
}
export async function browse(env, m, params, limit) {
  const after = Number(params.get("after") || 0),
    kind = params.get("kind"),
    rev = params.get("environment");
  const rows = [];
  let cursor = after;
  for (let i = 0; i < 8; i++) {
    const source = await read(
      env,
      m,
      "items",
      number(cursor),
      "999999999999",
      limit + 1,
      true,
    );
    for (const r of source) {
      if ((!kind || kind === r[3]) && (!rev || rev === m.environments[r[6]])) {
        if (rows.length === limit)
          return { snapshot: m.snapshot, results: rows, next: cursor };
        rows.push({
          n: r[1],
          id: r[2],
          kind: r[3],
          name: r[4],
          title: r[5],
          environment: m.environments[r[6]],
        });
      }
      cursor = r[1];
    }
    if (source.length <= limit)
      return { snapshot: m.snapshot, results: rows, next: null };
  }
  return { snapshot: m.snapshot, results: rows, next: cursor };
}
