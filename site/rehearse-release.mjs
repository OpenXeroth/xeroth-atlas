// Run only with synthetic data from tests/rehearse.py. No hosted deployment or mail transport.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { open } from "./author-mail.mjs";
import { canonical, sha } from "./record.mjs";

const [work, python] = process.argv.slice(2);
const origin = "http://127.0.0.1";
const key = randomBytes(32).toString("hex");
const config = JSON.parse(readFileSync("wrangler.json"));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

function artifact(directory) {
  const path = join(work, directory);
  const files = () => [
    "worker.js",
    "release.json",
    ...readdirSync(join(path, "assets"), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name).slice(path.length + 1))
      .sort(),
  ];
  const manifest = () =>
    digest(canonical(files().map((file) => [file, digest(readFileSync(join(path, file)))])));
  const id = manifest();
  const { revision, compatibility_date } = JSON.parse(readFileSync(join(path, "release.json")));
  console.log(directory, revision, id);
  return {
    id,
    path,
    revision,
    compatibility_date,
    verify() {
      assert.equal(manifest(), id, "Release bytes changed");
    },
  };
}
const previous = artifact("baseline"),
  candidate = artifact("candidate");
assert.notEqual(previous.revision, candidate.revision);

function options(build, state, store, assets = join(build.path, "assets")) {
  build.verify();
  return convertV4MiniflareOptions({
    host: "127.0.0.1",
    port: 0,
    cf: false,
    resourcePersistencePath: join(work, "state/v3"),
    workers: [
      {
        name: "atlas",
        modules: true,
        modulesRoot: build.path,
        scriptPath: join(build.path, "worker.js"),
        compatibilityDate: build.compatibility_date,
        bindings: {
          SOFTWARE_COMMIT: build.revision,
          STORE_ADMIN_KEY: key,
          NATIVE_STATE: state,
          NATIVE_IMPORT: state === "frozen" ? "enabled" : "disabled",
          NATIVE_ORIGIN: origin,
        },
        durableObjects: {
          NATIVE_WRITER: { className: "AtlasWriter", useSQLite: true, unsafeUniqueKey: store },
        },
        d1Databases: { DB: config.d1_databases[0].database_id, RECOVERED: "restored-mail-test" },
        r2Buckets: { ARCHIVE: "archive", STAGING: "staging" },
        kvNamespaces: ["OAUTH_KV"],
        assets: {
          directory: assets,
          binding: "ASSETS",
          run_worker_first: true,
          routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
        },
        outboundService: () => {
          throw Error("Unexpected outbound request");
        },
      },
    ],
  });
}

const mf = new Miniflare(options(candidate, "frozen", "writer"));
async function request(path, { body, status = 200, admin = false } = {}) {
  const response = await mf.dispatchFetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    redirect: "manual",
    headers: {
      accept: "application/json",
      origin,
      ...(admin ? { authorization: "Bearer " + key } : {}),
      "content-type": "application/json",
    },
    body: body instanceof Uint8Array ? body : JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, status, "Unexpected response from " + path.split("?")[0]);
  return text;
}
const manage = async (op, body = {}, status = 200) =>
  JSON.parse(await request("/internal/native/" + op, { admin: true, body, status }));

const address = "rehearsal@example.invalid";
const message = {
  finding: {
    id: "M-0123456789",
    kind: "error",
    paper: "1904.10695v1",
    paper_title: "Synthetic fixture",
    paper_says: "A",
    truth: "B",
    how_shown: "Fixture",
    checks: [{ kind: "rerun_calculation", detail: "Test only" }],
  },
  preparation: {
    latest_version: "1904.10695v1",
    known_search: { known: false },
    machine_check_shows_error: true,
  },
  recipients: [{ email: address, source: "local test only" }],
};
async function integrity() {
  const namespace = await mf.getDurableObjectNamespace("NATIVE_WRITER");
  // Miniflare invalidates RPC stubs when the bundle changes. Retain only scalar values.
  const {publication, archived, sha256} = await namespace.get(namespace.idFromName("atlas-native-science")).integrity();
  assert.match(sha256, /^[a-f0-9]{64}$/);
  const pin = row => row && {seq: row.seq, id: row.id};
  return {publication: pin(publication), archived: pin(archived), sha256};
}
class AssetMismatch extends Error {}
async function smoke(build, expected) {
  const { results } = JSON.parse(await request("/api/v1/questions"));
  assert.equal(results[0].revision, expected);
  const script = await request("/copy-task.mjs");
  if (script !== readFileSync(join(build.path, "assets/copy-task.mjs"), "utf8"))
    throw new AssetMismatch("Stale assistant script");
  const guide = await request("/assistants");
  assert.match(guide, /Copy (the )?task/);
  return digest(guide);
}
try {
  const DB = await mf.getD1Database("DB");
  const row = await DB.prepare("SELECT revision FROM revisions WHERE kind='question'").first();
  assert.ok(row?.revision, "Expected bundled optics question");
  let sent = 0;
  const sink = {
    CERTIFICATE_EMAIL_FROM: "sink@example.invalid",
    CLAIM_EMAIL: {
      async send() {
        sent++;
        return { messageId: "fixture" };
      },
    },
  };
  await open({ DB, AUTHOR_LETTERS: "on", ...sink }, message);
  assert.equal(sent, 1);
  const { stop_token } = await DB.prepare("SELECT stop_token FROM author_recipients").first();
  const stop = "/mail/stop?t=" + stop_token;
  await request(stop, { body: {}, status: 503 });
  await request("/internal/author-mail/open", { body: {}, status: 503 });
  assert.equal((await DB.prepare("SELECT count(*) AS n FROM mail_suppressions").first()).n, 0);
  await request("/internal/native/migrate", { body: {}, status: 403 });
  const migration = await manage("migrate");
  assert.equal(migration.rows.author_messages, 1);
  assert.equal(migration.rows.mail_suppressions, 0);
  await mf.setOptions(options(previous, "active", "writer"));
  const baseline = await smoke(previous, row.revision);
  console.log("Previous bundle reads the migrated question");
  await mf.setOptions(options(candidate, "active", "writer"));
  const page = await smoke(candidate, row.revision);
  const setup = await request("/assistants");
  assert.ok(setup.includes('href="/account/agents">Manage connections'));
  assert.ok(setup.includes("Leave both boxes unchecked for drafts"));
  assert.equal(await request("/guide.mjs"), readFileSync(join(candidate.path, "assets/guide.mjs"), "utf8"));
  await request("/internal/integrity", {status:403});
  const before = await integrity();
  await request(stop, { body: {} });
  const after = await integrity();
  assert.notEqual(before.sha256, after.sha256);
  assert.deepEqual(before.publication, after.publication);
  const backup = await manage("backup");
  assert.equal(backup.data.mail_suppressions[0].email, address);
  assert.equal(backup.data.author_threads[0].state, "stopped");
  await manage("restore", {}, 409);
  console.log("Candidate recorded an opt-out in the native writer");
  // Misroute static assets without rebuilding either release. Only a real mismatch
  // counts as the injected failure. Other failures must still fail CI.
  const stale = join(work, "stale");
  mkdirSync(stale);
  writeFileSync(join(stale, "copy-task.mjs"), "// wrong release");
  async function promote(assets) {
    try {
      await mf.setOptions(options(candidate, "active", "writer", assets));
      assert.equal(await smoke(candidate, row.revision), page);
    } catch (error) {
      await mf.setOptions(options(previous, "active", "writer"));
      assert.equal(await smoke(previous, row.revision), baseline);
      assert.match(await request(stop), /Stop email from Atlas/);
      console.log("Rolled back code and assets on the same writer");
      throw error;
    }
  }
  await assert.rejects(promote(stale), AssetMismatch);
  await promote();
  assert.equal(await sha(canonical(await manage("backup"))), await sha(canonical(backup)));
  console.log("Promoted the same candidate again, including the recorded opt-out");

  const copy = execFileSync(python, ["../tests/recover_fixture.py"], {
    input: JSON.stringify(backup),
    maxBuffer: 16 * 1024 * 1024,
  });
  const fingerprint = await sha(canonical(JSON.parse(copy)));
  assert.equal(fingerprint, await sha(canonical(backup)));
  await mf.setOptions(options(candidate, "frozen", "replacement"));
  const hash = digest(copy);
  await manage("restore", { digest: "0".repeat(64) }, 409);
  await manage("restore-copy/" + "0".repeat(64), copy, 409);
  const cut = copy.toString().replace(/"mail_suppressions":\[\n[^]*?\n\],?\n/, "");
  assert.notEqual(cut.length, copy.length);
  const incomplete = Buffer.from(cut);
  await manage("restore-copy/" + digest(incomplete), incomplete);
  await manage("restore", { digest: digest(incomplete) }, 409);
  await manage("restore-copy/" + hash, copy);
  const result = await manage("restore", { digest: hash });
  assert.equal(result.rows.mail_suppressions, 1);
  assert.deepEqual(await manage("restore", { digest: hash }), result, "a repeated restore only compares");
  await mf.setOptions(options(candidate, "active", "replacement"));
  assert.equal(await smoke(candidate, row.revision), page);
  assert.deepEqual(await integrity(), after);
  const recovered = await manage("backup");
  assert.equal(await sha(canonical(recovered)), fingerprint);

  // Exercise the send decision against exactly the recovered mail rows and a sink.
  const restored = await mf.getD1Database("RECOVERED");
  const tables = ["author_threads", "author_recipients", "author_messages", "mail_suppressions"];
  for (const table of tables) {
    const schema = recovered.schema.find((entry) => entry.type === "table" && entry.name === table);
    await restored.prepare(schema.sql).run();
    for (const record of recovered.data[table]) {
      const values = Object.values(record);
      await restored
        .prepare("INSERT INTO " + table + " VALUES (" + values.map(() => "?").join(",") + ")")
        .bind(...values)
        .run();
    }
  }
  const retry = { ...message, finding: { ...message.finding, id: "M-9999999999" } };
  await assert.rejects(open({ DB: restored, AUTHOR_LETTERS: "on", ...sink }, retry), /asked for no email/);
  assert.equal(sent, 1);
  console.log("Restored a fresh writer, confirmed matching contents and refused suppressed mail");
} finally {
  await mf.dispose();
}
