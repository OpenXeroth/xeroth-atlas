import { catalogue } from "./library.mjs";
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
    "https://api.github.com/repos/prove2me/formalpedia/commits/HEAD",
  );
  const snap = (await result.json()).sha;
  insist(/^[a-f0-9]{40}$/.test(snap), "Invalid public export commit", 503);
  const manifest = await (await get(raw + snap + "/MANIFEST.json")).json();
  const targets = await all(
    env,
    "SELECT r.id,r.revision,r.body,w.attempted FROM heads JOIN revisions r USING(id,revision) LEFT JOIN watch_attempts w ON w.id=r.id WHERE r.kind IN ('statement','mission_link') AND json_extract(r.body,'$.content.formal.theorem_id') IS NOT NULL ORDER BY coalesce(w.attempted,'') LIMIT 12",
  );
  const completed = await first(env, "SELECT snapshot FROM library_current");
  const index =
    completed?.snapshot === snap ? await catalogue(env, snap) : null;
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
      const path = c.provenance.locator;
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
      insist(id === f.theorem_id && status, "Public identity mismatch");
      let returns = {};
      if (index) {
        const item = await first(
          index,
          "SELECT n,body FROM library_items WHERE snapshot=? AND environment=? AND uid=?",
          snap,
          e.mathlib_rev,
          id,
        );
        if (item) {
          const row = await new Response(
            new Blob([new Uint8Array(item.body)])
              .stream()
              .pipeThrough(new DecompressionStream("deflate")),
          ).json();
          insist(
            row.id === id &&
              row.statement_path === path &&
              row.theorem_name === f.theorem_name,
            "Mismatched formal target",
          );
          const selected = await all(
            index,
            "SELECT sid,atlas_id FROM library_solutions WHERE snapshot=? AND item=? ORDER BY sid LIMIT 100",
            snap,
            item.n,
          );
          const metadata = new Map(row.solutions.map((s) => [s.id, s]));
          returns = {
            submission_count: row.solutions.length,
            returned_submissions: selected.map((x) => {
              const s = metadata.get(x.sid);
              return {
                id: s.id,
                record: x.atlas_id,
                url: s.url,
                author: s.author,
                proof_type: s.proof_type,
                raw_status: s.status,
                solution_sha256: s.sha256,
              };
            }),
          };
        }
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
