import { writerIntegrity } from "./writer-integrity.mjs";
import {issueRecovery} from "./researcher-recovery.mjs";
import errorImpactsSQL from "./.generated/error-impacts.json" with {type:"json"};
import { immutable } from "./publication.mjs";
import {appointMaintainer} from "./maintainer-credit.mjs";
import { appointSenior } from "./senior-review.mjs";
import { DurableObject } from "cloudflare:workers";
import { Failure, sha, insist } from "./record.mjs";
import { copyKey, entriesOf, fingerprint, read, rowsOf, store } from "./writer-copy.mjs";

const tables =
  "publications revisions heads relations aliases observations desk_accounts drafts assessments followers mission_requests watch_attempts stewardship linked_targets draft_versions draft_handoffs".split(
    " ",
  );
// Tables created on first use. They are part of a copy once they exist.
// These tables are created together. A partial copy can re-enable unwanted mail.
const mailTables = ["author_threads", "author_recipients", "author_messages", "mail_suppressions"];
function checkMailTables(names) {
  const count = mailTables.filter(t => names.includes(t)).length;
  insist(count === 0 || count === mailTables.length, "Incomplete author mail state", 409);
}
const optionalTables = [...mailTables,"attempts","referee_public_accounts","software_problems", "submission_checks","submission_checks_v2","milestone_submission_consent","calculator_trials","accepted_proof_ports","github_accounts","merged_document_awards","maintainer_appointments","maintainer_review_awards","random_audits","archived_audits","audit_permissions","working_assistants","refuted_scientific_challenges","upheld_scientific_challenges","author_exchanges","accepted_metadata_corrections","blind_contributor_readings","accepted_formal_statements","step_statements","publisher_source_versions","account_email_identities","researcher_passwords","researcher_google","account_passkeys","contributor_agent_keys", "conversations","conversation_work", "native_role_decisions", "mission_crew","milestone_suggestions","accepted_jobs","paper_requests","confirmed_faults","offered_evidence","offered_records","plant_draws","planted_faults","repeated_tasks","fault_scores","assistant_holds","weak_instructions", "referee_applications","founding_phase","founding_publications","independent_publications","referee_identity", "referee_assignments","referee_teams","review_delegations","referee_pair_pauses","referee_companions","seat_conversations","stepped_aside","author_stops","review_records","desk_activity","referee_draw_rosters","referee_draws","referee_draw_input","referee_pair_holds","referee_pair_certificate_audits","referee_pair_audit_findings", "referee_qualifications","referee_assistance","ai_activity", "senior_reviews", "reviewer_fields", "contribution_certificates","review_controls","control_scores","review_holds","review_recusals","certificate_claims","certificate_screenings","certificate_chain_jobs","milestone_proof_receipts","milestone_calculation_receipts","experiment_registrations","reviewed_proof_awards","mission_proof_openings","proved_statements","technical_returns","reviewed_proving_gaps","original_gap_parties","gap_refutations","recorded_source_claims","reproduced_claims","reading_review_credits","error_review_credits","senior_review_credits","mission_review_credits","calculation_review_credits","pending_science_decisions","revision_requests","measurement_comparisons","scientific_corrections","confirmed_error_reports","refuted_error_reports","record_explanations","prior_work_searches","prior_work_misses","prior_work_replays","recorded_reading_gaps"];
const names = [...tables, "qualified_heads","confirmed_error_impacts", ...optionalTables]
  .map((n) => "'" + n + "'")
  .join(",");
const objects =
  "SELECT type,name,sql FROM sqlite_master WHERE tbl_name IN (" +
  names +
  ") AND sql IS NOT NULL ORDER BY type,name";
const rows = (name) => "SELECT * FROM " + name + " ORDER BY rowid";

export function executeBatch(storage, statements) {
  const db = storage.sql;
  return storage.transactionSync(() =>
    statements.map(({ query, args }) => {
      const results = db.exec(query, ...args).toArray();
      return {
        results,
        meta: { changes: db.exec("SELECT changes() AS n").one().n },
      };
    }),
  );
}

export class AtlasWriter extends DurableObject {
  exec(statements) {
    if(!this.checkedErrorViews){
      const db=this.ctx.storage.sql;
      if(db.exec("SELECT 1 FROM sqlite_master WHERE name='revisions' AND type='table'").toArray().length){
        if(db.exec("SELECT 1 FROM sqlite_master WHERE (name='qualified_heads' AND type='view' AND instr(sql,'uncertified_review')>0) OR name='revisions_by_publication'").toArray().length<2){
          this.ctx.storage.transactionSync(()=>{for(const statement of errorImpactsSQL)db.exec(statement);});
        }
        this.checkedErrorViews=true;
      }
    }
    return executeBatch(this.ctx.storage, statements);
  }
  integrity() {
    return writerIntegrity(this.ctx.storage.sql);
  }
  state() {
    const db = this.ctx.storage.sql;
    const schema = db.exec(objects).toArray();
    const included = [...tables, ...optionalTables.filter((t) => schema.some((x) => x.name === t))].sort();
    checkMailTables(included);
    return { schema, tables: included, rows: (t) => rowsOf(db, t) };
  }
  // Write the whole private state to private storage. Nothing else runs in the writer meanwhile, so the copy holds one moment.
  backup() {
    return this.ctx.blockConcurrencyWhile(() => answered(() => store(this.env.STAGING, () => this.state())));
  }
  // Take over a copy from private storage, all of it or nothing. A writer that already holds something is only compared with it.
  load(key) {
    return answered(async () => {
      const held = await this.env.STAGING.get(key);
      insist(held, "Private storage does not hold this copy", 409);
      const copy = await read(held.body);
      return this.ctx.storage.transaction(() => this.fill(copy));
    });
  }
  async fill({ schema, entries }) {
    const db = this.ctx.storage.sql;
    const empty = !db.exec(objects).toArray().length;
    const own = schema.filter((x) => x.type === "table").map((x) => x.name);
    const seen = [];
    checkMailTables(own);
    if (empty) {
      db.exec("PRAGMA defer_foreign_keys=ON");
      for (const ddl of schema.filter((x) => x.type === "table")) db.exec(ddl.sql);
    }
    const given = await fingerprint(schema, (async function* () {
      for await (const entry of entries()) {
        if (!entry.row) seen.push(entry.table);
        else if (empty) {
          insist(own.includes(entry.table), "The copy has rows for a table that it does not describe", 409);
          const columns = Object.keys(entry.row);
          db.exec("INSERT INTO " + entry.table + " (" + columns.join(",") + ") VALUES (" + columns.map(() => "?").join(",") + ")", ...Object.values(entry.row));
        }
        yield entry;
      }
    })());
    insist(own.every((t) => seen.includes(t)) && seen.length === own.length, "The copy does not hold the rows of every table", 409);
    if (empty) {
      for (const ddl of schema.filter((x) => x.type !== "table")) db.exec(ddl.sql);
      insist(!db.exec("PRAGMA foreign_key_check").toArray().length, "Foreign key check failed", 409);
    }
    const state = this.state();
    insist(await fingerprint(state.schema, entriesOf(state)) === given, "The writer differs from the copy", 409);
    return { fingerprint: given, rows: Object.fromEntries(state.tables.map((t) => [t, db.exec("SELECT count(*) AS n FROM " + t).toArray()[0].n])) };
  }
  appoint(account, role, reason) {
    const db = this.ctx.storage.sql;
    return this.ctx.storage.transactionSync(() => {
      db.exec(
        "CREATE TABLE IF NOT EXISTS native_role_decisions(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES desk_accounts,role TEXT NOT NULL,reason TEXT NOT NULL,appointed_at TEXT NOT NULL)",
      );
      const changed = db
        .exec(
          "UPDATE desk_accounts SET role=? WHERE id=? AND disabled=0 RETURNING id,credit,role",
          role,
          account,
        )
        .toArray();
      if (!changed.length) return null;
      db.exec(
        "INSERT INTO native_role_decisions(account,role,reason,appointed_at) VALUES(?,?,?,?)",
        account,
        role,
        reason,
        new Date().toISOString(),
      );
      return changed[0];
    });
  }
}

class Statement {
  constructor(store, query, args = []) {
    this.store = store;
    this.spec = { query, args };
  }
  bind(...args) {
    return new Statement(this.store, this.spec.query, args);
  }
  async all() {
    return (await this.store.batch([this]))[0];
  }
  async first() {
    return (await this.all()).results[0] || null;
  }
  run() {
    return this.all();
  }
}
function writer(env) {
  return env.NATIVE_WRITER.getByName("atlas-native-science");
}
export function bindings(env) {
  if (env.NATIVE_STATE !== "active") return env;
  const obj = writer(env);
  const db = {
    prepare(query) {
      return new Statement(this, query);
    },
    batch(statements) {
      return obj.exec(statements.map((s) => s.spec));
    },
  };
  return { ...env, CATALOGUE_CONTROL: env.DB, DB: db };
}
// An error comes back from the writer as a value: one that is thrown while everything else waits would restart the writer.
async function answered(work) {
  try {
    return { value: await work() };
  } catch (error) {
    return { problem: { message: String(error?.message ?? error), status: error?.status || 503 } };
  }
}
async function done(answer) {
  const { value, problem } = await answer;
  if (problem) throw new Failure(problem.status, problem.message);
  return value;
}
// A fresh copy of the whole private state, as it lies in private storage.
export async function privateCopy(env) {
  const made = await done(writer(env).backup());
  const copy = await env.STAGING.get(made.key);
  insist(copy?.size === made.bytes, "Private recovery copy unavailable", 503);
  return new Response(copy.body, { headers: { "cache-control": "private,no-store", "content-type": "application/octet-stream", "x-atlas-sha256": made.digest } });
}
export async function manage(req, env, operation) {
  insist(
    req.method === "POST" &&
      env.STORE_ADMIN_KEY &&
      req.headers.get("authorization") === "Bearer " + env.STORE_ADMIN_KEY,
    "Storage operator required",
    403,
  );
  const obj = writer(env);
  if (/^restore(?:-copy|-file)?(?:\/|$)/.test(operation)) {
    insist(env.NATIVE_STATE === "frozen" && env.NATIVE_IMPORT === "enabled",
      "Recovery import is closed", 409);
    // First the copy goes to private storage, then the writer takes it over.
    if (operation === "restore") {
      const {digest} = await req.json();
      insist(/^[a-f0-9]{64}$/.test(digest), "Invalid recovery copy", 400);
      return {digest, ...await done(obj.load(copyKey(digest)))};
    }
    const whole = /^restore-copy\/([a-f0-9]{64})$/.exec(operation);
    if (whole) {
      try { await env.STAGING.put(copyKey(whole[1]), req.body, {sha256: whole[1]}); }
      catch (error) { insist(false, "The recovery copy did not arrive as it was sent: " + String(error?.message ?? error), 409); }
      return {digest: whole[1]};
    }
    const match = /^restore-file\/([a-zA-Z0-9_-]{1,128})\/([a-f0-9]{64})$/.exec(operation);
    insist(match, "Invalid recovery object", 400);
    const [,owner,hash] = match;
    const bytes = await req.arrayBuffer();
    insist(await sha(bytes) === hash, "Recovery evidence differs", 409);
    const key = "drafts/" + owner + "/" + hash;
    await immutable(env.STAGING, key, bytes);
    const saved = await env.STAGING.get(key);
    insist(saved && await sha(await saved.arrayBuffer()) === hash, "Stored recovery evidence differs", 409);
    return {digest:hash};
  }
  if (operation === "migrate") {
    insist(
      env.NATIVE_STATE === "frozen",
      "Freeze the previous writer before copying",
      409,
    );
    const present = (
      await env.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN (" + optionalTables.map(t => "'" + t + "'").join(",") + ")",
      ).all()
    ).results.map((x) => x.name);
    const included = [
      ...tables,
      ...optionalTables.filter((t) => present.includes(t)),
    ];
    const results = await env.DB.batch(
      [objects, ...included.map(rows)].map((q) => env.DB.prepare(q)),
    );
    const source = { schema: results[0].results, tables: [...included].sort(), rows: (t) => results[included.indexOf(t) + 1].results };
    const { digest, key } = await store(env.STAGING, () => source);
    return { digest, ...await done(obj.load(key)) };
  }
  insist(env.NATIVE_STATE === "active", "Native store is not active", 409);
  if (operation === "researcher-recovery") return issueRecovery(bindings(env),await req.json());
  if (operation === "submission-check-status") {
    const {draft}=await req.json();
    insist(typeof draft==="string" && /^[a-f0-9-]{36}$/.test(draft),"Invalid submission ID");
    return bindings(env).DB.prepare(`SELECT d.id,d.nonce,d.status AS submission_status,c.status,c.interaction,c.verdict,c.report
      FROM drafts d LEFT JOIN submission_checks_v2 c ON c.draft=d.id AND c.nonce=d.nonce WHERE d.id=?`).bind(draft).first();
  }
  if (operation === "backup") return privateCopy(env);
  if (operation === "maintainer-appointment") return appointMaintainer(bindings(env),await req.json());
  if (operation === "senior-review") return appointSenior(bindings(env),await req.json());
  if (operation === "role") {
    const { account, role, reason } = await req.json();
    insist(
      typeof reason === "string" &&
        reason.trim().length >= 3 &&
        reason.length <= 1000 &&
        /^[a-f0-9-]{36}$/.test(account) &&
        ["contributor", "reviewer", "editor"].includes(role),
      "Invalid appointment",
    );
    const result = await obj.appoint(account, role, reason);
    insist(result, "Account unavailable", 404);
    return result;
  }
  insist(false, "Unknown operation", 404);
}
