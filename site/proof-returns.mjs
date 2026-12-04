import { requireGoogleJob } from "./google-job.mjs";
import { insist, sha } from "./record.mjs";
import { esc, heading, link, page, url } from "./views.mjs";
const cache = new WeakMap();
const key = "feeds/aether-proofs.json";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const commit = /^[a-f0-9]{40}$/;
const date = (s) => typeof s === "string" && Number.isFinite(Date.parse(s));
const statuses = ["Proved", "Disproved", "Open"];
const only = (v, fields) =>
  v && typeof v === "object" && Object.keys(v).every((k) => fields.includes(k));
export function validateFeed(feed) {
  insist(
    only(feed, ["checked_at", "aether_commit", "rows"]) &&
      commit.test(feed.aether_commit) &&
      date(feed.checked_at) &&
      Date.parse(feed.checked_at) < Date.now() + 60000 &&
      Array.isArray(feed.rows) &&
      feed.rows.length > 0,
    "Invalid observation batch",
  );
  const ids = new Set();
  for (const r of feed.rows) {
    insist(
      only(r, [
        "id",
        "environment",
        "theorem",
        "title",
        "papers",
        "sources",
        "missions",
        "status",
        "submissions",
        "submissions_checked_at",
        "changed_at",
        "first_seen_at",
        "previous_status",
        "status_changed_at",
      ]) &&
        uuid.test(r.id) &&
        !ids.has(r.id) &&
        commit.test(r.environment) &&
        typeof r.title === "string" &&
        typeof r.theorem === "string" &&
        statuses.includes(r.status) &&
        (date(r.submissions_checked_at) ||
          (r.submissions_checked_at === null && r.submissions.length === 0)) &&
        date(r.changed_at) &&
        date(r.first_seen_at) &&
        (r.previous_status === undefined
          ? r.status_changed_at === undefined
          : statuses.includes(r.previous_status) && date(r.status_changed_at)),
      "Invalid public theorem",
    );
    ids.add(r.id);
    insist(
      Array.isArray(r.papers) &&
        (r.papers.length || r.sources?.length || r.missions?.length) &&
        (!r.missions ||
          (Array.isArray(r.missions) &&
            r.missions.every((m) => uuid.test(m)))) &&
        (!r.sources ||
          (Array.isArray(r.sources) &&
            r.sources.every(
              (s) =>
                only(s, ["group", "record"]) &&
                /^[a-zA-Z0-9_.-]+$/.test(s.group) &&
                /^(?!\/)[\p{L}\p{N}_.+ /-]{1,700}$/u.test(s.record) &&
                !s.record.split("/").includes(".."),
            ))) &&
        r.papers.every(
          (p) =>
            only(p, ["paper", "result", "claims"]) &&
            /^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})v\d+$/.test(p.paper) &&
            /^p\d+$/.test(p.result) &&
            Array.isArray(p.claims) &&
            p.claims.every((c) => /^c\d+$/.test(c)),
        ),
      "Invalid source paper mapping",
    );
    insist(
      Array.isArray(r.submissions) &&
        r.submissions.every(
          (s) =>
            only(s, ["id", "author", "accepted_at", "status"]) &&
            uuid.test(s.id) &&
            (s.author === null || typeof s.author === "string") &&
            date(s.accepted_at) &&
            ["ACCEPTED", "SKETCH_ACCEPTED"].includes(s.status),
        ),
      "Invalid public submission",
    );
  }
}
export function compareReturns(prior, feed) {
  const old = new Map(prior.rows.map((r) => [r.id, r])),
    entries = [];
  for (const row of feed.rows) {
    const before = old.get(row.id);
    old.delete(row.id);
    if (!before) {
      entries.push({
        id: row.id,
        kind: "tracking_started",
        status: row.status,
      });
      continue;
    }
    const current = new Set(row.submissions.map((s) => s.id)),
      earlier = new Set(before.submissions.map((s) => s.id));
    const added = [...current].filter((id) => !earlier.has(id)),
      removed = [...earlier].filter((id) => !current.has(id));
    if (before.status !== row.status || added.length || removed.length)
      entries.push({
        id: row.id,
        kind: "theorem_updated",
        previous_status: before.status,
        status: row.status,
        added_submissions: added,
        removed_submissions: removed,
      });
  }
  for (const id of old.keys()) entries.push({ id, kind: "tracking_ended" });
  return { from: prior.checked_at, to: feed.checked_at, entries };
}
export async function syncReturns(req, env, keys) {
  await requireGoogleJob(req, env.RETURNS_GOOGLE_SUB, "https://atlas.xeroth.ai/internal/proof-returns", keys);
  if (req.method === "GET") {
    const prior = await env.ARCHIVE.get(key);
    return prior
      ? new Response(prior.body, {
          headers: {
            "content-type": "application/json",
            "cache-control": "no-store",
          },
        })
      : Response.json({}, { status: 404 });
  }
  insist(req.method === "PUT", "Use PUT", 405);
  const prior = await env.ARCHIVE.get(key);
  const expected = prior?.customMetadata?.checked_at || "";
  insist(
    (req.headers.get("x-atlas-previous-check") || "") === expected,
    "Feed changed during refresh",
    409,
  );
  const bytes = await req.arrayBuffer();
  insist(bytes.byteLength <= 12 * 1024 * 1024, "Feed too large", 413);
  const feed = JSON.parse(new TextDecoder().decode(bytes));
  validateFeed(feed);
  insist(
    !expected || Date.parse(feed.checked_at) > Date.parse(expected),
    "Older feed",
    409,
  );
  if (prior) {
    const before = await prior.json();
    let event = before.event || null;
    async function retain(changes) {
      if (!changes?.entries.length) return;
      const body = JSON.stringify({ ...changes, previous: event });
      event = await sha(body);
      await env.ARCHIVE.put("feeds/proof-events/" + event + ".json", body, {
        httpMetadata: {
          contentType: "application/json",
          cacheControl: "public,max-age=31536000,immutable",
        },
      });
    }
    if (!event) await retain(before.changes);
    feed.changes = compareReturns(before, feed);
    await retain(feed.changes);
    if (event) feed.event = event;
  }
  const stored = await env.ARCHIVE.put(key, JSON.stringify(feed), {
    customMetadata: { checked_at: feed.checked_at },
    onlyIf: prior ? { etagMatches: prior.etag } : { etagDoesNotMatch: "*" },
  });
  insist(stored, "Feed changed during publication", 409);
  cache.delete(env.ARCHIVE);
  return Response.json({
    checked_at: feed.checked_at,
    targets: feed.rows.length,
  });
}
async function readFeed(env) {
  const cached = cache.get(env.PUBLISHED_ARCHIVE || env.ARCHIVE);
  if (cached && Date.now() - cached.at < 30000) return cached.feed;
  const object = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(key);
  const feed = object
    ? await object.json()
    : { checked_at: null, aether_commit: null, rows: [] };
  cache.set(env.PUBLISHED_ARCHIVE || env.ARCHIVE, { feed, at: Date.now() });
  return feed;
}
export async function proofsForSource(env, group, key, version) {
  const feed = await readFeed(env);
  const [register, id] = key.split("/");
  const rows = feed.rows.filter(
    (r) =>
      r.sources?.some((s) => s.group === group && s.record === key) ||
      r.papers.some(
        (p) =>
          p.paper === version &&
          (register === "claims"
            ? p.claims.includes(id)
            : register === "results" && p.result === id),
      ),
  );
  return {
    checked_at: feed.checked_at,
    results: rows.map(({ id, title, status, environment }) => ({
      id,
      title,
      status,
      environment,
    })),
  };
}
export async function linkedReturn(env, formal) {
  if (!formal?.theorem_id) return null;
  const feed = await readFeed(env);
  const row = feed.rows.find(
    (r) =>
      r.id === formal.theorem_id &&
      r.environment === formal.environment?.mathlib,
  );
  return row
    ? {
        id: row.id,
        theorem: row.theorem,
        status: row.status,
        checked_at: feed.checked_at,
        papers: row.papers,
        submissions: row.submissions,
      }
    : null;
}
export async function proofReturns(env, params, id) {
  const feed = await readFeed(env);
  const meta = {
    checked_at: feed.checked_at,
    aether_commit: feed.aether_commit,
    historical: true,
    overdue: false,
  };
  if (!id && params.get("view") === "changes") {
    let changes = feed.changes;
    const event = params.get("event");
    if (event) {
      insist(
        /^[a-f0-9]{64}$/.test(event),
        "Invalid proof change revision",
        400,
      );
      const o = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(
        "feeds/proof-events/" + event + ".json",
      );
      insist(o, "Unknown proof change revision", 404);
      changes = await o.json();
    }
    if (!changes) return { ...meta, changes: null };
    const titles = new Map(feed.rows.map((r) => [r.id, r.title]));
    return {
      ...meta,
      changes: {
        ...changes,
        history: event ? changes.previous : feed.event || null,
        entries: changes.entries.map((e) => ({
          ...e,
          title: titles.get(e.id) || null,
        })),
      },
    };
  }
  if (id) {
    const record = feed.rows.find((r) => r.id === id);
    insist(record, "Unknown public target", 404);
    return { ...meta, record };
  }
  const q = (params.get("q") || "").toLowerCase().trim(),
    status = params.get("status"),
    paper = params.get("paper"), mission = params.get("mission");
  const offset = Number(params.get("after") || 0),
    limit = Number(params.get("limit") || 25);
  insist(
    q.length <= 160 &&
      (!status || statuses.includes(status)) && (!mission || uuid.test(mission)) &&
      Number.isSafeInteger(offset) &&
      offset >= 0 &&
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= 100,
    "Invalid proof filters",
    400,
  );
  const checkpoint = params.get("snapshot");
  insist(
    !checkpoint || checkpoint === feed.checked_at,
    "Proof list has refreshed. Start again at the first page.",
    409,
  );
  const rows = feed.rows.filter(
    (r) =>
      (!status || r.status === status) && (!mission || r.missions?.includes(mission)) &&
      (!paper ||
        r.sources?.some((s) => s.group === paper) ||
        r.papers.some(
          (p) => p.paper === paper || p.paper.replace(/v[0-9]+$/, "") === paper,
        )) &&
      (!q ||
        [
          r.title,
          r.theorem,
          ...r.papers.map((p) => p.paper),
          ...(r.sources || []).map((s) => s.group + " " + s.record),
          ...r.submissions.map((s) => s.author || ""),
        ].some((v) => v.toLowerCase().includes(q))),
  );
  const activity = (r) =>
    r.first_seen_at !== r.changed_at
      ? r.changed_at
      : r.submissions[0]?.accepted_at || "";
  rows.sort(
    (a, b) =>
      activity(b).localeCompare(activity(a)) || a.id.localeCompare(b.id),
  );
  return {
    ...meta,
    total: rows.length,
    counts: Object.fromEntries(
      statuses.map((s) => [s, rows.filter((r) => r.status === s).length]),
    ),
    results: rows.slice(offset, offset + limit),
    next: offset + limit < rows.length ? offset + limit : null,
  };
}
export function returnList(data) {
  return (
    "<ul>" +
    data.results
      .map(
        (r) =>
          "<li>" +
          link("/proof-returns/" + r.id, r.title) +
          " · " +
          esc(r.status) +
          " · " +
          esc(
            [
              ...new Set([
                ...r.papers.map((p) => p.paper),
                ...(r.sources || []).map((s) => s.group),
              ]),
            ].join(", "),
          ) +
          "</li>",
      )
      .join("") +
    "</ul>"
  );
}
export function returnPage(data, params) {
  if ("changes" in data) {
    const delta = data.changes;
    return page(
      "Proof changes",
      heading("Proof changes") +
        (delta?.history
          ? "<p>" +
            link(
              "/proof-returns?view=changes&event=" + delta.history,
              "Browse retained status changes",
            ) +
            "</p>"
          : "") +
        (delta
          ? "<p>From " +
            esc(delta.from) +
            " to " +
            esc(delta.to) +
            "</p>" +
            (delta.entries.length
              ? "<ul>" +
                delta.entries
                  .map(
                    (e) =>
                      "<li>" +
                      (e.kind === "tracking_ended"
                        ? esc(e.id) + " · tracking ended"
                        : link("/proof-returns/" + e.id, e.title || e.id) +
                          " · " +
                          (e.kind === "tracking_started"
                            ? "tracking started · " + esc(e.status)
                            : (e.previous_status === e.status
                                ? esc(e.status)
                                : esc(e.previous_status) +
                                  " → " +
                                  esc(e.status)) +
                              (e.added_submissions.length
                                ? " · " +
                                  e.added_submissions
                                    .map((s) =>
                                      link(
                                        "https://prove2.me/submissions/" + s,
                                        "accepted submission",
                                      ),
                                    )
                                    .join(", ")
                                : "") +
                              (e.removed_submissions.length
                                ? " · " +
                                  e.removed_submissions.length +
                                  " submissions removed"
                                : ""))) +
                      "</li>",
                  )
                  .join("") +
                "</ul>"
              : "<p>No proof status or submission changes in this interval.</p>")
          : "<p>The first comparison is pending.</p>"),
    );
  }
  if (data.record) {
    const r = data.record;
    return page(
      r.title,
      heading(r.title) +
        "<p>" +
        esc(r.status) +
        (r.previous_status
          ? " (previously " +
            esc(r.previous_status) +
            " as recorded at " +
            esc(r.status_changed_at) +
            ")"
          : "") +
        " in the historical Prove2Me record · observed " +
        esc(data.checked_at) +
        "</p><p>" +
        link("https://prove2.me/theorems/" + r.id, r.theorem) +
        "</p><p>Mathlib <code>" +
        esc(r.environment) +
        "</code></p>" +
        (data.catalogue ? "<h2>Atlas catalogue</h2><p>" +
          (data.catalogue.matched ? esc(data.catalogue.status) + " · " + data.catalogue.submissions.length + " exported submissions" :
           data.catalogue.matched === false ? "Absent from this export" : "Index pending") +
          " · export <code>" + esc(data.catalogue.snapshot) + "</code></p>" : "") +
        (data.source_files ? "<p>" + link(data.source_files+"/statement.lean","Read the archived Lean statement") +
          " · " + link(data.source_files,"Original proof files and attribution") + "</p>" : "") +
        "<h2>Source papers</h2><ul>" +
        r.papers
          .map(
            (p) =>
              "<li>" +
              link("https://arxiv.org/abs/" + p.paper, p.paper) +
              " · " +
              link(
                "/collections/" +
                  url(p.paper.replace(/v[0-9]+$/, "").replace("/", "_")) +
                  "?record=" +
                  url("results/" + p.result),
                [p.result, ...p.claims].join(", "),
              ) +
              " · " +
              link("/proof-returns?paper=" + url(p.paper), "Related theorems") +
              "</li>",
          )
          .join("") +
        (r.sources || [])
          .map(
            (s) =>
              "<li>" +
              link(
                "/collections/" + url(s.group) + "?record=" + url(s.record),
                s.record,
              ) +
              "</li>",
          )
          .join("") +
        "</ul>" +
        (r.missions?.length
          ? "<h2>Public missions</h2><ul>" +
            r.missions
              .map(
                (id) =>
                  "<li>" +
                  link("/proof-returns?mission=" + id, "Atlas targets for mission " + id) +
                  "</li>",
              )
              .join("") +
            "</ul>"
          : "") +
        "<h2>Upstream submissions</h2><p>" +
        (r.submissions_checked_at
          ? "Checked " + esc(r.submissions_checked_at)
          : "Submission check pending") +
        "</p><ul>" +
        r.submissions
          .map(
            (s) =>
              "<li>" +
              link(
                "https://prove2.me/submissions/" + s.id,
                s.author || "Uncredited submission",
              ) +
              " · " +
              esc(s.status) +
              " · " +
              esc(s.accepted_at) +
              "</li>",
          )
          .join("") +
        "</ul>" +
        (data.related_questions?.length
          ? "<h2>Atlas questions using this theorem</h2><ul>" +
            data.related_questions
              .map(
                (q) =>
                  "<li>" +
                  link(
                    "/records/" + url(q.id) + "/revisions/" + q.revision,
                    q.title,
                  ) +
                  "</li>",
              )
              .join("") +
            "</ul>"
          : "") +
        (data.atlas_record
          ? link(
              "/records/" + url(data.atlas_record),
              "Read the Atlas theorem record",
            )
          : ""),
    );
  }
  const next = new URLSearchParams(params);
  next.set("after", data.next);
  next.set("snapshot", data.checked_at);
  return page(
    "Historical proof returns",
    heading(data.mission?.title || (params.get("mission") ? "Historical mission targets" : "Historical proof returns")) +
      "<p>Historical theorem outcomes linked to papers, missions and proof records. Submit new work through the " + link("/missions","Atlas mission desk") + ". " +
      (data.checked_at
        ? "Last upstream observation " +
          esc(data.checked_at) +
          (data.overdue ? " · update overdue" : "")
        : "First update pending") +
      ".</p>" +
      link("/proof-returns?view=changes", "Changes since the previous check") +
      "<form>" + (params.get("mission") ? '<input type="hidden" name="mission" value="' + esc(params.get("mission")) + '">' : "") + "<label>Search by theorem, paper or contributor<input name=q value='" +
      esc(params.get("q") || "") +
      "'></label><label>Status<select name=status><option value=''>All statuses</option>" +
      statuses
        .map(
          (s) =>
            "<option" +
            (params.get("status") === s ? " selected" : "") +
            ">" +
            s +
            "</option>",
        )
        .join("") +
      "</select></label><button>Search</button></form><p>" +
      esc(data.total) +
      " targets · " +
      esc(data.counts.Proved) +
      " proved · " +
      esc(data.counts.Disproved) +
      " disproved · " +
      esc(data.counts.Open) +
      " open</p>" +
      returnList(data) +
      (data.next ? link("?" + next, "Next theorems") : ""),
  );
}
