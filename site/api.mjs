import { all, first, insist, markdown, hex, pin } from "./record.mjs";
export async function checkpoint(env) {
  const row = await first(
    env,
    "SELECT max(seq) AS publication,max(CASE WHEN archived THEN seq END) AS archived FROM publications",
  );
  return { publication: row.publication ?? 0, archived: row.archived ?? 0 };
}
const exact = (name, ...values) => values.includes(name);
export async function query(env, path, params) {
  const cp = await checkpoint(env);
  const [group, id, sub, rev] = path
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  const n = Number(params.get("limit") || 24);
  insist(
    Number.isInteger(n) && n > 0 && n <= 100,
    "Page size must be 1 to 100",
    400,
  );
  const current = async (id, revision) => {
    const r = revision
      ? await first(
          env,
          "SELECT * FROM revisions WHERE id=? AND revision=?",
          id,
          revision,
        )
      : await first(
          env,
          "SELECT r.* FROM heads h JOIN revisions r USING(id,revision) WHERE h.id=?",
          id,
        );
    if (!r) return null;
    const outdated = await first(
      env,
      "SELECT 1 AS affected FROM qualified_heads WHERE id=? AND revision=?",
      r.id,
      r.revision,
    );
    const obs = await all(
      env,
      "SELECT body FROM observations WHERE target=? AND revision=? ORDER BY seq DESC,rowid DESC LIMIT 10",
      r.id,
      r.revision,
    );
    return {
      record: JSON.parse(r.body),
      status: JSON.parse(r.status),
      support: outdated
        ? "revalidation required"
        : "no superseded premise recorded",
      observations: obs.map((x) => JSON.parse(x.body)),
      freshness: obs.length
        ? {
            last_success_at: JSON.parse(obs[0].body).last_success_at,
            overdue:
              Date.now() - Date.parse(JSON.parse(obs[0].body).last_success_at) >
              7200000,
          }
        : null,
      recorded_publication: r.seq,
      checkpoint: cp,
    };
  };
  if (
    id &&
    exact(group, "records", "questions", "proofs", "investigations", "missions")
  ) {
    if (group === "missions") {
      const m = await first(
        env,
        "SELECT id,record,revision,captain,state,target,environment,observed_at FROM mission_requests WHERE id=? AND state='public target linked'",
        id,
      );
      insist(m, "Unknown public mission link", 404);
      return { ...m, checkpoint: cp };
    }
    const r = await current(id, sub === "revisions" ? rev : null);
    if (!r) {
      if (group === "records" && !sub) {
        const lib = await libraryRecord(env, id);
        if (lib) return { ...lib, checkpoint: cp };
      }
      throw Object.assign(new Error("Unknown public record or revision"), {
        status: 404,
      });
    }
    if (group === "questions")
      insist(r.record.kind === "question", "Unknown question", 404);
    if (group === "proofs")
      insist(r.record.kind === "evidence", "Unknown proof", 404);
    if (group === "investigations")
      insist(r.record.kind === "investigation", "Unknown investigation", 404);
    if (sub === "relations") {
      const inbound = params.get("direction") === "in";
      const after = Number(params.get("after") || 0);
      insist(Number.isSafeInteger(after) && after >= 0, "Invalid cursor", 400);
      const result = await all(
        env,
        "SELECT rowid AS cursor,* FROM relations WHERE " +
          (inbound ? "target=? AND consumed=?" : "id=? AND revision=?") +
          " AND rowid>? ORDER BY rowid LIMIT ?",
        id,
        r.record.revision,
        after,
        n + 1,
      );
      return {
        depth: 1,
        consistency: "live",
        results: result.slice(0, n),
        next: result.length > n ? result[n - 1].cursor : null,
        checkpoint: cp,
      };
    }
    if (sub === "brief") return { ...r, markdown: markdown(r.record) };
    if (sub === "package") {
      const captain = params.get("captain") || "contributor";
      insist(
        ["contributor", "existing", "steward"].includes(captain),
        "Invalid captain",
      );
      const context = [],
        queue = [r.record],
        seen = new Set();
      while (queue.length && context.length < 32) {
        const v = queue.shift();
        if (seen.has(v.revision)) continue;
        seen.add(v.revision);
        context.push(v);
        for (const e of v.content.relations) {
          const dep = await current(e.id, e.revision);
          if (dep) queue.push(dep.record);
        }
      }
      return {
        question: pin(r.record),
        captain,
        state: captain === "steward" ? "steward requested" : "prepared",
        context,
        truncated: queue.length > 0,
        visibility: "private draft pending human review",
        milestones: [
          r.record.content.opportunity.first_action,
          r.record.content.opportunity.deliverable,
        ],
        read_backs: [],
        backlink: "https://atlas.xeroth.ai/questions/" + id,
        handoff:
          "Compare the exact goal with these public targets and search Prove2Me first. The captain prepares drafts in their own account. A human audits and submits upstream. Link the public theorem UUID and full environment on return.",
        checkpoint: cp,
      };
    }
    insist(!sub || sub === "revisions", "Unknown record action", 404);
    return r;
  }
  if (group === "imports" && id === "formalpedia") {
    const run = await first(env, "SELECT * FROM library_current");
    return {
      completed: run
        ? { snapshot: run.snapshot, manifest: JSON.parse(run.manifest) }
        : null,
      artifact_coverage:
        "Only individually retained and hash-checked files are archived.",
      checkpoint: cp,
    };
  }
  if (exact(group, "changes", "releases")) {
    const before = Number(params.get("before") || cp.publication + 1);
    const rows = await all(
      env,
      "SELECT seq,id,archived,payload FROM publications WHERE seq<? " +
        (group === "releases" ? "AND archived=1" : "") +
        " ORDER BY seq DESC LIMIT ?",
      before,
      n + 1,
    );
    return {
      results: rows.slice(0, n).map(({ id, seq, archived, payload }) => ({
        id,
        seq,
        archived: !!archived,
        changes: JSON.parse(payload).changes.map((c) => ({
          id: c.id,
          revision: c.record,
        })),
        manifest: archived
          ? "https://archive.atlas.xeroth.ai/releases/" + id + "/manifest.json"
          : null,
      })),
      next: rows.length > n ? rows[n - 1].seq : null,
      checkpoint: cp,
    };
  }
  insist(
    exact(group, "records", "questions", "proofs", "investigations"),
    "Unknown API route",
    404,
  );
  const snap = Number(params.get("snapshot") ?? cp.publication);
  insist(
    Number.isInteger(snap) && snap >= 0 && snap <= cp.publication,
    "Invalid snapshot",
    400,
  );
  const q = (params.get("q") || "").trim();
  insist(q.length <= 120, "Search too long", 400);
  const args = [snap, params.get("after") || ""],
    where = ["r.id>?"];
  if (q) {
    where.push(
      "(instr(lower(r.title),lower(?))>0 OR instr(lower(json_extract(r.body,'$.content.body')),lower(?))>0)",
    );
    args.push(q, q);
  }
  const filters = {
    kind: "r.kind",
    field: "json_extract(r.body,'$.content.field')",
    environment: "json_extract(r.body,'$.content.formal.environment.mathlib')",
    opportunity:
      "json_extract(r.body,'$.content.opportunity.opportunity_class')",
    review: "json_extract(r.status,'$.review')",
    evidence: "json_extract(r.status,'$.atlas_proof_check')",
    source: "json_extract(r.body,'$.content.sources[0].url')",
  };
  for (const [key, expr] of Object.entries(filters)) {
    const val =
      key === "kind" && group !== "records"
        ? {
            questions: "question",
            proofs: "evidence",
            investigations: "investigation",
          }[group]
        : params.get(key);
    if (val) {
      where.push(expr + "=?");
      args.push(val);
    }
  }
  const rows = await all(
    env,
    "WITH h AS (SELECT id,max(seq) AS seq FROM revisions WHERE seq<=? GROUP BY id) SELECT r.id,r.revision,r.kind,r.title,r.status FROM revisions r JOIN h USING(id,seq) WHERE " +
      where.join(" AND ") +
      " ORDER BY r.id LIMIT ?",
    ...args,
    n + 1,
  );
  return {
    results: rows.slice(0, n).map((r) => ({
      ...r,
      status: JSON.parse(r.status),
      matched: q ? "title or text" : "selected record filters",
    })),
    next: rows.length > n ? rows[n - 1].id : null,
    snapshot: snap,
    checkpoint: cp,
  };
}
export async function libraryRecord(env, id) {
  let row = await first(
    env,
    "SELECT i.*,r.manifest,r.generated FROM library_items i JOIN library_current r USING(snapshot) WHERE atlas_id=?",
    id,
  );
  let solution = null;
  if (!row) {
    row = await first(
      env,
      "SELECT i.*,s.sid,r.manifest,r.generated FROM library_solutions s JOIN library_items i ON i.snapshot=s.snapshot AND i.n=s.item JOIN library_current r ON r.snapshot=s.snapshot WHERE s.atlas_id=?",
      id,
    );
    if (!row) return null;
    solution = row.sid;
  }
  const decoded = await new Response(
    new Blob([new Uint8Array(row.body)])
      .stream()
      .pipeThrough(new DecompressionStream("deflate")),
  ).json();
  return {
    id,
    kind: solution ? "evidence" : row.kind,
    origin: "imported_formalpedia",
    snapshot: row.snapshot,
    environment: row.environment,
    target: decoded,
    submission: solution
      ? decoded.solutions.find((s) => s.id === solution)
      : null,
    observation: { status: decoded.status, source_generated_at: row.generated },
    atlas_proof_check: "not_requested",
    source_correspondence: "not_reviewed",
    review: "unreviewed",
  };
}
export async function librarySearch(env, params) {
  const q = params.get("q") || "",
    after = Number(params.get("after") || 0);
  insist(
    q.length <= 100 && Number.isSafeInteger(after) && after >= 0,
    "Invalid library search",
    400,
  );
  const run = await first(env, "SELECT snapshot FROM library_current");
  if (!run) return { results: [], snapshot: null, next: null };
  const snapshot = params.get("snapshot") || run.snapshot;
  const rows = await all(
    env,
    "SELECT n,atlas_id AS id,kind,name,title,environment FROM library_items WHERE snapshot=? AND n>? AND (name LIKE ? OR title LIKE ?) ORDER BY n LIMIT 25",
    snapshot,
    after,
    q + "%",
    q + "%",
  );
  return {
    results: rows.slice(0, 24),
    next: rows.length > 24 ? rows[23].n : null,
    snapshot,
  };
}
