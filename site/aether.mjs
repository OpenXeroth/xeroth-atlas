import { requireGoogleJob } from "./google-job.mjs";
import {historicalSubmission} from "./historical-submission.mjs";
import { proofsForSource } from "./proof-returns.mjs";
import { esc, heading, link, dl, page, url } from "./views.mjs";
import { insist, sha, hex, make } from "./record.mjs";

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
async function object(env, hash, cache = false) {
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
    if (cached.size >= 5) cached.delete(cached.keys().next().value);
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
  if (path === "titles" && req.method === "GET") {
    const c = await catalogue(env);
    return Response.json(
      Object.fromEntries(
        (c?.m.groups || [])
          .filter((g) => g.bibliographic_title)
          .map((g) => [g.paper_version, g.bibliographic_title]),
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
    const required = new Set([
      h.snapshot,
      ...Object.values(manifest.index),
      ...manifest.groups.map((g) => g.search).filter(Boolean),
      ...manifest.groups.flatMap((g) => g.parts.map((p) => p[1])),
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
async function catalogue(env, pin) {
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
  const { identity, parts, search, ...info } = g;
  return info;
}
function item(g, r, snapshot) {
  return {
    id: sourceId(g, r),
    key: r.key,
    title: r.title,
    kind: r.kind,
    withdrawal: r.fields.withdrawal || null,
    url:
      "/collections/" +
      url(g.slug) +
      "?record=" +
      url(r.key) +
      "&snapshot=" +
      snapshot,
  };
}
async function rowAt(env, g, suffix) {
  const part = g.parts.find(([end]) => end >= suffix);
  return part && (await object(env, part[1])).find((r) => r.suffix === suffix);
}
export async function aetherRecord(env, id, revision, pin) {
  if (!id.startsWith(idPrefix)) return null;
  const s = id.slice(idPrefix.length).replaceAll("-", "");
  const cat = await catalogue(env, pin);
  const g = cat?.m.groups.find((g) => g.identity === s.slice(0, 24));
  if (!g) return null;
  const r = await rowAt(env, g, s.slice(24));
  if (!r || sourceId(g, r) !== id) return null;
  const f = r.fields;
  const atlasResearch = r.source_project === "atlas";
  const owner = atlasResearch ? "Xeroth Atlas research" : "Aether";
  const origin = atlasResearch ? "native_atlas" : "migrated_aether";
  const locator = r.path;
  const evidence = "https://atlas.xeroth.ai" + item(g, r, cat.snapshot).url;
  // Pin the Git blob, so unrelated corpus updates do not change this record's revision.
  const cite =
    "https://api.github.com/repos/OpenXeroth/" +
    (atlasResearch ? "xeroth-atlas-research" : "aether") +
    "/git/blobs/" +
    r.blob;
  const fullBody =
    Object.entries(f)
      .map(
        ([k, v]) =>
          k.replaceAll("_", " ") + ": " + (Array.isArray(v) ? v.join("\n") : v),
      )
      .join("\n\n") || locator;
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
        version: r.blob,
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
    version: r.blob,
    provenance: {
      origin,
      snapshot: r.blob,
      locator,
      tool_version: atlasResearch ? "atlas-research/1" : "aether-corpus/1",
      assistance: "Recorded by " + owner,
    },
  });
  if (revision && revision !== record.revision) return null;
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
    corpus_url: evidence,
    corpus_snapshot: cat.snapshot,
  };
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
    const prior = new Map((before?.groups || []).map((g) => [g.slug, g]));
    const changes = [];
    if (before) {
      for (const g of m.groups) {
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
    if (params.get("kind"))
      groups = groups.filter((g) =>
        Object.hasOwn(g.counts, params.get("kind")),
      );
    if (params.get("family"))
      groups = groups.filter((g) => g.family === params.get("family"));
    const families = {};
    for (const g of m.groups)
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
      results: groups.slice(offset, offset + 35).map(groupInfo),
      next: offset + 35 < groups.length ? offset + 35 : null,
    };
  }
  const g = m.groups.find((x) => x.slug === slug);
  insist(g, "Unknown collection", 404);
  const common = {
    available: true,
    snapshot,
    commit: g.family === "Aether1 archive" ? m.archive : m.commit,
    group: groupInfo(g),
  };
  if (params.has("record")) {
    const key = params.get("record");
    const row = await rowAt(env, g, (await sha(key)).slice(0, 8));
    insist(row && row.key === key, "Unknown source record", 404);
    return {
      ...common,
      record: {
        ...item(g, row, snapshot),
        fields: row.fields,
        ...(row.external_artifacts
          ? { external_artifacts: row.external_artifacts }
          : {}),
        ...(g.paper_version
          ? { paper_url: "https://arxiv.org/abs/" + g.paper_version }
          : {}),
        source_access: "repository membership required",
        source_url:
          "https://github.com/OpenXeroth/xeroth-atlas-research/blob/" +
          common.commit +
          "/" +
          row.path.split("/").map(encodeURIComponent).join("/"),
        ...(row.check_output ? { check_output: row.check_output } : {}),
        ...(row.evidence ? { evidence: row.evidence } : {}),
        ...(row.results ? { results: row.results } : {}),
        ...(row.file ? { file: row.file } : {}),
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
                slug,
                key,
                row.fields.paper?.replace(/^arXiv:/, ""),
              ),
            }
          : {}),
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
  if (params.get("kind")) filters.push("kind:" + params.get("kind"));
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
      if (params.get("kind") && params.get("kind") !== r.kind) continue;
      if (params.get("state") === "withdrawn" && !r.fields.withdrawal) continue;
      if (terms.length) {
        const matched = new Set(
          tokens(
            [r.key, r.path, r.kind, r.title, ...Object.values(r.fields)].join(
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
function familyLabel(family) {
  return (
    {
      "Aether1 archive": "Historical collections",
      "Captain reviews": "Mission reviews",
    }[family] || family
  );
}
export function collectionLinks(data, q = "", kind = "") {
  function destination(g) {
    const params = new URLSearchParams({ snapshot: data.snapshot });
    if (q && !(g.title + " " + g.slug).toLowerCase().includes(q.toLowerCase()))
      params.set("q", q);
    if (kind) params.set("kind", kind);
    return "/collections/" + url(g.slug) + "?" + params;
  }
  return (
    "<ul class=listing>" +
    data.results
      .map(
        (g) =>
          "<li>" +
          link(destination(g), g.title) +
          "<div class=dim>" +
          esc(
            g.slug +
              " · " +
              familyLabel(g.family) +
              " · " +
              g.count.toLocaleString() +
              " records",
          ) +
          "</div></li>",
      )
      .join("") +
    "</ul>"
  );
}
export async function studies(env, params) {
  const c = await catalogue(env, params.get("corpus_snapshot"));
  if (!c) return { results: [], snapshot: null };
  const terms = tokens(params.get("q") || "");
  const results = c.m.groups.flatMap((g) => {
    const match =
      /^work-research--(experiments|candidates|evidence)--(.+)$/.exec(g.slug);
    if (!match) return [];
    const [, family, name] = match;
    const meta = g.study || {
      category: {
        experiments: "Admitted experiment",
        candidates: "Research candidate",
        evidence: "Research evidence",
      }[family],
    };
    const title = meta.title || name.replaceAll("-", " ");
    if (
      !terms.every((w) =>
        (title + " " + g.slug + " " + (meta.status || ""))
          .toLowerCase()
          .includes(w),
      )
    )
      return [];
    const qs = new URLSearchParams({ snapshot: c.snapshot });
    if (meta.key) qs.set("record", meta.key);
    return [
      {
        ...meta,
        title,
        slug: g.slug,
        url: "/collections/" + url(g.slug) + "?" + qs,
        records: g.count,
      },
    ];
  });
  return { snapshot: c.snapshot, results };
}
export function studiesList(data) {
  return ["Admitted experiment", "Research evidence", "Research candidate"]
    .map((category) => {
      const rows = data.results.filter((r) => r.category === category);
      if (!rows.length) return "";
      const label = {
        "Admitted experiment": "Admitted experiments",
        "Research evidence": "Research evidence",
        "Research candidate": "Research candidates",
      }[category];
      return (
        "<h2>" +
        label +
        "</h2><ul>" +
        rows
          .map(
            (r) =>
              "<li>" +
              link(r.url, r.title) +
              (r.status ? "<p>" + esc(r.status) + "</p>" : "") +
              "</li>",
          )
          .join("") +
        "</ul>"
      );
    })
    .join("");
}

export function coverage(d) {
  if (!d.available) return "";
  return (
    "<p>" +
    link("/collections?view=changes", "Latest research changes") +
    " · " +
    link("/cloud-collections", "Cloud evidence inventory") +
    " · " +
    link("/collections/work-research--areas", "Browse research by field") +
    " · " +
    link(
      "/collections/work-research?record=research%2FINDEX.md",
      "Experiment index",
    ) +
    " · " +
    link(
      "/collections/work-research?record=research%2FCANDIDATES.md",
      "Candidate decisions",
    ) +
    "</p><p>" +
    Object.entries(d.families)
      .map(([s, n]) =>
        link(
          "/collections?family=" + url(s),
          n.toLocaleString() + " " + familyLabel(s).toLowerCase(),
        ),
      )
      .join(" · ") +
    "</p><p>" +
    d.counts.claims_files.toLocaleString() +
    " claim-register entries and " +
    d.counts.results_files.toLocaleString() +
    " result-register entries, including withdrawn work.</p>" +
    (d.coverage
      ? "<p>" +
        d.coverage.records.toLocaleString() +
        " indexed entries. " +
        d.coverage.locator_only.toLocaleString() +
        " provide a file location and digest only.</p>"
      : "") +
    (d.checked_at
      ? "<p class=dim>Last checked on " +
        esc(new Date(d.checked_at).toUTCString()) +
        "</p>"
      : "")
  );
}
function sourceLink(href, doc, snapshot, groups) {
  if (href.startsWith("#")) return href;
  const base = new URL("https://source.invalid/" + doc.path);
  let target;
  try {
    target = new URL(href, base);
  } catch {
    return null;
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") return null;
  if (target.origin !== base.origin) return target.href;
  let path;
  try {
    path = decodeURIComponent(target.pathname).slice(1);
  } catch {
    return null;
  }
  const paper = /^aether2\/records\/([^/]+)\/(.+)$/.exec(path);
  if (paper)
    return (
      "/collections/" +
      url(paper[1]) +
      "?snapshot=" +
      snapshot +
      "&record=" +
      url(paper[2].replace(/^((?:claims|results)\/[a-z]\d+)\.txt$/, "$1")) +
      target.hash
    );
  for (const prefix of doc.historical ? ["archive-", "work-"] : ["work-"]) {
    const g = groups
      .filter(
        (g) =>
          g.slug.startsWith(prefix) &&
          (path + "/").startsWith(
            g.slug.slice(prefix.length).replaceAll("--", "/") + "/",
          ),
      )
      .sort((a, b) => b.slug.length - a.slug.length)[0];
    if (g)
      return (
        "/collections/" +
        url(g.slug) +
        "?snapshot=" +
        snapshot +
        (path.split("/").pop().includes(".") ? "&record=" + url(path) : "") +
        target.hash
      );
  }
  return null;
}
function researchAccount(text, doc, snapshot, groups) {
  const inline = (s) =>
    s
      .split(/(\[[^\]\n]+\]\([^)\s]+\))/g)
      .map((part) => {
        const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
        if (!m) return esc(part);
        const to = sourceLink(m[2], doc, snapshot, groups);
        return to ? link(to, m[1]) : esc(m[1]);
      })
      .join("");
  return text
    .split(/\n\s*\n/)
    .map((block) => {
      const h = /^#{1,6} (.+)$/.exec(block);
      if (h)
        return (
          '<h3 id="' +
          esc(
            h[1]
              .toLowerCase()
              .replace(/[^\p{L}\p{N} -]/gu, "")
              .replaceAll(" ", "-"),
          ) +
          '">' +
          inline(h[1]) +
          "</h3>"
        );
      const lines = block.trim().split("\n");
      if (lines.every((l) => l.startsWith("- ")))
        return (
          "<ul>" +
          lines.map((l) => "<li>" + inline(l.slice(2)) + "</li>").join("") +
          "</ul>"
        );
      if (lines.length > 1 && lines.every((l) => l.trim().startsWith("|"))) {
        const rows = lines.filter((l) => !/^\s*\|[| :\-]+\|?\s*$/.test(l));
        return (
          "<table>" +
          rows
            .map(
              (l, i) =>
                "<tr>" +
                l
                  .trim()
                  .replace(/^\||\|$/g, "")
                  .split("|")
                  .map((c) =>
                    i
                      ? "<td>" + inline(c.trim()) + "</td>"
                      : "<th>" + inline(c.trim()) + "</th>",
                  )
                  .join("") +
                "</tr>",
            )
            .join("") +
          "</table>"
        );
      }
      return "<p class=line>" + inline(block) + "</p>";
    })
    .join("");
}
export async function corpusPage(env, params, slug) {
  const d = await corpus(env, params, slug);
  insist(d.available, "The research collection is being published", 503);
  const g = d.group,
    r = d.record,
    q = params.get("q") || "";
  const next = new URLSearchParams(params);
  next.set("snapshot", d.snapshot);
  next.set("after", d.next);
  if (params.get("view") === "changes" && !g) {
    return page(
      "Research collection changes",
      heading("Research collection changes") +
        "<p>Source revision " +
        esc(d.commit) +
        (d.previous_commit ? " compared with " + esc(d.previous_commit) : "") +
        ".</p>" +
        (d.previous_snapshot
          ? "<p>" + d.total + " collections with changed records.</p>"
          : "<p>Initial published comparison.</p>") +
        "<ul>" +
        d.results
          .map(
            (x) =>
              "<li>" +
              link(
                "/collections/" +
                  url(x.slug) +
                  "?snapshot=" +
                  (x.change === "removed" ? d.previous_snapshot : d.snapshot),
                x.title,
              ) +
              " · " +
              esc(x.change) +
              " · " +
              x.previous_count +
              " → " +
              x.count +
              " records</li>",
          )
          .join("") +
        "</ul>" +
        (d.next !== null ? link("?" + next, "Next changes") : ""),
    );
  }
  const title = r?.title || g?.title || "Research collections";
  let body =
    link("/collections", "Research collections") +
    (g ? " / " + link("/collections/" + url(slug), slug) : "") +
    heading(title);
  if (r) {
    if (params.has("download")) {
      insist(
        r.file && (await sha(r.file.text)) === r.file.sha256,
        "No retained file for this record",
        404,
      );
      return new Response(r.file.text, {
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "x-content-type-options": "nosniff",
          "content-disposition":
            'attachment; filename="' +
            r.path
              .split("/")
              .pop()
              .replace(/[^a-z0-9_.-]/gi, "_") +
            '"',
        },
      });
    }
    if (r.file)
      body +=
        "<p>" +
        link(r.url + "&download=1", "Download " + r.path.split("/").pop()) +
        " · " +
        esc(r.file.license) +
        "</p>";
    if (r.paper_url)
      body +=
        "<p>" +
        link(r.paper_url, "Read the versioned source paper on arXiv") +
        "</p>";
    if (r.check_output)
      body +=
        "<h2>Recorded check output</h2><pre>" + esc(r.check_output) + "</pre>";
    body +=
      "<p>" +
      link(r.source_url, "Original file in the private research repository") +
      " · Repository access required</p>";
    if (r.external_artifacts)
      body +=
        "<h2>Versioned external artifacts</h2><p>These objects are held by the source project. Access follows the source permissions.</p>" +
        dl({ objects: r.external_artifacts });
    if (r.upstream)
      body +=
        "<p>" +
        (r.archived_submission ? link(r.archived_submission.record,"Read the matching historical submission on Atlas")+
          (r.archived_submission.original && r.archived_submission.original_sha256===r.upstream.sha256 ? " · "+link(r.archived_submission.original,"Read the original proof bytes") : "") :
          "The research source records a historical submission outside the retained Atlas register.") +
        "</p>";
    body +=
      "<p>" +
      esc(r.key + " · " + r.kind) +
      "</p>" +
      (r.withdrawal
        ? "<p><strong>Withdrawn</strong> " + esc(r.withdrawal) + "</p>"
        : "") +
      (Object.keys(r.fields).length ||
      r.file ||
      r.upstream ||
      r.external_artifacts ||
      r.check_output
        ? ""
        : "<p>This entry preserves the file location and Git digest. File contents are unavailable here.</p>") +
      dl(
        Object.fromEntries(
          Object.entries(r.fields).filter(([k]) => k !== "account"),
        ),
      );
    if (r.fields.account)
      body += researchAccount(
        r.fields.account,
        {
          path: r.path,
          commit: d.commit,
          historical: g.family === "Aether1 archive",
        },
        d.snapshot,
        (await catalogue(env, d.snapshot)).m.groups,
      );
    if (r.live_proofs?.results.length)
      body +=
        "<h2>Historical proof returns</h2><p>Prove2Me observation " +
        esc(r.live_proofs.checked_at) +
        "</p><ul>" +
        r.live_proofs.results
          .map(
            (p) =>
              "<li>" +
              link("/proof-returns/" + p.id, p.title) +
              " · " +
              esc(p.status) +
              "</li>",
          )
          .join("") +
        "</ul>";
    if (r.fields.theorem && !r.live_proofs?.results.length)
      body +=
        "<p>" +
        link(
          "/proof-returns?q=" + url(r.fields.theorem),
          "Check live theorem returns",
        ) +
        "</p>";
    if (g.family === "Papers") {
      const local = (key, label) =>
        link(
          "/collections/" +
            url(slug) +
            "?record=" +
            url(key) +
            "&snapshot=" +
            d.snapshot,
          label,
        );
      body +=
        "<p>" +
        (r.fields.claim?.match(/\bc\d+\b/g) || [])
          .map((k) => local("claims/" + k, k))
          .join(" · ") +
        "</p>";
      if (r.evidence?.length)
        body +=
          "<h2>Supporting files</h2><ul>" +
          r.evidence
            .map(
              (x) => "<li>" + local(x.key, x.label + " · " + x.key) + "</li>",
            )
            .join("") +
          "</ul>";
      if (r.results?.length)
        body +=
          "<h2>Used by results</h2><ul>" +
          r.results.map((k) => "<li>" + local(k, k) + "</li>").join("") +
          "</ul>";
      if (r.key.startsWith("claims/"))
        body +=
          "<p>" +
          link(
            "/collections/" +
              url(slug) +
              "?q=" +
              url(r.key.split("/")[1]) +
              "&snapshot=" +
              d.snapshot,
            "Find related results and corrections",
          ) +
          "</p>";
    }
    if (/^[0-9a-f-]{36}$/.test(r.fields.theorem_id || "") && !r.live_proofs?.results.some(proof=>proof.id===r.fields.theorem_id))
      body +=
        "<p>" +
        link(
          "/proof-returns?q=" + url(r.fields.theorem_id),
          "Find this theorem in the Atlas historical register",
        ) +
        "</p>";
    body +=
      "<p>" +
      link(
        "/records/" + url(r.id) + "?corpus_snapshot=" + d.snapshot,
        "Atlas record and revision history",
      ) +
      " · " +
      link("/contribute?record=" + url(r.id), "Contribute a finding") +
      "</p><p>" +
      link(
        "/api/v1/collections/" +
          url(slug) +
          "?record=" +
          url(r.key) +
          "&snapshot=" +
          d.snapshot,
        "Download this record (JSON)",
      ) +
      "</p>";
  } else {
    body += g
      ? "<p>" +
        esc(
          familyLabel(g.family) +
            " · " +
            g.count.toLocaleString() +
            " records · " +
            g.withdrawn.toLocaleString() +
            " withdrawn",
        ) +
        "</p>"
      : coverage(d);
    if (g?.readings?.length) {
      const readings = [...g.readings].sort(
        (a, b) =>
          Number(b.key === "REPORT.md") - Number(a.key === "REPORT.md") ||
          a.key.localeCompare(b.key),
      );
      body +=
        "<h2>Research reports and reviews</h2><ul>" +
        readings
          .map(
            (r) =>
              "<li>" +
              link(
                "/collections/" +
                  url(g.slug) +
                  "?record=" +
                  url(r.key) +
                  "&snapshot=" +
                  d.snapshot,
                r.title,
              ) +
              "</li>",
          )
          .join("") +
        "</ul>";
    }
    if (g?.family === "Papers")
      body +=
        "<p>" +
        link(
          "https://arxiv.org/abs/" +
            (g.paper_version || g.slug.replace("_", "/")),
          "Source paper",
        ) +
        " · " +
        link("/proof-returns?paper=" + url(g.slug), "Historical proof returns") +
        "</p>";
    body +=
      "<form><label>Search " +
      (g ? "this collection" : "all research collections") +
      '<input name=q value="' +
      esc(q) +
      '"></label>';
    if (g)
      body +=
        '<label>Record type<select name=kind><option value="">All types</option>' +
        Object.entries(g.counts)
          .sort()
          .map(
            ([k, n]) =>
              '<option value="' +
              esc(k) +
              '" ' +
              (params.get("kind") === k ? "selected" : "") +
              ">" +
              esc(k + " (" + n + ")") +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        '<label>Source status<select name=state><option value="">All records</option>' +
        ["current", "withdrawn"]
          .map(
            (v) =>
              '<option value="' +
              v +
              '" ' +
              (params.get("state") === v ? "selected" : "") +
              ">" +
              v +
              "</option>",
          )
          .join("") +
        "</select></label>";
    if (params.get("snapshot"))
      body +=
        '<input type=hidden name=snapshot value="' + esc(d.snapshot) + '">';
    if (!g) {
      body +=
        '<label>Record type<select name=kind><option value="">All types</option>' +
        Object.keys(d.counts)
          .filter((k) => !k.endsWith("_files"))
          .sort()
          .map(
            (k) =>
              '<option value="' +
              esc(k) +
              '" ' +
              (params.get("kind") === k ? "selected" : "") +
              ">" +
              esc(k) +
              "</option>",
          )
          .join("") +
        "</select></label>";
    }
    if (params.get("family"))
      body +=
        '<input type=hidden name=family value="' +
        esc(params.get("family")) +
        '">';
    body +=
      "<button>Search</button></form>" +
      (g
        ? "<ul class=listing>" +
          d.results
            .map(
              (r) =>
                "<li>" +
                link(r.url, r.title) +
                "<div class=dim>" +
                esc(
                  r.key + " · " + r.kind + (r.withdrawal ? " · withdrawn" : ""),
                ) +
                "</div></li>",
            )
            .join("") +
          "</ul>"
        : collectionLinks(d, q, params.get("kind")));
    if (!d.results.length) body += "<p>No matches on this page.</p>";
    if (d.next !== null) body += link("?" + next, "Next page");
    body += "<p>Source revision " + esc(d.commit) + ".</p>";
  }
  return page(title, body);
}
