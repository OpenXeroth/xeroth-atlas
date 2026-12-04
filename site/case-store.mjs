import { DurableObject } from "cloudflare:workers";
import { executeBatch } from "./native-store.mjs";
import { insist, canonical, sha } from "./record.mjs";

const schemaQuery = `SELECT type,name,tbl_name,sql FROM sqlite_master
  WHERE sql IS NOT NULL AND substr(tbl_name,1,7) != 'sqlite_'
  AND tbl_name != '__miniflare_do_name' AND substr(tbl_name,1,4) != '_cf_' AND substr(tbl_name,1,14) != 'catalogue_fts_'
  ORDER BY type,name`;
const quote = (s) => '"' + s.replaceAll('"', '""') + '"';
const tables = (schema) =>
  schema.filter((x) => x.type === "table" && x.name !== "catalogue_fts");

export class AtlasCases extends DurableObject {
  exec(statements) {
    return executeBatch(this.ctx.storage, statements);
  }
  snapshot() {
    const db = this.ctx.storage.sql;
    const schema = db.exec(schemaQuery).toArray();
    return {
      schema,
      data: Object.fromEntries(
        tables(schema).map(({ name }) => [
          name,
          db.exec("SELECT * FROM " + quote(name) + " ORDER BY rowid").toArray(),
        ]),
      ),
    };
  }
  initialize(source) {
    const db = this.ctx.storage.sql;
    if (db.exec(schemaQuery).toArray().length) return;
    this.ctx.storage.transactionSync(() => {
      db.exec("PRAGMA defer_foreign_keys=ON");
      for (const x of source.schema.filter((x) => x.type === "table"))
        db.exec(x.sql);
      for (const { name } of tables(source.schema)) {
        for (const row of source.data[name]) {
          const cols = Object.keys(row);
          db.exec(
            "INSERT INTO " +
              quote(name) +
              " (" +
              cols.map(quote).join(",") +
              ") VALUES (" +
              cols.map(() => "?").join(",") +
              ")",
            ...Object.values(row),
          );
        }
      }
      db.exec("INSERT INTO catalogue_fts(catalogue_fts) VALUES('rebuild')");
      for (const x of source.schema.filter((x) => x.type !== "table"))
        db.exec(x.sql);
      insist(
        !db.exec("PRAGMA foreign_key_check").toArray().length,
        "Case foreign key mismatch",
      );
      for (const x of source.schema.filter((x) => x.type === "view"))
        db.exec("SELECT * FROM " + quote(x.name) + " LIMIT 1").toArray();
    });
  }
}

export async function caseOperation(req, env, action) {
  insist(
    req.method === "POST" &&
      env.STORE_ADMIN_KEY &&
      req.headers.get("authorization") === "Bearer " + env.STORE_ADMIN_KEY,
    "Storage operator required",
    403,
  );
  const obj = env.CASE_WRITER.getByName("atlas-scientific-cases");
  if (action === "operate") {
    const operations = env.PREVIEW_KEY
      ? env.CASE_PREVIEW_OPERATIONS
      : env.CASE_OPERATIONS;
    insist(operations, "Case administration unavailable", 503);
    return operations.perform(await req.json());
  }
  if (action === "backup") return obj.snapshot();
  insist(
    action === "migrate" && env.CASE_IMPORT === "enabled",
    "Import unavailable",
    409,
  );
  const source = await req.json();
  await obj.initialize(source);
  const digest = await sha(canonical(source));
  insist(
    (await sha(canonical(await obj.snapshot()))) === digest,
    "Case database differs",
    409,
  );
  return { digest, tables: tables(source.schema).length };
}
