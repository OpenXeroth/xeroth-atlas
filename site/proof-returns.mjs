import { insist } from "./record.mjs";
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
        r.papers.length &&
        r.papers.every(
          (p) =>
            only(p, ["paper", "result", "claims"]) &&
            /^\d{4}\.\d{4,5}v\d+$/.test(p.paper) &&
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
export async function syncReturns(req, env) {
  insist(
    env.PROOF_FEED_KEY &&
      req.headers.get("authorization") === "Bearer " + env.PROOF_FEED_KEY,
    "Feed credential required",
    403,
  );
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
  const prior = await env.ARCHIVE.head(key);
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
  const stored = await env.ARCHIVE.put(key, bytes, {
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
  const cached = cache.get(env.ARCHIVE);
  if (cached && Date.now() - cached.at < 30000) return cached.feed;
  const object = await env.ARCHIVE.get(key);
  const feed = object
    ? await object.json()
    : { checked_at: null, aether_commit: null, rows: [] };
  cache.set(env.ARCHIVE, { feed, at: Date.now() });
  return feed;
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
    overdue:
      !feed.checked_at || Date.now() - Date.parse(feed.checked_at) > 7200000,
  };
  if (id) {
    const record = feed.rows.find((r) => r.id === id);
    insist(record, "Unknown public target", 404);
    return { ...meta, record };
  }
  const q = (params.get("q") || "").toLowerCase().trim(),
    status = params.get("status"),
    paper = params.get("paper");
  const offset = Number(params.get("after") || 0),
    limit = Number(params.get("limit") || 25);
  insist(
    q.length <= 160 &&
      (!status || statuses.includes(status)) &&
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
      (!status || r.status === status) &&
      (!paper || r.papers.some((p) => p.paper === paper)) &&
      (!q ||
        [
          r.title,
          r.theorem,
          ...r.papers.map((p) => p.paper),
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
          esc(r.papers.map((p) => p.paper).join(", ")) +
          "</li>",
      )
      .join("") +
    "</ul>"
  );
}
export function returnPage(data, params) {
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
        " on Prove2Me · checked " +
        esc(data.checked_at) +
        "</p><p>" +
        link("https://prove2.me/theorems/" + r.id, r.theorem) +
        "</p><p>Mathlib <code>" +
        esc(r.environment) +
        "</code></p><h2>Source papers</h2><ul>" +
        r.papers
          .map(
            (p) =>
              "<li>" +
              link("https://arxiv.org/abs/" + p.paper, p.paper) +
              " · " +
              esc([p.result, ...p.claims].join(", ")) +
              " · " +
              link("/proof-returns?paper=" + url(p.paper), "Related theorems") +
              "</li>",
          )
          .join("") +
        "</ul><h2>Upstream submissions</h2><p>" +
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
    "Live proof returns",
    heading("Live proof returns") +
      "<p>Public Prove2Me theorems linked to Aether papers. " +
      (data.checked_at
        ? "Last checked " +
          esc(data.checked_at) +
          (data.overdue ? " · update overdue" : "")
        : "First update pending") +
      ".</p><form><label>Search by theorem, paper or contributor<input name=q value='" +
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
