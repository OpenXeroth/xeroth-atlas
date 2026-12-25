import { writerIntegrity } from "./writer-integrity.mjs";
import {issueRecovery} from "./researcher-recovery.mjs";
import errorImpactsSQL from "./.generated/error-impacts.json" with {type:"json"};
import { immutable } from "./publication.mjs";
import { registerControl } from "./review-controls.mjs";
import {appointMaintainer} from "./maintainer-credit.mjs";
import { appointSenior } from "./senior-review.mjs";
import { DurableObject } from "cloudflare:workers";
import { canonical, sha, insist } from "./record.mjs";

const tables =
  "publications revisions heads relations aliases observations desk_accounts drafts assessments followers mission_requests watch_attempts stewardship linked_targets draft_versions draft_handoffs".split(
    " ",
  );
// Tables created on first use; included in snapshots once they exist.
// These tables are created together. A partial copy can re-enable unwanted mail.
const mailTables = ["author_threads", "author_recipients", "author_messages", "mail_suppressions"];
function checkMailTables(names) {
  const count = mailTables.filter(t => names.includes(t)).length;
  insist(count === 0 || count === mailTables.length, "Incomplete author mail state", 409);
}
const optionalTables = [...mailTables,"attempts","referee_public_accounts","software_problems", "submission_checks","submission_checks_v2","milestone_submission_consent","calculator_trials","accepted_proof_ports","github_accounts","merged_document_awards","maintainer_appointments","maintainer_review_awards","random_audits","archived_audits","audit_permissions","working_assistants","refuted_scientific_challenges","upheld_scientific_challenges","author_exchanges","accepted_metadata_corrections","blind_contributor_readings","accepted_formal_statements","step_statements","publisher_source_versions","account_email_identities","researcher_passwords","researcher_google","account_passkeys","contributor_agent_keys", "conversations","conversation_work", "native_role_decisions", "mission_crew","milestone_suggestions","accepted_jobs","paper_requests","confirmed_faults","offered_evidence","offered_records","plant_draws","planted_faults","repeated_tasks","fault_scores","assistant_holds","weak_instructions", "referee_applications","founding_phase","founding_publications","independent_publications","referee_identity", "referee_assignments","referee_teams","review_delegations","referee_pair_pauses","referee_companions","seat_conversations","stepped_aside","desk_activity","referee_draw_rosters","referee_draws","referee_draw_input","referee_pair_holds","referee_pair_certificate_audits","referee_pair_audit_findings", "referee_qualifications","referee_assistance","ai_activity", "senior_reviews", "reviewer_fields", "contribution_certificates","review_controls","control_scores","review_holds","review_recusals","certificate_claims","certificate_screenings","certificate_chain_jobs","milestone_proof_receipts","milestone_calculation_receipts","experiment_registrations","reviewed_proof_awards","mission_proof_openings","proved_statements","technical_returns","reviewed_proving_gaps","original_gap_parties","gap_refutations","recorded_source_claims","reproduced_claims","reading_review_credits","error_review_credits","senior_review_credits","mission_review_credits","calculation_review_credits","pending_science_decisions","revision_requests","measurement_comparisons","scientific_corrections","confirmed_error_reports","refuted_error_reports","record_explanations","prior_work_searches","prior_work_misses","prior_work_replays","recorded_reading_gaps"];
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
        if(!db.exec("SELECT 1 FROM sqlite_master WHERE name='qualified_heads' AND type='view' AND instr(sql,'uncertified_review')>0").toArray().length){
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
  snapshot() {
    const db = this.ctx.storage.sql;
    const schema = db.exec(objects).toArray();
    const included = [
      ...tables,
      ...optionalTables.filter((t) => schema.some((x) => x.name === t)),
    ];
    checkMailTables(included);
    return {
      schema,
      data: Object.fromEntries(
        included.map((t) => [t, db.exec(rows(t)).toArray()]),
      ),
    };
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
  initialize(source) {
    const mailSchema = source.schema.filter(x => x.type === "table").map(x => x.name);
    checkMailTables(mailSchema);
    insist(mailTables.every(t => mailSchema.includes(t) === Array.isArray(source.data[t])),
      "Author mail schema and rows differ", 409);
    const db = this.ctx.storage.sql;
    if (
      db.exec(objects).toArray()
        .length
    )
      return;
    this.ctx.storage.transactionSync(() => {
      db.exec("PRAGMA defer_foreign_keys=ON");
      for (const ddl of source.schema.filter((x) => x.type === "table"))
        db.exec(ddl.sql);
      for (const table of Object.keys(source.data))
        for (const row of source.data[table]) {
          const columns = Object.keys(row);
          db.exec(
            "INSERT INTO " +
              table +
              " (" +
              columns.join(",") +
              ") VALUES (" +
              columns.map(() => "?").join(",") +
              ")",
            ...Object.values(row),
          );
        }
      for (const ddl of source.schema.filter((x) => x.type !== "table"))
        db.exec(ddl.sql);
      insist(
        !db.exec("PRAGMA foreign_key_check").toArray().length,
        "Foreign key check failed",
      );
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
export async function manage(req, env, operation) {
  insist(
    req.method === "POST" &&
      env.STORE_ADMIN_KEY &&
      req.headers.get("authorization") === "Bearer " + env.STORE_ADMIN_KEY,
    "Storage operator required",
    403,
  );
  const obj = writer(env);
  if (operation === "restore" || operation.startsWith("restore-file/")) {
    insist(env.NATIVE_STATE === "frozen" && env.NATIVE_IMPORT === "enabled",
      "Recovery import is closed", 409);
    if (operation === "restore") {
      const {snapshot, digest} = await req.json();
      insist(await sha(canonical(snapshot)) === digest, "Recovery snapshot digest differs", 409);
      await obj.initialize(snapshot);
      insist(await sha(canonical(await obj.snapshot())) === digest, "Destination writer differs", 409);
      return {digest};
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
    const source = {
      schema: results[0].results,
      data: Object.fromEntries(
        included.map((t, i) => [t, results[i + 1].results]),
      ),
    };
    await obj.initialize(source);
    const digest = await sha(canonical(source));
    insist(
      digest === (await sha(canonical(await obj.snapshot()))),
      "Source and destination differ",
      409,
    );
    return {
      digest,
      rows: Object.fromEntries(included.map((t) => [t, source.data[t].length])),
    };
  }
  insist(env.NATIVE_STATE === "active", "Native store is not active", 409);
  if (operation === "researcher-recovery") return issueRecovery(bindings(env),await req.json());
  if (operation === "submission-check-status") {
    const {draft}=await req.json();
    insist(typeof draft==="string" && /^[a-f0-9-]{36}$/.test(draft),"Invalid submission ID");
    return bindings(env).DB.prepare(`SELECT d.id,d.nonce,d.status AS submission_status,c.status,c.interaction,c.verdict,c.report
      FROM drafts d LEFT JOIN submission_checks_v2 c ON c.draft=d.id AND c.nonce=d.nonce WHERE d.id=?`).bind(draft).first();
  }
  if (operation === "backup") return obj.snapshot();
  if (operation === "review-control") return registerControl(bindings(env),await req.json());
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
