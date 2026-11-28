import { hostedReference } from "./reference.mjs";
import { catalogueControl } from "./record.mjs";
import { first, insist, sha } from "./record.mjs";

const cached = new Map();
function compare(a, b) {
  const left = a[Symbol.iterator](),
    right = b[Symbol.iterator]();
  while (true) {
    const x = left.next(),
      y = right.next();
    if (x.done || y.done) return x.done ? (y.done ? 0 : -1) : 1;
    const difference = x.value.codePointAt(0) - y.value.codePointAt(0);
    if (difference) return difference;
  }
}
function cursor(s) {
  if (!s) return null;
  try {
    const p = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
      ),
    );
    insist(
      Array.isArray(p) &&
        p.length === 4 &&
        typeof p[2] === "string" &&
        Number.isSafeInteger(p[3]),
      "Invalid search cursor",
      400,
    );
    return p;
  } catch {
    throw Object.assign(new Error("Invalid search cursor"), { status: 400 });
  }
}
export async function prefixSearch(env, snap, params, limit) {
  const ref = hostedReference(env);
  const row = ref
    ? ref.snapshot === snap
      ? { sha: ref.search }
      : null
    : await first(
        catalogueControl(env),
        "SELECT sha FROM library_search_index WHERE snapshot=?",
        snap,
      );
  if (!row) return null;
  const pfx = "imports/formalpedia/" + snap + "/search/";
  let m = cached.get(row.sha);
  if (!m) {
    const obj = await env.ARCHIVE.get(pfx + row.sha + ".json");
    insist(obj, "Search index unavailable", 503);
    const raw = await obj.arrayBuffer();
    insist((await sha(raw)) === row.sha, "Search index digest differs", 503);
    m = JSON.parse(new TextDecoder().decode(raw));
    if (cached.size >= 3) cached.clear();
    cached.set(row.sha, m);
  }
  const q = params.get("q").toLowerCase(),
    environment = params.get("environment"),
    kind = params.get("kind"),
    binding = JSON.stringify([q, kind, environment]),
    last = cursor(
      params.get("cursor") ||
        (!/^\d*$/.test(params.get("after") || "") ? params.get("after") : null),
    );
  insist(
    !last || (last[0] === snap && last[1] === binding),
    "Cursor belongs to another search",
    400,
  );
  const rows = [],
    floor = last ? last[2] : q;
  let l = 0,
    h = m.blocks.length;
  while (l < h) {
    const mid = (l + h) >> 1,
      block = m.blocks[mid];
    if (
      compare(block[2], floor) < 0 ||
      (last && block[2] === floor && block[3] <= last[3])
    )
      l = mid + 1;
    else h = mid;
  }
  let examined = 0,
    position = null,
    more = false;
  for (let i = l; i < m.blocks.length; i++) {
    const b = m.blocks[i];
    if (compare(b[0], q) > 0 && !b[0].startsWith(q)) break;
    if (examined++ >= 10) {
      more = true;
      break;
    }
    const obj = await env.ARCHIVE.get(pfx + b[7], {
      range: { offset: b[4], length: b[5] },
    });
    insist(obj, "Search block missing", 503);
    const raw = await obj.arrayBuffer();
    insist((await sha(raw)) === b[6], "Search block digest differs", 503);
    const text = await new Response(
      new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).text();
    for (const line of text.split("\n")) {
      const [k, n, id, type, name, title, tag] = JSON.parse(line);
      if (compare(k, floor) < 0 || (last && k === floor && n <= last[3]))
        continue;
      if (!k.startsWith(q)) {
        if (compare(k, q) > 0) break;
        continue;
      }
      const pair = [snap, binding, k, n];
      const matches = [name, title]
        .filter(Boolean)
        .map((s) => s.toLowerCase())
        .filter((s) => s.startsWith(q))
        .sort(compare);
      if (
        k === matches[0] &&
        (!kind || type === kind) &&
        (!environment || m.environments[tag] === environment)
      ) {
        if (rows.length === limit) {
          more = true;
          break;
        }
        rows.push({
          n,
          id,
          kind: type,
          name,
          title,
          environment: m.environments[tag],
          matched: k === name.toLowerCase() ? "formal name" : "title",
        });
      }
      position = pair;
    }
    if (more) break;
  }
  const next =
    more && position
      ? btoa(
          Array.from(new TextEncoder().encode(JSON.stringify(position)), (c) =>
            String.fromCharCode(c),
          ).join(""),
        )
      : null;
  return { snapshot: snap, results: rows, next };
}
