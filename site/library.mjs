import { currentLibrary, hostedReference } from "./reference.mjs";
import { sourceRow } from "./portable.mjs";
import { catalogueControl } from "./record.mjs";
import {
  portable,
  byId,
  byTarget,
  evidenceIds,
  neighbours,
} from "./portable.mjs";
import { all, first, insist, make, edge, pin } from "./record.mjs";

export async function catalogue(env, snapshot) {
  env = catalogueControl(env);
  if (!env.CATALOGUE_A) return env;
  const route = snapshot
    ? await first(
        catalogueControl(env),
        "SELECT slot FROM library_locations WHERE snapshot=?",
        snapshot,
      )
    : await first(
        catalogueControl(env),
        "SELECT slot FROM library_locations ORDER BY generated DESC LIMIT 1",
      );
  return route ? { ...env, DB: env[route.slot] } : env;
}
const status = {
  origin: "imported_formalpedia",
  publication: "imported_public_record",
  atlas_proof_check: "not_requested",
  source_correspondence: "not_reviewed",
  review: "unreviewed",
  novelty: "not_assessed",
};
const citation = (url, version, locator) => ({
  url,
  version,
  locator,
  correspondence: "not_reviewed",
});
export async function project(item, d, env, solutionId, requested) {
  const snap = item.snapshot,
    kind = item.kind,
    formal = {
      theorem_id: d.id,
      theorem_name: d.theorem_name,
      environment: { mathlib: env.mathlib_rev, toolchain: env.toolchain },
      statement_url:
        "https://raw.githubusercontent.com/prove2me/formalpedia/" +
        snap +
        "/" +
        d.statement_path,
    };
  const common = {
    created_at: d.created_at,
    title: d.title || d.theorem_name,
    body: d.source || d.theorem_name,
    field: "Formalpedia",
    licensing: "Apache-2.0",
    supersedes: [],
    authors: [{ name: d.author || "Unknown", role: "formal statement" }],
    contributors: [],
    sources: [citation(d.url, env.mathlib_rev, d.theorem_name)],
    relations: [],
    artifacts: [],
    formal,
    provenance: {
      origin: "imported_formalpedia",
      snapshot: snap,
      locator: d.statement_path,
      tool_version: "xeroth-atlas/0.1",
      assistance:
        "Codex prepared the Atlas conversion. Upstream assistance is unrecorded.",
    },
  };
  const statement = await make(kind, item.atlas_id, {
    ...common,
    ...(kind === "definition"
      ? {
          notation: d.theorem_name,
          conventions:
            "See the exact exported Lean declaration and its imports.",
        }
      : {
          assumptions: ["The hypotheses in the linked Lean declaration."],
          conclusion: d.theorem_name,
          regime: env.mathlib_rev,
        }),
  });
  if (!solutionId) return statement;
  const sol = d.solutions.find((s) => s.id === solutionId);
  insist(sol, "Unresolved solution identity", 503);
  const rel = sol.status.includes("SKETCH")
    ? "reduces_to"
    : sol.proof_type === "disprove"
      ? "disproves"
      : "proves";
  return make("evidence", requested, {
    ...common,
    created_at: sol.created_at,
    title: "Formal submission for " + common.title,
    body: sol.proof_type + " · " + sol.status,
    authors: [{ role: "proof", name: sol.author || "Unknown" }],
    sources: [citation(sol.url, snap, sol.path)],
    provenance: { ...common.provenance, locator: sol.path },
    submission: {
      id: sol.id,
      author: sol.author || "Unknown",
      url: sol.url,
      solution_sha256: sol.sha256,
      ...(sol.exported_sha256 ? { exported_sha256: sol.exported_sha256 } : {}),
    },
    target: pin(statement),
    method: "Prove2Me " + sol.proof_type,
    outcome: sol.status,
    limits:
      "Upstream acceptance applies to the selected submission in its recorded environment. Atlas replay and source correspondence are separate.",
    relations: [edge(statement, rel, "exact formal target")],
  });
}
export async function formalTarget(env, snapshot, mathlib, theorem) {
  if (!snapshot) return null;
  const m = await portable(env, snapshot);
  if (m) {
    const tag = Object.keys(m.environments).find(
      (k) => m.environments[k] === mathlib,
    );
    return tag ? byTarget(env, m, tag, theorem) : null;
  }
  return first(
    await catalogue(env, snapshot),
    "SELECT * FROM library_items WHERE snapshot=? AND environment=? AND uid=?",
    snapshot,
    mathlib,
    theorem,
  );
}
export async function solutions(env, snapshot, item, after, limit) {
  const m = await portable(env, snapshot);
  if (m) return evidenceIds(env, m, item, after, limit);
  return all(
    await catalogue(env, snapshot),
    "SELECT atlas_id AS id,sid FROM library_solutions WHERE snapshot=? AND item=? AND sid>? ORDER BY sid LIMIT ?",
    snapshot,
    item,
    after,
    limit,
  );
}
export async function libraryRecord(env, id, revision, snapshot) {
  const core = env;
  const ref = hostedReference(env);
  const runs = ref
    ? !snapshot || snapshot === ref.snapshot
      ? [await currentLibrary(env)]
      : []
    : snapshot
      ? await all(
          catalogueControl(env),
          "SELECT * FROM library_runs LEFT JOIN library_completed USING(snapshot) WHERE snapshot=?",
          snapshot,
        )
      : await all(
          catalogueControl(env),
          "SELECT * FROM library_runs LEFT JOIN library_completed USING(snapshot) WHERE coverage='complete metadata' ORDER BY generated DESC LIMIT ?",
          revision ? 16 : 1,
        );
  for (const run of runs) {
    const m = await portable(core, run.snapshot);
    let item = null,
      sid = null;
    if (m) {
      const result = await byId(core, m, id);
      if (!result) continue;
      ({ item, sid } = result);
    } else {
      env = await catalogue(core, run.snapshot);
      item = await first(
        env,
        "SELECT * FROM library_items WHERE snapshot=? AND atlas_id=?",
        run.snapshot,
        id,
      );
      if (!item) {
        item = await first(
          env,
          "SELECT i.*,s.sid FROM library_solutions s JOIN library_items i ON i.snapshot=s.snapshot AND i.n=s.item WHERE s.snapshot=? AND s.atlas_id=?",
          run.snapshot,
          id,
        );
        if (!item) continue;
        sid = item.sid;
      }
    }
    const d = await sourceRow(item);
    const environment = JSON.parse(run.manifest).environments.find(
      (e) => e.mathlib_rev === item.environment,
    );
    const record = await project(item, d, environment, sid, id);
    if (revision && record.revision !== revision) continue;
    return {
      record,
      status,
      observations: [
        {
          target: pin(record),
          source_generated_at: run.generated,
          observed_at: run.observed_at ?? null,
          raw_status: sid
            ? d.solutions.find((s) => s.id === sid).status
            : d.status,
          availability: "observed",
          source:
            "https://github.com/prove2me/formalpedia/tree/" + run.snapshot,
          snapshot: run.snapshot,
        },
      ],
      support: "Imported public export",
      snapshot: run.snapshot,
      number: item.n,
      solutions: await solutions(core, run.snapshot, item.n, "", 100),
    };
  }
  return null;
}
export async function graph(env, r, params, n) {
  const m = await portable(env, r.snapshot),
    core = env;
  env = m ? env : await catalogue(env, r.snapshot);
  const inbound = params.get("direction") === "in",
    key = inbound ? "child" : "parent",
    other = inbound ? "parent" : "child";
  const after = Number(params.get("after") || 0);
  insist(Number.isSafeInteger(after) && after >= 0, "Invalid cursor", 400);
  const rows = m
    ? await neighbours(core, m, r.number, inbound, after, n + 1)
    : await all(
        env,
        `SELECT i.n AS cursor,i.atlas_id AS id,i.name,e.via FROM library_edges e JOIN library_items i ON i.snapshot=e.snapshot AND i.n=e.${other} WHERE e.snapshot=? AND e.${key}=? AND e.${other}>? ORDER BY e.${other} LIMIT ?`,
        r.snapshot,
        r.number,
        after,
        n + 1,
      );
  return {
    depth: 1,
    snapshot: r.snapshot,
    results: rows.slice(0, n).map((x) => ({ ...x, type: "upstream_import" })),
    next: rows.length > n ? rows[n - 1].cursor : null,
  };
}
