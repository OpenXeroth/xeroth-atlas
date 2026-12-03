import { requireGoogleJob } from "./google-job.mjs";
import registry from "./research-briefs.json" with { type: "json" };
import schema from "../schemas/work-return.json" with { type: "json" };
import { esc, heading, link, page, field, form, hidden } from "./views.mjs";
import { all, insist, sha } from "./record.mjs";

const kinds = ["reading", "proof", "dataset", "experiment"];
const tasks = registry.tasks;
const response = (data) =>
  Response.json(data, {
    headers: {
      "access-control-allow-origin": "*",
      "cache-control": "no-cache",
    },
  });
const local = (href) =>
  href
    .replace("https://aether.xeroth.ai/", "/history/")
    .replace(/^https:\/\/atlas\.xeroth\.ai(?=\/)/, "");
export const findTasks = (sp) => {
  const words = (sp.get("q") || "").trim().toLowerCase().split(/\s+/);
  return tasks.filter(
    (t) =>
      (!sp.get("kind") || sp.get("kind") === t.kind) &&
      words.every((w) =>
        [
          t.id,
          t.kind,
          t.title,
          t.summary,
          t.question,
          t.status,
          ...t.sources.map((s) => s.title),
        ]
          .join(" ")
          .toLowerCase()
          .includes(w),
      ),
  );
};
export const taskList = (sp) =>
  "<ul>" +
  findTasks(sp)
    .map(
      (t) =>
        "<li>" + link(local(t.url), t.title) + " · " + esc(t.kind) + "</li>",
    )
    .join("") +
  "</ul>";
function brief(t) {
  return [
    "# " + t.title,
    t.summary,
    ...(t.source_only_url
      ? ["Read the source-only brief first: " + t.source_only_url]
      : []),
    "## Question",
    t.question,
    "## Sources",
    ...t.sources.map(
      (s) =>
        "- [" +
        s.title +
        "](" +
        s.url +
        ")" +
        (s.sha256 ? " SHA-256 " + s.sha256 : ""),
    ),
    "## Work to do",
    ...t.steps.map((s, i) => i + 1 + ". " + s),
    "## Deliverable",
    t.deliverable,
    t.scope,
    t.credit,
    "Submit your return: " + t.return_url,
  ].join("\n\n");
}

export async function workRoute(env, u) {
  const p = u.pathname,
    sp = u.searchParams;
  if (p === "/api/return-schema.json") return response(schema);
  const check = /^\/source-checks\/([a-z0-9-]+)$/.exec(p);
  if (check && tasks.some((t) => t.id === check[1] && t.kind === "reading")) {
    const topic = check[1],
      task = tasks.find((t) => t.id === topic);
    return page(
      task.title,
      heading("Check a passage") +
        link("/source-checks/" + topic + "/brief.md", "Read the instructions") +
        "<p>Extract the named TeX files from the versioned authors’ archive. Atlas checks the file hashes and runs the recipe in your browser.</p>" +
        link(task.sources[1].url, "Download the authors’ source archive") +
        '<form id="replay" data-topic="' +
        topic +
        '"><label>Source files<input type="file" name="files" multiple required></label><label>Check recipe<textarea name="recipe" required></textarea></label><button>Run check</button></form><pre id="result" aria-live="polite"></pre>' +
        link(local(task.return_url), "Return your finding") +
        '<script type="module" src="/source-checks/run.mjs"></script>',
      200,
      {
        "content-security-policy":
          "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      },
    );
  }
  if (p === "/work")
    return page("Research tasks", heading("Research tasks") + taskList(sp));
  if (p === "/api/work") {
    const pageNo = Number(sp.get("page") ?? 1),
      size = Number(sp.get("page_size") ?? 12);
    insist(
      !sp.get("kind") || kinds.includes(sp.get("kind")),
      "Unknown task kind",
      400,
    );
    insist(
      (sp.get("q") || "").length <= 160 &&
        Number.isSafeInteger(pageNo) &&
        pageNo > 0 &&
        Number.isSafeInteger(size) &&
        size > 0 &&
        size <= 50,
      "Invalid task query or page",
      400,
    );
    const found = findTasks(sp),
      start = (pageNo - 1) * size,
      next = new URL(u);
    next.searchParams.set("page", pageNo + 1);
    return response({
      items: found.slice(start, start + size),
      total: found.length,
      page: pageNo,
      page_size: size,
      next: start + size < found.length ? next.href : null,
      kinds,
      return_schema: schema.$id,
    });
  }
  const route =
    /^\/(api\/)?work\/([a-z0-9-]+)(?:\/(brief\.md|reviews|return))?$/.exec(p);
  if (!route) return null;
  const [, api, id, action] = route,
    t = tasks.find((t) => t.id === id);
  if (!t) return null;
  if (api && !action) return response(t);
  if (api && action === "reviews") {
    const number = Number(sp.get("page") || 1);
    insist(
      Number.isSafeInteger(number) && number > 0,
      "Invalid review page",
      400,
    );
    const records = await all(
      env,
      `SELECT r.id,r.revision,r.title FROM revisions r JOIN heads USING(id,revision)
      WHERE r.kind='review_decision' AND json_extract(r.body,'$.content.target.id')=? ORDER BY r.seq DESC LIMIT 13 OFFSET ?`,
      t.atlas_id,
      (number - 1) * 12,
    );
    const raw = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(historyKey);
    const historical = raw ? (await raw.json()).reviews[id] : null;
    return response({
      task_id: id,
      items: historical?.slice((number - 1) * 12, number * 12) || [],
      page: number,
      next:
        historical?.length > number * 12
          ? t.reviews_url + "?page=" + (number + 1)
          : null,
      historical_reviews_verified: !!historical,
      atlas_decisions: records.slice(0, 12),
    });
  }
  if (api) return null;
  if (action === "brief.md")
    return new Response(brief(t), {
      headers: { "content-type": "text/markdown; charset=utf-8" },
    });
  if (action === "return")
    return page(
      t.title,
      heading("Return a finding") +
        "<p>" +
        esc(t.title) +
        "</p><p>" +
        esc(t.deliverable) +
        "</p>" +
        link(
          local(t.submit_url),
          "Sign in or write a finding in the contribution desk",
        ) +
        '<form method="post"><label>Import a completed task return (JSON)<textarea name="draft" maxlength="20000" required></textarea></label><button>Review imported finding</button></form>' +
        "<p>" +
        link("/api/return-schema.json", "Machine-readable return format") +
        "</p>",
    );
  if (action) return null;
  const sourceList = t.source_only_url
    ? "<p>" +
      link(local(t.source_only_url), "Start with the source-only brief") +
      "</p><details><summary>Sources and comparison material</summary>"
    : "";
  return page(
    t.title,
    heading(t.title) +
      "<p>" +
      esc(t.summary) +
      "</p><h2>Question</h2><p>" +
      esc(t.question) +
      "</p>" +
      sourceList +
      "<ul>" +
      t.sources
        .map((s) => "<li>" + link(local(s.url), s.title) + "</li>")
        .join("") +
      "</ul>" +
      (sourceList ? "</details>" : "") +
      "<h2>Method</h2><ol>" +
      t.steps.map((s) => "<li>" + esc(s) + "</li>").join("") +
      "</ol><h2>What to return</h2><p>" +
      esc(t.deliverable) +
      "</p><p>" +
      esc(t.scope) +
      "</p><p>" +
      link(local(t.return_url), "Contribute to this task") +
      " · " +
      link(local(t.brief_url), "Markdown brief") +
      " · " +
      link(local(t.record_url), "Cite this record") +
      "</p>",
  );
}

export async function legacyCatalogue(env, u) {
  const object = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(historyKey);
  insist(object, "The historical catalogue is awaiting recovery", 503);
  const sp = u.searchParams,
    words = (sp.get("q") || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const records = (await object.json()).catalogue.filter(
    (r) =>
      [
        ["type", "kind"],
        ["field", "field"],
        ["state", "state"],
      ].every(([param, key]) => !sp.get(param) || sp.get(param) === r[key]) &&
      words.every((w) =>
        [r.title, r.field, r.description, r.state, r.kind]
          .join(" ")
          .toLowerCase()
          .includes(w),
      ),
  );
  const pages = Math.max(1, Math.ceil(records.length / 12)),
    number = Math.min(pages, Math.max(1, parseInt(sp.get("page")) || 1));
  const next = new URL(u);
  next.searchParams.set("page", number + 1);
  return response({
    total: records.length,
    page: number,
    pages,
    next: number < pages ? next.href : null,
    items: records.slice((number - 1) * 12, number * 12).map((r) => ({
      ...r,
      url: new URL(new URL(r.url).pathname, u.origin).href,
    })),
  });
}

const historyKey = "migration/work-history.json";
const fieldsMatch = (row, names) =>
  row &&
  Object.keys(row).length === names.length &&
  names.every(
    (key) =>
      Object.hasOwn(row, key) &&
      (typeof row[key] === "string" || row[key] === null),
  );
export async function saveWorkHistory(req, env) {
  insist(req.method === "POST", "Use POST", 405);
  await requireGoogleJob(req, env.CORPUS_GOOGLE_SUB, "https://atlas.xeroth.ai/internal/work-history");
  const value = await req.json();
  insist(
    Array.isArray(value.catalogue) &&
      value.catalogue.length &&
      value.catalogue.every(
        (r) =>
          fieldsMatch(r, [
            "title",
            "kind",
            "field",
            "state",
            "description",
            "url",
          ]) && r.url.startsWith("https://aether.xeroth.ai/"),
      ),
    "Invalid public catalogue",
  );
  insist(
    value.reviews &&
      Object.keys(value.reviews).length === tasks.length &&
      tasks.every(
        (t) =>
          Array.isArray(value.reviews[t.id]) &&
          value.reviews[t.id].every((r) =>
            fieldsMatch(r, [
              "credit",
              "summary",
              "evidence",
              "basis",
              "checker",
              "extraction_model",
              "compared_evidence",
              "reviewing_contributor",
            ]),
          ),
      ),
    "Invalid public reviews",
  );
  const body = JSON.stringify({
      catalogue: value.catalogue,
      reviews: value.reviews,
    }),
    digest = await sha(body);
  const previous = await env.ARCHIVE.head(historyKey);
  if (previous?.customMetadata?.sha256 !== digest)
    await env.ARCHIVE.put(historyKey, body, {
      customMetadata: { sha256: digest },
      httpMetadata: {
        contentType: "application/json",
        cacheControl: "no-cache",
      },
    });
  return response({
    catalogue: value.catalogue.length,
    reviews: Object.values(value.reviews).flat().length,
    sha256: digest,
  });
}

export async function catalogueEntry(env, u) {
  if (
    !/^\/(papers|datasets|proofs|investigations)\/[a-z0-9.-]+(?:\/p[0-9]+)?$/.test(
      u.pathname,
    )
  )
    return null;
  const obj = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get(historyKey);
  if (!obj) return null;
  const row = (await obj.json()).catalogue.find(
    (r) => new URL(r.url).pathname === u.pathname,
  );
  if (!row) return null;
  const t = tasks.find((t) => t.original_record_url === row.url);
  const paper = /^\/(?:papers|proofs)\/(\d{4}\.\d+)(?:v\d+)?(?:\/p\d+)?$/.exec(
    u.pathname,
  );
  return page(
    row.title,
    heading(row.title) +
      "<p>" +
      esc(row.field + " · " + row.kind + " · " + row.state) +
      "</p><p>" +
      esc(row.description) +
      "</p>" +
      (t ? "<p>" + link(local(t.url), "Open the research task") + "</p>" : "") +
      (paper
        ? "<p>" +
          link("/collections/" + paper[1], "Read the paper collection") +
          "</p>"
        : "") +
      link(
        "/history" + new URL(row.url).pathname,
        "Original source and supporting material",
      ),
  );
}

export async function importTaskReturn(req, env, id) {
  const task = tasks.find((t) => t.id === id);
  insist(task, "Unknown research task", 404);
  insist(
    Number(req.headers.get("content-length") || 0) <= 60000,
    "Draft is too large",
    413,
  );
  const raw = (await req.formData()).get("draft");
  let d;
  try {
    if (typeof raw === "string" && raw.length <= 20000) d = JSON.parse(raw);
  } catch {}
  insist(
    d &&
      typeof d === "object" &&
      Object.keys(d).length === 4 &&
      d.task_id === id &&
      ["finding", "evidence", "tools"].every(
        (key) =>
          typeof d[key] === "string" &&
          d[key].length <= schema.properties[key].maxLength,
      ) &&
      d.finding.length >= schema.properties.finding.minLength &&
      d.evidence.length >= schema.properties.evidence.minLength,
    "The task ID, finding, evidence or tools do not match the return format",
    422,
  );
  const rows = await all(
    env,
    "SELECT revision FROM heads WHERE id=?",
    task.atlas_id,
  );
  insist(rows.length, "The task record is awaiting publication", 503);
  const evidence = d.evidence.match(/https:\/\/[^\s<>"']+/)?.[0] || "";
  return page(
    task.title,
    heading("Review your imported finding") +
      "<p>" +
      esc(task.title) +
      "</p>" +
      '<p>If you need to sign in, <a target="_blank" rel="noopener" href="' +
      esc(local(task.submit_url)) +
      '">open the contribution desk in another tab</a>, then return here.</p>' +
      form(
        "preview",
        hidden("target", task.atlas_id) +
          hidden("revision", rows[0].revision) +
          hidden("mode", "investigation") +
          field("title", "Title", false, task.title) +
          field("finding", "Finding", true, d.finding) +
          field("method", "Method and assumptions", true) +
          field("evidence", "Public HTTPS evidence link", false, evidence) +
          field("locator", "Version and source locator", false, d.evidence) +
          field("limits", "Limits", true) +
          field("next", "Next inference", true) +
          field(
            "assistance",
            "Material assistance and prior exposure",
            true,
            d.tools,
          ),
        "Preview your contribution",
      ),
  );
}
