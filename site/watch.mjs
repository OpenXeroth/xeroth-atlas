import { formalNames, previousSearchableExport } from "./current-formal-index.mjs";
import { currentLibrary } from "./reference.mjs";
import { exportedSubmissions } from "./exported-submissions.mjs";
import { sourceRow } from "./portable.mjs";
import { formalTarget, solutions } from "./library.mjs";
import { all, canonical, first, insist, now, sha, sql } from "./record.mjs";
import { publish, flush } from "./publication.mjs";
const raw = "https://raw.githubusercontent.com/prove2me/formalpedia/";
async function get(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "Xeroth-Atlas-public-watcher/0.1" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Upstream HTTP " + response.status);
  return response;
}
export async function observe(env) {
  const result = await get(
    "https://github.com/prove2me/formalpedia.git/info/refs?service=git-upload-pack",
  );
  const reader = result.body.getReader();
  let advertised = "";
  try {
    while (advertised.length < 4096 && !advertised.includes(" HEAD\0")) {
      const part = await reader.read();
      if (part.done) break;
      advertised += new TextDecoder().decode(
        part.value.subarray(0, 4096 - advertised.length),
      );
    }
  } finally {
    await reader.cancel();
  }
  const snap = advertised.match(
    /(?:^|\n)(?:0000)?[0-9a-f]{4}([0-9a-f]{40}) HEAD\0/,
  )?.[1];
  insist(snap, "No pinned public HEAD in Git advertisement", 503);
  const manifest = await (await get(raw + snap + "/MANIFEST.json")).json();
  const exportView = {
    snapshot: snap,
    generated_at: manifest.generated_at,
    checked_at: now(),
    environments: manifest.environments.map(
      ({ dir, mathlib_rev, theorems, definitions, solutions }) => ({
        dir,
        mathlib_rev,
        theorems,
        definitions,
        solutions,
      }),
    ),
  };
  const existing = await env.ARCHIVE.get("feeds/formalpedia-export.json");
  if (existing) {
    const previous=await existing.json();
    const indexed=previous.snapshot===snap ? previous.previous_indexed : await previousSearchableExport(env.ARCHIVE,previous);
    if (indexed) exportView.previous_indexed=indexed;
  }
  await env.ARCHIVE.put(
    "feeds/formalpedia-export.json",
    JSON.stringify(exportView),
    {
      onlyIf: existing
        ? { etagMatches: existing.etag }
        : { etagDoesNotMatch: "*" },
    },
  );
  const targets = await all(
    env,
    "SELECT r.id,r.revision,r.body,w.attempted FROM heads JOIN revisions r USING(id,revision) LEFT JOIN watch_attempts w ON w.id=r.id WHERE r.kind IN ('statement','mission_link') AND json_extract(r.body,'$.content.formal.theorem_id') IS NOT NULL ORDER BY coalesce(w.attempted,'') LIMIT 12",
  );
  const completed = await currentLibrary(env);
  const indexed = completed?.snapshot === snap;
  const observations = [],
    when = now();
  for (const r of targets) {
    const c = JSON.parse(r.body).content,
      f = c.formal;
    try {
      const e = manifest.environments.find(
        (e) =>
          e.mathlib_rev === f.environment.mathlib &&
          e.toolchain === f.environment.toolchain,
      );
      insist(e, "Environment missing from export", 503);
      const current = manifest.path_layout ? (await formalNames(env,snap,f.theorem_name,true)).find(row=>row[1]===e.dir && row[2]===f.theorem_id) : null;
      insist(!manifest.path_layout || current, "Target missing from current export", 503);
      const path = current?.[4] || c.provenance.locator;
      insist(
        (path.startsWith("envs/" + e.dir + "/Theorems/") ||
          path.startsWith("envs/" + e.dir + "/Definitions/")) &&
          !path.includes("..") &&
          path.endsWith(".lean"),
        "Unverified formal path",
      );
      const response = await get(raw + snap + "/" + path);
      const header = (await response.text()).split("\n\n", 1)[0];
      const id = header.match(
        /^-- url\s*:\s*https:\/\/prove2\.me\/theorems\/([a-f0-9-]+)\s*$/m,
      )?.[1];
      const status = header.match(/^-- status\s*:\s*(.+)$/m)?.[1].trim();
      const name = header.match(/^-- name\s*:\s*(.+)$/m)?.[1].trim();
      insist(
        id === f.theorem_id && name === f.theorem_name && status && (!current || current[3] === status),
        "Public identity mismatch",
      );
      const item = indexed
        ? await formalTarget(env, snap, e.mathlib_rev, id)
        : null;
      let returns;
      if (item) {
        const row = await sourceRow(item);
        insist(
          row.id === id &&
            row.theorem_name === name &&
            row.statement_path === path &&
            row.status === status,
          "Mismatched formal target",
        );
        const selected = await solutions(env, snap, item.n, "", 100);
        const metadata = new Map(row.solutions.map((s) => [s.id, s]));
        returns = {
          submission_count: row.solutions.length,
          returned_submissions: selected.map((x) => {
            const s = metadata.get(x.sid);
            return {
              id: s.id,
              record: x.id,
              url: s.url,
              author: s.author,
              proof_type: s.proof_type,
              raw_status: s.status,
              solution_sha256: s.sha256,
              ...(s.exported_sha256 ? {exported_sha256:s.exported_sha256} : {}),
            };
          }),
        };
      } else {
        const previous = await first(
          env,
          "SELECT body FROM observations WHERE target=? AND revision=? ORDER BY seq DESC,rowid DESC LIMIT 1",
          r.id,
          r.revision,
        );
        const observed = previous && JSON.parse(previous.body);
        if (
          observed?.snapshot === snap &&
          Array.isArray(observed.returned_submissions)
        ) {
          const { submission_count, returned_submissions } = observed;
          returns = {
            ...(submission_count === undefined ? {} : { submission_count }),
            returned_submissions,
          };
        } else returns = await exportedSubmissions(snap, path, name, fetch, current?.[5]);
      }
      observations.push({
        ...returns,
        target: { id: r.id, revision: r.revision },
        observed_at: when,
        last_success_at: when,
        source_generated_at: manifest.generated_at,
        raw_status: status,
        availability: "observed",
        snapshot: snap,
        source: raw + snap + "/" + path,
      });
      await sql(
        env,
        "INSERT INTO watch_attempts VALUES(?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET attempted=excluded.attempted,last_success=excluded.last_success,error=NULL",
        r.id,
        when,
        when,
      ).run();
    } catch (e) {
      await sql(
        env,
        "INSERT INTO watch_attempts VALUES(?,?,NULL,?) ON CONFLICT(id) DO UPDATE SET attempted=excluded.attempted,error=excluded.error",
        r.id,
        when,
        String(e.message).slice(0, 180),
      ).run();
    }
  }
  if (observations.length)
    await publish(env, [], observations, await sha(canonical(observations)));
  await flush(env);
  return { snapshot: snap, observations: observations.length };
}
