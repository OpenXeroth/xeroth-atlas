import { insist } from "./record.mjs";
import { esc, link, page, url } from "./views.mjs";
const cache = new WeakMap();
const key = "feeds/aether-proofs.json";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const commit = /^[a-f0-9]{40}$/;
const date = (s) => typeof s === "string" && Number.isFinite(Date.parse(s));
const statuses = ["Proved", "Disproved", "Open"];
const only = (v, fields) =>
  v && typeof v === "object" && Object.keys(v).every((k) => fields.includes(k));
export async function proofFeed(env) {
  return readFeed(env);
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
          r.id,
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

// HTML permalinks and the API share the same historical register and filters.
export function proofPage(data, params) {
  const r = data.record;
  const stamp = data.checked_at ? "<p class=dim>Register checked " + esc(data.checked_at) + "</p>" :
    "<p>Register unavailable. Please try again later.</p>";
  const api = "/api/v1/proof-returns" + (r ? "/" + url(r.id) : params.size ? "?" + params : "");
  const scope = "<p>The register preserves historical decisions. A “Proved” entry alone does not show a fresh Lean replay. Compare the formal statement and assumptions with the paper before citing it.</p>";
  if (!r) {
    const next = new URLSearchParams(params);
    next.set("after", String(data.next));
    next.set("snapshot", data.checked_at);
    return page("Historical proofs", "<h1>Historical proof register</h1>" + scope + stamp +
      (data.results ? '<form action="/proof-returns" class=filter><label>Paper, theorem or contributor<input type=search name=q maxlength=160 value="' +
        esc(params.get("q")) + '"></label><button>Search</button></form>' +
        (data.checked_at ? "<p>" + data.total + " targets · " + data.counts.Proved + " proved · " + data.counts.Disproved +
          " disproved · " + data.counts.Open + " open</p>" : "") +
        "<ol>" + data.results.map(t=>"<li>" + link("/proof-returns/"+url(t.id), t.title || t.theorem) +
          " · " + esc(t.status) + "</li>").join("") + "</ol>" +
        (data.next == null ? "" : link("/proof-returns?"+next,"Next page")) : "<p>View the change history in the register data.</p>") +
      "<p>" + link(api,"Register data (JSON)") + "</p>", data.checked_at ? 200 : 503);
  }
  return page(r.title || r.theorem,
    "<p>" + link("/proof-returns","Historical proof register") + "</p><h1>" + esc(r.title || r.theorem) +
    "</h1><p><strong>" + esc(r.status) + "</strong> · <code>" + esc(r.theorem) + "</code></p>" + scope +
    "<p>Lean environment <code>" + esc(r.environment) + "</code></p>" + stamp +
    (data.source_files ? "<p>" + link(data.source_files+"/statement.lean","Read the formal statement") + " · " +
      link(data.source_files,"Source files and hashes (JSON)") + "</p>" :
      data.source_files_status === "absent from licensed export"
        ? "<p>The licensed export omits this target. Atlas preserves the decision and attribution, but you cannot replay the original proof from this archive.</p>"
        : "<p>Source files unavailable for this target. Atlas could not check the archive.</p>") +
    (r.papers?.length ? "<h2>Compare with the paper</h2><ul>" + r.papers.map(p=>{
      const path="/papers/"+url(p.paper.replace(/v[0-9]+$/,""));
      return "<li>"+link(path,p.paper)+(p.claims || []).map(c=>" · "+link(path+"?record="+url("claims/"+c),c)).join("")+"</li>";
    }).join("")+"</ul>" : "") +
    "<h2>Submissions</h2>" + (r.submissions.length ? "<ul>" + r.submissions.map(s=>
      '<li id="submission-'+esc(s.id)+'">'+esc(s.author || "Uncredited")+" · "+esc(s.status)+
      (s.accepted_at?" · "+esc(s.accepted_at):"")+
      (data.source_files?" · "+link(data.source_files+"/submissions/"+url(s.id)+"/original.lean","Original proof"):"")+
      " · "+link("/api/v1/proof-submissions/"+url(s.id),"Submission record (JSON)")+"</li>").join("")+"</ul>" : "<p>No submissions recorded.</p>") +
    "<p>" + link(api,"Target record (JSON)") + "</p>");
}
