import {metadataFor} from "./metadata-correction.mjs";
import { broadSQL } from "./referee-fields.mjs";
import { fromResearchRegister } from "./record.mjs";
import { foundation, standing } from "./accepted-work.mjs";
import { correspondence } from "./author-letters.mjs";
import { resultFaults } from "./confirmed-faults.mjs";
import { weakFor } from "./instructions.mjs";
import { aetherRecord } from "./aether.mjs";
import { formalNames, searchableExport } from "./current-formal-index.mjs";
import { exportedTheorem } from "./exported-submissions.mjs";
import {confirmedErrorImpacts} from "./error-impact.mjs";
import {correctionsFor} from "./scientific-correction.mjs";
import { linkedReturn } from "./proof-returns.mjs";
import { answers } from "./question-review.mjs";
import { currentLibrary, hostedReference } from "./reference.mjs";
import { catalogueControl } from "./record.mjs";
import { portable, browse } from "./portable.mjs";
import { prefixSearch } from "./search-index.mjs";
import { catalogue, libraryRecord, graph, solutions } from "./library.mjs";
import {
  all,
  first,
  insist,
  markdown,
  canonical,
  sha,
  pin,
} from "./record.mjs";
export async function observedExport(env) {
  const o = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get("feeds/formalpedia-export.json");
  if (o) {
    const view = await o.json();
    if (view.environments.every((e) => e.dir)) return view;
  }
  const lib = await currentLibrary(env);
  if (!lib) return null;
  const manifest = JSON.parse(lib.manifest);
  return {
    snapshot: lib.snapshot,
    generated_at: manifest.generated_at,
    environments: manifest.environments,
  };
}
export async function latestTheorems(env, params) {
  const {generation:gen,latest_observed,index_current}=await searchableExport(env,await observedExport(env),params.get("allow_previous")==="1");
  const name = params.get("theorem"),
    mathlib = params.get("environment");
  insist(
    !mathlib || /^[0-9a-f]{40}$/.test(mathlib),
    "Use the full Mathlib revision",
    400,
  );
  // Current exports shard paths by UUID. The verified index maps a Lean name to the published files.
  const items = await formalNames(env,gen.snapshot,name,true);
  const results = await Promise.all(items.filter(r => !mathlib || gen.environments.some(e =>
    e.dir === r[1] && e.mathlib_rev === mathlib)).map(r =>
    exportedTheorem(gen,gen.environments.find(e => e.dir===r[1]),name,r[2],fetch,r)));
  return {
    snapshot: gen.snapshot,
    generated_at: gen.generated_at,
    latest_observed,index_current,
    results: results.filter(Boolean),
  };
}
export async function currentFormalSearch(env,params) {
  const {generation:gen,latest_observed,index_current}=await searchableExport(env,await observedExport(env),params.get("allow_previous")==="1");
  const prefix = params.get("q");
  const rows = await formalNames(env,gen.snapshot,prefix,false,31);
  return {snapshot:gen.snapshot,latest_observed,index_current,generated_at:gen.generated_at,more:rows.length>30,
    results:rows.slice(0,30).map(([name,dir,id,status]) => ({name,id,status,environment:gen.environments.find(e=>e.dir===dir).mathlib_rev}))};
}
export async function checkpoint(env) {
  const row = await first(
    env,
    `SELECT
       (SELECT seq FROM publications ORDER BY seq DESC LIMIT 1) AS publication,
       (SELECT seq FROM publications WHERE archived ORDER BY seq DESC LIMIT 1) AS archived`,
  );
  return { publication: row.publication ?? 0, archived: row.archived ?? 0 };
}
// Keep the disposition tied to its own decision, never to an unrelated milestone review.
const decisionSQL = `json_extract(qr.body,'$.content.basis') AS decision_basis,
  json_extract(qr.body,'$.content.referee_round.verdict') AS decision_referee_verdict,
  json_extract(qr.body,'$.content.referee_round.founding_review.author_pair') AS decision_author_pair,
  json_extract(qr.body,'$.content.referee_round.founding_review.owner_ruling') AS decision_owner_ruling`;
const exact = (name, ...values) => values.includes(name);
// The separate words of a search, without the punctuation around them.
export const searchWords = (text) => [...new Set(text.toLowerCase().split(/\s+/)
  .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean))].slice(0, 12);
export async function query(env, path, params) {
  const cp = await checkpoint(env);
  const [group, id, sub, rev] = path
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  if(group==="confirmed-error-impacts" || group==="scientific-corrections"){
    const snapshot=params.has("snapshot") ? Number(params.get("snapshot")) : cp.archived;
    insist(Number.isSafeInteger(snapshot) && snapshot>=0 && snapshot<=cp.archived,"Invalid scientific lookup snapshot",422);
    const record=params.get("record"), revision=params.get("revision");
    return group==="confirmed-error-impacts"
      ? confirmedErrorImpacts(env,record,revision,snapshot,params.get("after"))
      : correctionsFor(env,record,revision,snapshot,params.get("before"));
  }
  const n = Number(params.get("limit") || 24);
  insist(
    Number.isInteger(n) && n > 0 && n <= 100,
    "Page size must be 1 to 100",
    400,
  );
  const current = async (id, revision) => {
    const known = await answers(env, cp.publication);
    const r = await first(
      env,
      `SELECT r.*, ${known.status} AS effective_status,qr.id AS decision_id,qr.revision AS decision_revision,json_extract(qr.body,'$.content.reasons') AS decision_reason, ${decisionSQL} FROM revisions r ${revision ? "" : "JOIN heads USING(id,revision)"} ${known.join} WHERE r.id=? ${revision ? "AND r.revision=?" : ""}`,
      ...known.args,
      id,
      ...(revision ? [revision] : []),
    );
    if (!r) return null;
    const record = JSON.parse(r.body);
    const [outdated, obs, gap_resolutions, related_contributions, checked_evidence] = await Promise.all([first(
      env,
      `WITH RECURSIVE dependency(id,revision,stale) AS (
        SELECT ?,?,0
        UNION
        SELECT e.target,e.consumed,CASE WHEN h.revision<>e.consumed THEN 1 ELSE 0 END
        FROM dependency d CROSS JOIN relations e LEFT JOIN heads h ON h.id=e.target
        WHERE d.stale=0 AND e.id=d.id AND e.revision=d.revision AND e.type NOT IN ('cites','related_to','supersedes','motivates','corrects','upstream_import')
       )
       SELECT 1 AS affected FROM dependency WHERE stale=1 LIMIT 1`,
      r.id,
      r.revision,
    ), all(
      env,
      "SELECT body FROM observations WHERE target=? AND revision=? ORDER BY seq DESC,rowid DESC LIMIT 10",
      r.id,
      r.revision,
    ), record.content.gap ? all(env,`SELECT v.id,v.revision,v.title,
        json_extract(v.body,'$.content.gap_resolution.outcome') AS outcome FROM relations e JOIN revisions v
        ON v.id=e.id AND v.revision=e.revision WHERE e.target=? AND e.consumed=? AND e.type='requires'
        AND json_extract(v.body,'$.content.gap_resolution.gap.id')=? ORDER BY v.seq`,r.id,r.revision,r.id) : null,
      all(
        env,
        "SELECT DISTINCT v.id,v.revision,v.title,v.kind FROM relations e JOIN heads h ON h.id=e.id AND h.revision=e.revision JOIN revisions v ON v.id=h.id AND v.revision=h.revision WHERE e.target=? AND e.consumed=? AND v.kind IN ('interpretation','investigation','review_decision','mission_link') ORDER BY v.seq DESC LIMIT 20",
        r.id,
        r.revision,
      ),
      all(
        env,
        "SELECT DISTINCT v.id,v.revision,v.title FROM heads h JOIN revisions v USING(id,revision) JOIN relations e ON e.id=v.id AND e.revision=v.revision WHERE e.target=? AND e.consumed=? AND v.kind='evidence' AND json_extract(v.status,'$.atlas_proof_check')='replayed' AND NOT EXISTS(SELECT 1 FROM qualified_heads q WHERE q.id=v.id AND q.revision=v.revision)",
        r.id,
        r.revision,
      )]);
    return {
      record,
      ...(gap_resolutions ? { gap_resolutions } : {}),
      related_contributions,
      checked_evidence,
      status: JSON.parse(r.effective_status),
      ...(r.decision_id
        ? {
            question_review: {
              id: r.decision_id,
              revision: r.decision_revision,
              reason: r.decision_reason,
              basis: r.decision_basis,
              referee_verdict: r.decision_referee_verdict,
              author_pair: r.decision_author_pair,
              owner_ruling: r.decision_owner_ruling,
            },
          }
        : {}),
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
        "SELECT id,record,revision,captain,state,target,environment,mission,observed_at FROM mission_requests WHERE id=? AND state IN ('public target linked','public mission linked')",
        id,
      );
      insist(m, "Unknown public mission link", 404);
      const link = await first(
        env,
        "SELECT id,revision FROM linked_targets WHERE request=?",
        id,
      );
      const association = link ? await current(link.id, link.revision) : null;
      const archived = m.target && await linkedReturn(env,{theorem_id:m.target,environment:{mathlib:m.environment}});
      return {
        ...m,
        association: link,
        observations: association?.observations || [],
        freshness: association?.freshness || null,
        public_theorem: archived ? "https://atlas.xeroth.ai/proof-returns/" + m.target : null,
        checkpoint: cp,
      };
    }
    const requested = sub === "relations" ? params.get("revision") : sub === "revisions" ? rev : null;
    if(requested)insist(/^[a-f0-9]{64}$/.test(requested),"Invalid scientific revision",422);
    let r = await current(id,requested);
    if (
      group === "records" &&
      (!r || fromResearchRegister(r.record.content.provenance))
    ) {
      const source = await aetherRecord(
        env,
        id,
        requested,
        params.get("corpus_snapshot"),
      );
      if (source)
        r = {
          ...(r?.record.revision === source.record.revision ? r : {}),
          ...source,
          checkpoint: cp,
        };
    }
    // What stands beside a record is asked for at once.
    const whole=r?.record && (!sub || sub==="revisions" && rev), published=whole && r.recorded_publication;
    const reviewed=(published || sub==="brief" && r?.recorded_publication) && ["investigation","review_decision","question"].includes(r.record.kind);
    const [accepted,certificates,metadata,corrections,impacts]=await Promise.all([
      reviewed && r.record.kind!=="review_decision" ? first(env,`SELECT body FROM revisions WHERE seq=? AND kind='review_decision'
        AND json_extract(body,'$.content.target.id')=? AND json_extract(body,'$.content.target.revision')=?
        AND json_extract(body,'$.content.referee_round.verdict')='accept' LIMIT 1`,
        r.recorded_publication,r.record.id,r.record.revision) : null,
      published ? first(env,"SELECT 1 FROM sqlite_master WHERE name='contribution_certificates' AND type='table'") : null,
      published ? metadataFor(env,r.record,cp.archived) : null,
      whole ? correctionsFor(env,r.record.id,r.record.revision,cp.archived) : null,
      whole || r?.record && sub==="brief" ? confirmedErrorImpacts(env,r.record.id,r.record.revision,cp.archived) : null,
    ]);
    if(reviewed){
      // Display the actual review on the result as well as on the decision.
      // A later citation, another revision or a different publication cannot supply it.
      const decision=r.record.kind==="review_decision" ? r.record : JSON.parse(accepted?.body || "null");
      const round=decision?.content.referee_round;
      if(!decision && r.record.kind==="investigation" && r.record.content.milestone && r.status?.review==="scientifically_reviewed")
        r.review_attribution={status:"no_referee_acceptance"};
      if(round?.assistant_pair?.length===2 && round.verdict==="accept"){
        r.review_attribution={status:round.founding_review?"founding_review":"paired_assistants",decision:pin(decision),
          ...(round.founding_review?{...round.founding_review,independent:false}:{}),
          assistants:round.assistant_pair,adjudicated:Boolean(round.senior_commitment),
          ...(round.senior_commitment && !round.founding_review?.owner_ruling || ["editor","records the sealed verdict"].includes(decision.content.reviewer?.role)?{}:{referee:decision.content.reviewer?.name})};
      }
    }
    if(whole){
      if(certificates)
        r.accepted_contribution=(await first(env,`SELECT c.contribution FROM contribution_certificates c JOIN publications p ON p.id=c.publication
          WHERE c.record=? AND c.revision=? AND p.archived=1 AND p.seq<=?`,r.record.id,r.record.revision,cp.archived))?.contribution || null;
      if(r.record.content.error_report)r.author_responses=await all(env,`SELECT v.id,v.revision,v.title
        FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision JOIN publications p ON p.seq=v.seq AND p.archived=1
        WHERE e.target=? AND e.consumed=? AND e.type='cites' AND v.seq<=?
        AND json_extract(v.body,'$.content.author_response.report.id')=? ORDER BY v.seq DESC LIMIT 30`,r.record.id,r.record.revision,cp.archived,r.record.id);
      if(published)r.metadata_corrections=metadata;
      r.scientific_corrections=corrections;
      if(r.record.kind==="investigation"){
        const faults=await resultFaults(env,r.record.id,r.record.revision,cp.archived);
        if(faults.length)r.confirmed_faults=faults;
        for(const [mark,field] of [["report","report_set_aside"],["instructions","weak_instructions"]]){
          const weak=await weakFor(env,r.record.id,r.record.revision,mark);
          if(weak)r[field]={found:weak.found,because:weak.because,reviewed_again:Boolean(weak.again)};
        }
        // What was found when the result was checked again after an error in something it relied on.
        const again=(await all(env,`SELECT DISTINCT v.id,v.revision,json_extract(v.body,'$.content.job.answer.verdict') AS verdict,json_extract(v.body,'$.content.job.answer.left') AS what_stands,json_extract(v.body,'$.content.job.inputs.error.id') AS error
          FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision JOIN publications p ON p.seq=v.seq AND p.archived=1 WHERE e.target=? AND e.consumed=? AND v.seq<=? AND v.kind='investigation' AND json_extract(v.body,'$.content.job.kind')='still'
          AND json_type(v.body,'$.content.gap') IS NULL ORDER BY v.seq DESC LIMIT 10`,r.record.id,r.record.revision,cp.archived)).map(x=>({...x}));
        if(again.length)r.checked_after_errors=again;
        if(r.record.content.gap?.reason==="ambiguous_source" && r.record.content.job)r.authors_asked=(await correspondence(env)).get(r.record.id);
        // What a search for earlier work found. Until someone has made one, the page says so.
        if(await first(env,`SELECT 1 FROM revisions v JOIN publications p ON p.seq=v.seq WHERE v.id=? AND v.revision=? AND ${foundation}`,r.record.id,r.record.revision))
          r.earlier_work=(await all(env,`SELECT v.id,v.revision,json_extract(v.body,'$.content.job.answer.verdict') AS verdict,substr(json_extract(v.body,'$.content.created_at'),1,10) AS day
            FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision JOIN publications p ON p.seq=v.seq WHERE e.target=? AND v.seq<=? AND v.kind='investigation' AND json_extract(v.body,'$.content.job.kind')='earlier'
            AND json_type(v.body,'$.content.gap') IS NULL AND ${standing} ORDER BY v.seq DESC LIMIT 5`,r.record.id,cp.archived)).map(x=>({...x}));
      }
      if(r.record.content.formal_statement)r.accepted_disproof=await first(env,`SELECT v.id,v.revision,v.title
        FROM relations e JOIN revisions v ON v.id=e.id AND v.revision=e.revision
        JOIN publications p ON p.seq=v.seq AND p.archived=1
        WHERE e.target=? AND e.consumed=? AND v.seq<=? AND json_extract(v.body,'$.content.target_disproof.statement.id')=?
        AND json_extract(v.body,'$.content.target_disproof.statement.revision')=? LIMIT 1`,
        r.record.id,r.record.revision,cp.archived,r.record.id,r.record.revision) || null;
    }
    if (r?.corpus_url && !sub) {
      r.earlier_contributions = await all(
        env,
        "SELECT DISTINCT v.id,v.revision,v.title,v.kind FROM relations e JOIN heads h ON h.id=e.id AND h.revision=e.revision JOIN revisions v ON v.id=h.id AND v.revision=h.revision WHERE e.target=? AND e.consumed<>? AND v.kind IN ('investigation','interpretation','review_decision','mission_link') ORDER BY v.seq DESC LIMIT 20",
        id,
        r.record.revision,
      );
    }
    if (
      r?.record &&
      !sub &&
      ["investigation", "interpretation"].includes(r.record.kind)
    ) {
      const premises = await all(
        env,
        "SELECT DISTINCT e.target,e.consumed FROM relations e JOIN revisions src ON src.id=e.target AND src.revision=e.consumed WHERE e.id=? AND e.revision=? AND json_extract(src.body,'$.content.provenance.tool_version')='aether-corpus/1'",
        id,
        r.record.revision,
      );
      const changes = [];
      for (const premise of premises) {
        const source = await aetherRecord(env, premise.target, premise.consumed);
        if (!source || source.changed_since)
          changes.push({
            id: premise.target,
            consumed: premise.consumed,
            current: source ? source.changed_since.revision : (await aetherRecord(env, premise.target))?.record.revision || null,
          });
      }
      if (changes.length) {
        r.changed_sources = changes;
        r.support = "A source revision has changed. Revalidation is required.";
      }
    }
    if (!r && ["records", "proofs"].includes(group)) {
      const imported = await libraryRecord(
        env,
        id,
        requested,
        params.get("import_snapshot"),
      );
      if (imported) r = { ...imported, checkpoint: cp };
    }
    insist(r && (!requested || r.record?.revision===requested), "Unknown public record or revision", 404);
    if(r?.record && (!sub || sub==="revisions" && rev || sub==="brief")){
      r.confirmed_error_impacts=impacts || await confirmedErrorImpacts(env,r.record.id,r.record.revision,cp.archived);
      if(r.confirmed_error_impacts.results.length){
        const prev=r.support && r.support!=="no superseded premise recorded" ? r.support+". " : "";
        r.support=prev+"Check the affected passage and any reliance on it against the confirmed error report.";
      }
    }
    if (!sub || sub === "revisions" || sub === "brief") {
      const live = await linkedReturn(env, r.record?.content?.formal);
      if (live) r.live_proof_return = live;
      if (r.record?.kind === "question") {
        const premises = await all(
          env,
          `WITH RECURSIVE used(id,revision) AS (
          SELECT ?,? UNION SELECT e.target,e.consumed FROM used u JOIN relations e ON e.id=u.id AND e.revision=u.revision WHERE e.type IN ('explores','requires','interprets','proves','disproves','answers'))
          SELECT DISTINCT json_extract(v.body,'$.content.formal') AS formal FROM used u JOIN revisions v USING(id,revision) WHERE v.kind='statement' AND json_extract(v.body,'$.content.formal.theorem_id') IS NOT NULL`,
          r.record.id,
          r.record.revision,
        );
        r.live_premises = (
          await Promise.all(
            premises.map((p) => linkedReturn(env, JSON.parse(p.formal))),
          )
        ).filter(Boolean);
      }
    }
    if (
      !sub &&
      !params.has("import_snapshot") &&
      r.snapshot &&
      r.record?.kind === "statement"
    ) {
      const gen = await observedExport(env);
      if (gen && gen.snapshot !== r.snapshot) {
        const formal = r.record.content.formal;
        const e = gen.environments.find(
          (e) => e.mathlib_rev === formal.environment.mathlib,
        );
        try {
          const current = e && (await formalNames(env,gen.snapshot,formal.theorem_name,true)).find(row=>row[1]===e.dir && row[2]===formal.theorem_id);
          const observed =
            current &&
            (await exportedTheorem(
              gen,
              e,
              formal.theorem_name,
              formal.theorem_id,fetch,current,
            ));
          r.latest_export = observed || {
            snapshot: gen.snapshot,
            availability: "missing_from_export",
          };
        } catch {
          r.latest_export = {
            snapshot: gen.snapshot,
            availability: "unavailable",
          };
        }
      }
    }
    if (sub === "solutions" && r.snapshot) {
      const after = params.get("after") || "";
      const rows = await solutions(env, r.snapshot, r.number, after, n + 1);
      return {
        snapshot: r.snapshot,
        results: rows.slice(0, n),
        next: rows.length > n ? rows[n - 1].sid : null,
        checkpoint: cp,
      };
    }
    if (sub === "relations" && r.snapshot)
      return { ...(await graph(env, r, params, n)), checkpoint: cp };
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
    if (sub === "brief") return { ...r, markdown: markdown(r.record, r) };
    if (sub === "package") {
      const captain = params.get("captain") || "contributor";
      insist(
        ["contributor", "existing", "steward"].includes(captain),
        "Invalid captain",
      );
      const context = [],
        queue = [r.record],
        seen = new Set();
      while (queue.length) {
        const v = queue.shift();
        if (seen.has(v.revision)) continue;
        insist(
          context.length < 128,
          "Use the portable index to prepare this larger closure",
          413,
        );
        seen.add(v.revision);
        context.push(v);
        for (const e of v.content.relations) {
          const dep = await current(e.id, e.revision);
          insist(dep, "Research context missing", 503);
          queue.push(dep.record);
        }
      }
      context.sort((a, b) =>
        a.id < b.id
          ? -1
          : a.id > b.id
            ? 1
            : a.revision.localeCompare(b.revision),
      );
      const body = {
        question: r.record,
        captain,
        state: "prepared",
        context,
        related_public_targets: context
          .filter((v) => v.kind === "statement" && v.content.formal)
          .map((v) => ({ record: pin(v), ...v.content.formal })),
        existing_target_scope:
          "Compare the exact hypotheses and conclusion. A theorem that supplies a premise is not a proof of the extension.",
        visibility: "private draft pending human review",
        milestones: [
          r.record.content.opportunity.first_action,
          r.record.content.opportunity.deliverable,
        ],
        read_backs: [],
        backlink: "https://atlas.xeroth.ai/questions/" + id,
        handoff: [
          "Review the exact pinned question, sources and related targets.",
          "Search Atlas and Formalpedia for the same proposition and definitions. Link any matching public target.",
          "Submit new mission proposals to https://atlas.xeroth.ai/missions/propose with the pinned source and milestone tests.",
          "Submit milestone evidence through the Atlas contribution desk.",
        ],
      };
      return { ...body, package_sha256: await sha(canonical(body)) };
    }
    insist(!sub || sub === "revisions", "Unknown record action", 404);
    return r;
  }
  if (group === "imports" && id === "formalpedia") {
    const run = await currentLibrary(env);
    const exportObject = await (env.PUBLISHED_ARCHIVE || env.ARCHIVE).get("feeds/formalpedia-export.json");
    const latest_export = exportObject ? await exportObject.json() : null;
    const scientific = await first(
      env,
      "SELECT count(CASE WHEN kind='interpretation' THEN 1 END) AS curated_interpretations,count(CASE WHEN kind='evidence' AND json_extract(status,'$.atlas_proof_check')='replayed' THEN 1 END) AS replayed_evidence_records FROM heads JOIN revisions USING(id,revision)",
    );
    return {
      latest_export,
      index_matches_latest_export: latest_export
        ? run?.snapshot === latest_export.snapshot
        : null,
      completed: run
        ? { snapshot: run.snapshot, manifest: JSON.parse(run.manifest) }
        : null,
      artifact_coverage: {
        policy:
          "referenced upstream; selected evidence retained with Atlas publications",
        bulk_files_mirrored: 0,
      },
      scientific_context: scientific,
      catalogue_manifest: run
        ? "https://raw.githubusercontent.com/prove2me/formalpedia/" +
          run.snapshot +
          "/MANIFEST.json"
        : null,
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
  const known = await answers(env, snap);
  const args = [snap, ...known.args, params.get("after") || ""],
    where = ["r.id>?"];
  // Every word has to appear somewhere in the title, the text or the subject, in any order. The broad subject counts
  // too, so "optics" finds a mission filed under interferometry.
  const terms = searchWords(q);
  insist(!q || terms.length, "Search for a word or a number", 400);
  const subjectLabel = "json_extract(r.body,'$.content.field')";
  for (const term of terms) {
    where.push(`instr(lower(r.title||' '||coalesce(json_extract(r.body,'$.content.body'),'')||' '||
      coalesce(${subjectLabel},'')||' '||coalesce(${broadSQL(subjectLabel)},'')),?)>0`);
    args.push(term);
  }
  const filters = {
    kind: "r.kind",
    field: "json_extract(r.body,'$.content.field')",
    environment: "json_extract(r.body,'$.content.formal.environment.mathlib')",
    disposition: known.disposition,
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
  // Records whose text or sources name a paper by its number.
  const paper = params.get("paper");
  if (paper) {
    insist(/^[a-z0-9./-]{4,64}$/i.test(paper), "Invalid paper", 400);
    where.push("instr(r.body,?)>0");
    args.push(paper);
  }
  const since = params.get("since");
  if (since) {
    insist(!Number.isNaN(Date.parse(since)), "Give since as a date, such as 2026-12-25", 400);
    where.push("json_extract(r.body,'$.content.created_at')>=?");
    args.push(since);
  }
  for (const [key, field] of [
    ["prerequisite", "prerequisites"],
    ["resources", "resources"],
  ]) {
    const term = params.get(key);
    if (term) {
      where.push(
        "instr(lower(json_extract(r.body,'$.content.opportunity." +
          field +
          "')),lower(?))>0",
      );
      args.push(term);
    }
  }
  const rows = await all(
    env,
    `WITH h AS (SELECT id,max(seq) AS seq FROM revisions WHERE seq<=? GROUP BY id) SELECT r.id,r.revision,r.kind,r.title,json_extract(r.body,'$.content.created_at') AS created_at,${known.status} AS status,qr.revision AS question_review_revision,${decisionSQL} FROM revisions r JOIN h USING(id,seq) ${known.join} WHERE ` +
      where.join(" AND ") +
      " ORDER BY r.id LIMIT ?",
    ...args,
    n + 1,
  );
  return {
    results: rows.slice(0, n).map((r) => ({
      ...r,
      status: JSON.parse(r.status),
      matched: q ? "title, text or subject" : "selected record filters",
    })),
    next: rows.length > n ? rows[n - 1].id : null,
    snapshot: snap,
    checkpoint: cp,
  };
}
export async function librarySearch(env, params) {
  const run=await currentLibrary(env);
  const page=await historicalSearch(env,params,run);
  return {...page,catalogue:"Completed metadata import",generated_at:run?.manifest && run.snapshot===page.snapshot ?
    JSON.parse(run.manifest).generated_at || null : null,
    coverage_status:"/api/v1/imports/formalpedia",current_names:"/api/v1/library/current?q="};
}
async function historicalSearch(env, params, run) {
  const q = params.get("q") || "",
    after = Number(params.get("after") || 0);
  insist(
    q.length <= 100 &&
      ((q && (params.get("after") || "").length <= 10000) ||
        (Number.isSafeInteger(after) && after >= 0)),
    "Invalid library search",
    400,
  );
  if (!run) return { results: [], snapshot: null, next: null };
  const snapshot = params.get("snapshot") || run.snapshot;
  insist(
    snapshot === run.snapshot ||
      (!hostedReference(env) &&
        (await first(
          catalogueControl(env),
          "SELECT snapshot FROM library_runs WHERE snapshot=? AND coverage='complete metadata'",
          snapshot,
        ))),
    "Unknown complete snapshot",
    404,
  );
  const limit = Number(params.get("limit") || 24);
  insist(
    Number.isSafeInteger(limit) && limit >= 1 && limit <= 100,
    "Invalid page size",
    400,
  );
  if (hostedReference(env) && q && after > 0)
    insist(false, "Use the cursor returned by the search", 400);
  if (q && !(after > 0)) {
    const indexed = await prefixSearch(env, snapshot, params, limit);
    if (indexed) return indexed;
  }
  insist(Number.isSafeInteger(after) && after >= 0, "Invalid cursor", 400);
  const store = await portable(env, snapshot);
  if (store && !q) return browse(env, store, params, limit);
  const conditions = ["snapshot=?", "n>?"],
    args = [snapshot, after];
  for (const k of ["kind", "environment"]) {
    const value = params.get(k);
    if (value) {
      conditions.push(k + "=?");
      args.push(value);
    }
  }
  if (q) {
    conditions.push("(name LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\')");
    const prefix = q.replace(/[\\%_]/g, (x) => "\\" + x) + "%";
    args.push(prefix, prefix);
  }
  const rows = await all(
    await catalogue(env, snapshot),
    "SELECT n,atlas_id AS id,kind,name,title,environment FROM library_items WHERE " +
      conditions.join(" AND ") +
      " ORDER BY n LIMIT ?",
    ...args,
    limit + 1,
  );
  return {
    results: rows.slice(0, limit),
    next: rows.length > limit ? rows[limit - 1].n : null,
    snapshot,
  };
}
