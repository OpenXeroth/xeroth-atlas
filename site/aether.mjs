import { acceptedAnswer, acceptedWork } from "./accepted-work.mjs";
import { artifactName, evidenceKind, kindName, sourceLink, outcome, evidenceIndex } from "./evidence.mjs";
import { paperText, paperFields } from "./atlas-copy.mjs";
import { requireGoogleJob } from "./google-job.mjs";
import { historicalSubmission } from "./historical-submission.mjs";
import { CHECKS, ledger } from "./findings.mjs";
import { proofsForSource } from "./proof-returns.mjs";
import { url } from "./views.mjs";
import { canonical, insist, sha, hex, make } from "./record.mjs";

const prefix = "collections/aether/";
const headKey = prefix + "current.json";
const cached = new Map();
const spaces = new WeakMap();
let space = 0;
function keyFor(env, hash) {
  if (!spaces.has(env.PUBLISHED_ARCHIVE || env.ARCHIVE))
    spaces.set(env.PUBLISHED_ARCHIVE || env.ARCHIVE, ++space);
  return spaces.get(env.PUBLISHED_ARCHIVE || env.ARCHIVE) + ":" + hash;
}
export async function object(env, hash, cache = false) {
  insist(hex(hash), "Invalid corpus snapshot", 400);
  const k = keyFor(env, hash);
  if (cache && cached.has(k)) return cached.get(k);
  const o = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(
    prefix + hash + ".gz",
  );
  insist(o, "Corpus object unavailable", 404);
  const data = await new Response(
    o.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  if (cache) {
    if (cached.size >= 8) cached.delete(cached.keys().next().value);
    cached.set(k, data);
  }
  return data;
}
export async function syncCorpus(req, env, path, authorize = requireGoogleJob) {
  env = { ...env, PUBLISHED_ARCHIVE: null };
  if (path === "storage" && req.method === "GET") {
    insist(env.PROOF_FEED_KEY && req.headers.get("authorization") === "Bearer " + env.PROOF_FEED_KEY,
      "Storage credential required", 403);
    const qs = new URL(req.url).searchParams;
    const bucket = qs.get("bucket") === "staging" ? env.STAGING : env.ARCHIVE;
    const batch = await bucket.list({
      cursor: qs.get("cursor") || undefined,
      limit: 1000,
    });
    const totals = {};
    for (const o of batch.objects) {
      const kind = o.key.startsWith(prefix) ? "aether" : "other";
      totals[kind] = (totals[kind] || 0) + o.size;
    }
    return Response.json({
      count: batch.objects.length,
      bytes: totals,
      next: batch.truncated ? batch.cursor : null,
    });
  }
  await authorize(req, env.CORPUS_GOOGLE_SUB, "https://atlas.xeroth.ai/internal/aether/");
  if (path === "observed" && req.method === "PUT") {
    const snapshot = req.headers.get("x-atlas-base");
    const head = await env.ARCHIVE.head(headKey);
    insist(
      snapshot && head?.customMetadata?.snapshot === snapshot,
      "Corpus changed since observation",
      409,
    );
    await env.ARCHIVE.put(
      prefix + "observation.json",
      JSON.stringify({ snapshot, checked_at: new Date().toISOString() }),
    );
    return Response.json({ snapshot });
  }
  if (path === "errors" && req.method === "GET") {
    const errors = await ledger(env);
    insist(errors, "The list of reported errors is unavailable", 503);
    return Response.json({ errors });
  }
  if (path === "accepted" && req.method === "GET") return Response.json(await acceptedWork(env));
  if (path.startsWith("accepted/") && req.method === "GET") return Response.json(await acceptedAnswer(env, path.slice("accepted/".length)));
  if (path === "titles" && req.method === "GET") {
    const c = await catalogue(env);
    return Response.json(
      Object.fromEntries(
        (c?.m.groups || [])
          .filter((g) => g.bibliographic_title)
          .map((g) => [g.paper_version, { title: g.bibliographic_title, authors: g.authors, published: g.published, category: g.category,
            licence: g.licence, latest: g.latest, latest_date: g.latest_date, source_checked: g.source_checked, compared: g.compared, unchanged: g.unchanged }]),
      ),
    );
  }
  if (path === "head") {
    const old = await env.ARCHIVE.get(headKey);
    if (req.method === "GET")
      return old
        ? new Response(old.body, {
            headers: { "content-type": "application/json" },
          })
        : Response.json({});
    insist(req.method === "PUT", "Use PUT", 405);
    insist(
      (req.headers.get("x-atlas-base") || "") ===
        (old?.customMetadata?.snapshot || ""),
      "Corpus changed during refresh",
      409,
    );
    const h = await req.json();
    insist(
      hex(h.snapshot) &&
        hex(h.exporter) &&
        /^[a-f0-9]{40}$/.test(h.commit) &&
        Array.isArray(h.objects),
      "Invalid corpus release",
    );
    const manifest = await object(env, h.snapshot);
    insist(
      manifest.commit === h.commit &&
        manifest.exporter === h.exporter &&
        manifest.version === 1 &&
        manifest.groups.length &&
        manifest.counts.claims_files &&
        manifest.counts.results_files,
      "Incomplete corpus",
    );
    const find = manifest.find && (await object(env, manifest.find));
    const required = new Set([
      h.snapshot,
      ...(manifest.errors ? [manifest.errors] : []),
      ...(manifest.graph ? [manifest.graph] : []),
      ...(manifest.jobs ? [manifest.jobs] : []),
      ...(manifest.findings ? [manifest.findings] : []),
      ...(manifest.instructions ? [manifest.instructions] : []),
      ...(manifest.measured ? [manifest.measured] : []),
      ...(manifest.accepted || []),
      ...manifest.groups.flatMap((g) => [g.links, g.needs, g.earlier]).filter(Boolean),
      ...(manifest.former || []).map((g) => g.earlier),
      ...(find ? [manifest.find, ...find.blocks, ...Object.values(find.shards)] : []),
      ...Object.values(manifest.index),
      ...manifest.groups.map((g) => g.search).filter(Boolean),
      ...manifest.groups.flatMap((g) => g.parts.map((p) => p[1])),
      ...manifest.groups.flatMap((g) => g.files || []),
    ]);
    insist(
      h.objects.length === required.size &&
        h.objects.every((k) => required.delete(k)),
      "Corpus inventory mismatch",
    );
    const result = await env.ARCHIVE.put(headKey, JSON.stringify(h), {
      onlyIf: old ? { etagMatches: old.etag } : { etagDoesNotMatch: "*" },
      customMetadata: {
        snapshot: h.snapshot,
        published_at: new Date().toISOString(),
      },
    });
    insist(result, "Concurrent publication", 409);
    return Response.json({ snapshot: h.snapshot });
  }
  const m = /^objects\/([0-9a-f]{64})$/.exec(path);
  insist(req.method === "PUT" && m, "Unknown corpus operation", 404);
  const data = await req.arrayBuffer();
  insist(
    data.byteLength <= 15 * 1024 * 1024 && (await sha(data)) === m[1],
    "Incorrect object digest",
  );
  await env.ARCHIVE.put(prefix + m[1] + ".gz", data, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "application/gzip" },
  });
  return Response.json({ stored: m[1] });
}
// The public record holds the records of papers, so no address opens anything else.
const isPaper = (g) => g.family === "Papers";
export async function catalogue(env, pin) {
  const head = pin
    ? null
    : await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).head(headKey);
  let snapshot = pin || head?.customMetadata?.snapshot;
  if (head && !snapshot) {
    // A recovered object store can contain the verified bytes without R2's custom headers.
    const pointer = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(headKey);
    snapshot = pointer && (await pointer.json()).snapshot;
  }
  if (!snapshot) return null;
  const m = await object(env, snapshot, true);
  insist(
    m.version === 1 && Array.isArray(m.groups),
    "Unknown corpus snapshot",
    404,
  );
  const observation =
    !pin &&
    (await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(
      prefix + "observation.json",
    ));
  const o = observation ? await observation.json() : null;
  const checked_at =
    o?.snapshot === snapshot
      ? o.checked_at
      : head?.customMetadata?.published_at;
  return {
    m,
    snapshot,
    checked_at,
    published_at: head?.customMetadata?.published_at,
  };
}
const tokens = (s) => [
  ...new Set(s.toLowerCase().match(/[a-z0-9]{2,40}/g) || []),
];
const idPrefix = "urn:xeroth-atlas:source:";
function sourceId(g, r) {
  const s = g.identity + r.suffix;
  return (
    idPrefix +
    [
      s.slice(0, 8),
      s.slice(8, 12),
      s.slice(12, 16),
      s.slice(16, 20),
      s.slice(20),
    ].join("-")
  );
}
function groupInfo(g) {
  const { identity, parts, search, files, links, needs, earlier, ...info } = g;
  return info;
}
// A program or proof has its text in a separate object. Rows in older snapshots hold the text themselves.
export async function recordFile(env, r) {
  if (!r.file || typeof r.file.text === "string") return r.file || null;
  const { object: pack, ...file } = r.file;
  return { ...file, text: (await object(env, pack))[r.key] };
}
// One reply to an assistant holds at most this many characters of a file. next_offset leads to the rest.
const portion = 40000;
export function filePart(file, offset = 0) {
  const all = file.text.length;
  let end = Math.min(all, offset + portion);
  if (end < all && /[\ud800-\udbff]/.test(file.text[end - 1])) end--;
  return { ...file, text: file.text.slice(offset, end), offset, length: all, next_offset: end < all ? end : null };
}
function item(g, r, snapshot) {
  return {
    id: sourceId(g, r),
    key: r.key,
    title: paperText(r.title),
    kind: evidenceKind(r),
    ...(evidenceKind(r) === "gap" ? {missing_method: r.fields.type || null} : {}),
    ...(r.kind === "paper artifact" ? {file_type: artifactName(r)} : {}),
    ...(r.check_output ? {comparison: outcome(r.check_output)} : {}),
    withdrawal: paperText(r.fields.withdrawal) || null,
    url:
      "/collections/" +
      url(g.slug) +
      "?record=" +
      url(r.key) +
      "&snapshot=" +
      snapshot,
  };
}
// One part of the collections. A catalogue that a page has read once keeps the parts read through it, so that records of one paper share them.
function partOf(env, hash, cat) {
  const held = cat && (cat.parts ||= new Map());
  if (!held?.has(hash)) {
    const read = object(env, hash);
    if (!held) return read;
    held.set(hash, read);
  }
  return held.get(hash);
}
async function rowAt(env, g, suffix, cat) {
  const part = g.parts.find(([end]) => end >= suffix);
  return part && (await partOf(env, part[1], cat)).find((r) => r.suffix === suffix);
}
// The other states in which Atlas has published a record, the newest first. One that says the same as the record does now comes with true.
const otherStates = async (env, g, suffix, cat) => (g.earlier && (await partOf(env, g.earlier, cat))[suffix]) || [];
const rowIn = async (env, suffix, [part], cat) => (await partOf(env, part, cat)).find((r) => r.suffix === suffix);
// A record of today's collection. It keeps the revision under which it was first published until its file or its standing changes,
// however Atlas sets it out. The revision keeps its bytes, so how the record reads today comes beside it.
export async function recordNow(env, g, row, snapshot, states, cat) {
  const first = (states || (await otherStates(env, g, row.suffix))).findLast((n) => n[2]), shown = await sourceView(g, row, snapshot);
  if (!first) return shown;
  const { title, body } = shown.record.content;
  return { ...shown, record: (await sourceView(g, await rowIn(env, row.suffix, first, cat), first[1])).record, today: { title, body } };
}
// Resolve the author's question in the same collection snapshot as the map.
export async function openQuestionSource(env, cat, g, key) {
  const row = await rowAt(env, g, (await sha(key)).slice(0, 8), cat);
  if (row?.key !== key || row.kind !== "open question" || row.fields.answer || row.fields.withdrawal || row.fields.paper !== g.paper_version) return null;
  return (await recordNow(env, g, row, cat.snapshot, undefined, cat)).record;
}
// One record of a paper. With a revision, the record as it stood at that revision, also when it has changed since.
// The last argument is a snapshot, or a catalogue that the caller has read.
export async function aetherRecord(env, id, revision, pin) {
  if (!id.startsWith(idPrefix)) return null;
  const s = id.slice(idPrefix.length).replaceAll("-", ""), suffix = s.slice(24);
  const cat = pin?.m ? pin : await catalogue(env, pin);
  const g = [...(cat?.m.groups || []), ...(cat?.m.former || [])].find((g) => isPaper(g) && g.identity === s.slice(0, 24));
  if (!g || sourceId(g, { suffix }) !== id) return null;
  const [row, states] = await Promise.all([g.parts && rowAt(env, g, suffix, cat), otherStates(env, g, suffix, cat)]);
  const now = row ? await recordNow(env, g, row, cat.snapshot, states, cat) : null;
  if (!revision || now?.record.revision === revision) return now;
  // Until 26 December 2026 a record without a file named a file that does not exist and no version. A link to that form opens it too.
  const form = async (r, snapshot) => {
    for (const old of !r ? [] : r.blob ? [false] : [false, true]) {
      const shown = await sourceView(g, r, snapshot, old);
      if (shown.record.revision === revision) return shown;
    }
  };
  const other = await form(row, cat.snapshot);
  if (other) return { ...other, same_as: now.record.revision };
  for (const state of states) {
    const was = await form(await rowIn(env, suffix, state, cat), state[1]);
    if (was)
      return { ...was, ...(state[2] ? { same_as: now.record.revision } : { changed_since: now ? { revision: now.record.revision, url: "/papers/" + url(g.slug) + "?record=" + url(row.key) } : { revision: null, url: null } }) };
  }
  return null;
}
// Follow only explicit replacements within this paper and this catalogue.
// A missing link, different paper or cycle cannot establish a current claim.
export async function replacementClaim(env,id,pin){
  const cat=pin?.m ? pin : await catalogue(env,pin);
  const identity=id.slice(idPrefix.length).replaceAll("-","");
  const g=cat?.m.groups.find(x=>isPaper(x) && x.identity===identity.slice(0,24));
  if(!g)return null;
  let row=await rowAt(env,g,identity.slice(24),cat);
  const seen=new Set();
  while(row?.fields.withdrawal){
    if(seen.has(row.key))return null;
    seen.add(row.key);
    const match=/^superseded by (?:(.+)\/)?(claims\/[a-z]\d+)$/.exec(row.fields.withdrawal);
    if(!match || (match[1] && match[1]!==g.slug))return null;
    row=await rowAt(env,g,(await sha(match[2])).slice(0,8),cat);
    if(row?.key!==match[2])return null;
  }
  return seen.size ? item(g,row,cat.snapshot).url : null;
}
// A field in words. A reported error lists its checks and the corrections to its report.
const inWords = (v) => Array.isArray(v) ? v.map(inWords).join("\n") : v && typeof v === "object" ? [v.date, CHECKS[v.kind] || v.kind, v.why, v.detail].filter(Boolean).join(": ") : v;
// The fields that the body of a record was made of, in its order. The body alone does not say where a field ends.
const madeOf = new WeakMap();
export const fieldsOf = (record) => madeOf.get(record);
async function sourceView(g, r, snapshot, old = false) {
  const id = sourceId(g, r);
  const f = r.fields;
  // A claim that a researcher read into Atlas names the record of that reading instead of a file. A reported error or a table has
  // no file either. It is Atlas's own record, and its page on Atlas is its source.
  const atlasResearch = r.source_project === "atlas" || (!r.blob && !old), read = r.record;
  const version = r.blob || old ? r.blob : read ? read.revision : await sha(canonical(f));
  const owner = atlasResearch ? "Xeroth Atlas research" : "Aether";
  const origin = atlasResearch ? "native_atlas" : "migrated_aether";
  const locator = r.path || g.slug + "/" + r.key;
  const evidence = "https://atlas.xeroth.ai" + item(g, r, snapshot).url;
  // Pin the Git blob, so unrelated corpus updates do not change this record's revision.
  const cite = read ? "https://atlas.xeroth.ai/records/" + encodeURIComponent(read.id) + "/revisions/" + read.revision :
    !r.blob && !old ? "https://atlas.xeroth.ai/papers/" + url(g.slug) + "?record=" + url(r.key) :
    "https://api.github.com/repos/OpenXeroth/" +
    (atlasResearch ? "xeroth-atlas-research" : "aether") +
    "/git/blobs/" +
    r.blob;
  const parts = Object.entries(f).map(([k, v]) => [k, k.replaceAll("_", " ") + ": ", String(old && Array.isArray(v) ? v.join("\n") : inWords(v))]);
  const fullBody = parts.map(([, name, words]) => name + words).join("\n\n") || locator;
  const body =
    fullBody.length > 60000
      ? fullBody.slice(0, 60000).toWellFormed() +
        "\n\n[Excerpt. The full account is in the " +
        owner +
        " collection.]"
      : fullBody;
  const record = await make("source", id, {
    created_at: null,
    title: r.title,
    body,
    authors: [{ name: owner, role: "Source collection" }],
    contributors: [],
    sources: [
      {
        url: cite,
        version,
        locator,
        correspondence: owner + " source",
      },
    ],
    relations: [],
    artifacts: [],
    supersedes: [],
    licensing:
      "CC BY 4.0 for original " +
      owner +
      " prose. Referenced material retains its source terms.",
    field: g.family,
    citation: locator,
    version,
    provenance: {
      origin,
      snapshot: version,
      locator,
      tool_version: atlasResearch ? "atlas-research/1" : "aether-corpus/1",
      assistance: "Recorded by " + owner,
    },
  });
  madeOf.set(record, parts);
  return {
    record,
    status: {
      origin,
      publication: "imported_public_record",
      atlas_proof_check: "not_requested",
      source_correspondence: "not_reviewed",
      review: !f.withdrawal
        ? "unreviewed"
        : f.withdrawal.startsWith("superseded by ")
          ? "superseded"
          : "challenged",
      novelty: "not_assessed",
    },
    observations: [],
    support: f.withdrawal || "Source record",
    record_type: kindName(r),
    corpus_url: evidence,
    corpus_snapshot: snapshot,
  };
}
// Every paper Atlas has read, as the published corpus describes it.
export async function paperGroups(env, cat) {
  const c = cat || (await catalogue(env));
  return c ? c.m.groups.filter(isPaper).map(groupInfo) : [];
}
// One paper's group and all of its records.
export async function paperRows(env, slug, pin = null) {
  if (pin !== null) insist(hex(pin), "Invalid corpus snapshot", 400);
  const c = await catalogue(env, pin);
  const g = c?.m.groups.find((x) => x.slug === slug && isPaper(x));
  if (!g) return null;
  const parts = await Promise.all(g.parts.map(([, hash]) => object(env, hash)));
  return { group: g, rows: parts.flat(), snapshot: c.snapshot };
}
export async function corpus(env, params, slug) {
  const c = await catalogue(env, params.get("snapshot"));
  if (!c) return { available: false, results: [], next: null };
  const { m, snapshot } = c;
  const offset = Number(params.get("after") || 0);
  insist(Number.isSafeInteger(offset) && offset >= 0, "Invalid page", 400);
  const q = (params.get("q") || "").trim();
  insist(q.length <= 150, "Search is too long", 400);
  const terms = tokens(q);
  if (!slug && params.get("view") === "theorem-sources")
    return { snapshot, commit: m.commit, sources: m.theorem_sources || {} };
  if (!slug && params.get("view") === "changes") {
    const before = m.previous && (await object(env, m.previous, true));
    const prior = new Map((before?.groups || []).filter(isPaper).map((g) => [g.slug, g]));
    const changes = [];
    if (before) {
      for (const g of m.groups.filter(isPaper)) {
        const old = prior.get(g.slug);
        prior.delete(g.slug);
        if (!old || JSON.stringify(old.parts) !== JSON.stringify(g.parts))
          changes.push({
            slug: g.slug,
            title: g.title,
            change: old ? "updated" : "added",
            previous_count: old?.count || 0,
            count: g.count,
          });
      }
      for (const g of prior.values())
        changes.push({
          slug: g.slug,
          title: g.title,
          change: "removed",
          previous_count: g.count,
          count: 0,
        });
    }
    return {
      available: true,
      snapshot,
      commit: m.commit,
      previous_commit: before?.commit || null,
      previous_snapshot: m.previous || null,
      total: changes.length,
      results: changes.slice(offset, offset + 35),
      next: offset + 35 < changes.length ? offset + 35 : null,
    };
  }
  if (!slug) {
    let groups = m.groups;
    if (terms.length) {
      const matches = await Promise.all(
        terms.map(async (w) => {
          const shard = m.index[(await sha(w)).slice(0, 2)];
          const index = shard ? await object(env, shard) : {};
          return new Set(Object.hasOwn(index, w) ? index[w] : []);
        }),
      );
      groups = groups
        .filter((_, i) => matches.every((x) => x.has(i)))
        .sort(
          (a, b) =>
            Number(
              (b.title + " " + b.slug).toLowerCase().includes(q.toLowerCase()),
            ) -
            Number(
              (a.title + " " + a.slug).toLowerCase().includes(q.toLowerCase()),
            ),
        );
    }
    // The index counts places in the whole list, so the papers are chosen after it.
    groups = groups.filter(isPaper);
    if (params.get("kind"))
      groups = groups.filter((g) =>
        Object.hasOwn(g.counts, params.get("kind")) || (params.get("kind") === "gap" && g.withdrawn_claims == null),
      );
    if (params.get("family"))
      groups = groups.filter((g) => g.family === params.get("family"));
    const families = {};
    for (const g of m.groups.filter(isPaper))
      families[g.family] = (families[g.family] || 0) + 1;
    return {
      available: true,
      checked_at: c.checked_at,
      published_at: c.published_at,
      manifest_url:
        "https://archive.atlas.xeroth.ai/collections/aether/" +
        snapshot +
        ".gz",
      snapshot,
      commit: m.commit,
      archive: m.archive,
      counts: m.counts,
      coverage: m.coverage,
      families,
      total: groups.length,
      // The commands that each paper defines for its formulas come with that paper alone.
      results: groups.slice(offset, offset + 35).map(({ shorthands, ...g }) => groupInfo(g)),
      next: offset + 35 < groups.length ? offset + 35 : null,
    };
  }
  // A paper is held in one version. Its number with that version finds it too.
  const g = m.groups.find((x) => x.slug === slug && isPaper(x)) || m.groups.find((x) => x.slug === slug.replace(/v\d+$/, "") && isPaper(x));
  insist(g, "Unknown collection", 404);
  insist(g.slug === slug || groupInfo(g).paper_version?.replaceAll("/", "_") === slug, "Atlas holds " + groupInfo(g).paper_version + " and not this version", 404);
  const common = {
    available: true,
    snapshot,
    commit: m.commit,
    group: groupInfo(g),
  };
  if (params.has("record")) {
    const key = params.get("record");
    const row = await rowAt(env, g, (await sha(key)).slice(0, 8));
    insist(row && row.key === key, "Unknown source record. Send its whole key, such as claims/c001", 404);
    const paper = sourceLink(g);
    const linked = {};
    if (row.kind === "claim" || row.evidence?.length) {
      const index = evidenceIndex((await Promise.all(g.parts.map(([, h]) => object(env,h)))).flat());
      linked.linked_checks = (index.tests.get(key) || [row]).map(x => ({
        ...item(g,x,snapshot),
        outputs: index.checks(x).map(y => item(g,y,snapshot)),
      }));
    }
    return {
      ...common,
      record: {
        ...item(g, row, snapshot),
        fields: paperFields(row.fields),
        ...(row.external_artifacts
          ? { external_artifacts: row.external_artifacts }
          : {}),
        ...linked,
        ...(paper ? {paper_url: paper[0]} : g.paper_version ? {paper_url:"https://arxiv.org/abs/" + g.paper_version} : {}),
        ...(row.path ? { source_access: "repository membership required",
          source_url: "https://github.com/OpenXeroth/xeroth-atlas-research/blob/" + common.commit + "/" + row.path.split("/").map(encodeURIComponent).join("/") } : {}),
        ...(row.kind === "error" ? { claims: row.claims, ...(row.detail ? { detail: row.detail } : {}) } : {}),
        ...(row.check_output ? { check_output: row.check_output } : {}),
        ...(row.evidence ? { evidence: row.evidence } : {}),
        ...(row.results ? { results: row.results } : {}),
        ...(row.checked_by ? { checked_by: row.checked_by } : {}),
        ...(row.file ? { file: await recordFile(env, row) } : {}),
        ...(row.withheld ? { withheld: row.withheld } : {}),
        ...(row.upstream ? {upstream:row.upstream,archived_submission:await historicalSubmission(env,/^https:\/\/prove2\.me\/submissions\/([a-f0-9-]{36})$/.exec(row.upstream.url)?.[1])} : {}),
        ...(row.fields.theorem_ids?.length ||
        row.kind === "proof" ||
        row.kind === "claim" ||
        row.kind === "proof receipt" ||
        row.key.includes("/rb/") ||
        row.key.endsWith("/paper.txt") ||
        row.key.endsWith("/description.txt")
          ? {
              live_proofs: await proofsForSource(
                env,
                g.slug,
                key,
                row.fields.paper?.replace(/^arXiv:/, ""),
              ),
            }
          : {}),
        ...(row.record ? { accepted_work: { ...row.record, url: "https://atlas.xeroth.ai/records/" + encodeURIComponent(row.record.id) + "/revisions/" + row.record.revision } } : {}),
        blob: row.blob,
        path: row.path,
      },
    };
  }
  const n = 24,
    batch = 96;
  let position = offset,
    results = [];
  const filters = [...terms];
  if (params.get("kind") && params.get("kind") !== "gap") filters.push("kind:" + params.get("kind"));
  if (params.get("state")) filters.push("state:" + params.get("state"));
  const index = filters.length && g.search ? await object(env, g.search) : null;
  let pagesRead = 0;
  while (position < g.count && pagesRead < 4 && results.length < n) {
    const part = Math.floor(position / batch);
    if (
      index &&
      filters.some((w) => !Object.hasOwn(index, w) || !index[w].includes(part))
    ) {
      position = Math.min(g.count, (part + 1) * batch);
      continue;
    }
    pagesRead++;
    const chunk = await object(env, g.parts[part][1]);
    for (
      let j = position % batch;
      j < chunk.length && position < g.count && results.length < n;
      j++
    ) {
      const r = chunk[j];
      position++;
      if (params.get("kind") && params.get("kind") !== evidenceKind(r)) continue;
      if (params.get("state") === "withdrawn" && !r.fields.withdrawal) continue;
      if (terms.length) {
        const matched = new Set(
          tokens(
            [r.key, r.path, r.kind, paperText(r.title), ...Object.values(paperFields(r.fields))].join(
              " ",
            ),
          ),
        );
        if (!terms.every((w) => matched.has(w))) continue;
      }
      results.push(item(g, r, snapshot));
    }
  }
  return { ...common, results, next: position < g.count ? position : null };
}
