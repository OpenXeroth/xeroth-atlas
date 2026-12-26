import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {admin, logMail, receiveFeed} from "./admin.mjs";
import {sha} from "./record.mjs";

function envFor(db, extra = {}) {
  const stmt = (query) => ({bind(...args) {
    const s = db.prepare(query);
    return {first: () => s.get(...args), all: () => ({results: s.all(...args)}), run: () => ({meta: s.run(...args)}), spec: [query, args]};
  }});
  const objects = new Map();
  const r2 = {
    async get(k) { const o = objects.get(k); return o && {text: async () => new TextDecoder().decode(o.body), arrayBuffer: async () => o.body, uploaded: o.uploaded}; },
    async put(k, v) { objects.set(k, {body: new Uint8Array(v), uploaded: new Date()}); },
    async list({prefix = ""}) { return {objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({key, size: objects.get(key).body.length, uploaded: objects.get(key).uploaded})), delimitedPrefixes: [], truncated: false}; },
  };
  return {DB: {prepare: (q) => stmt(q), batch: (list) => list.map((s) => s.run())}, STAGING: r2, ARCHIVE: r2, ADMIN_ACCOUNTS: "owner", ...extra};
}

async function store() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,key_hash,disabled DEFAULT 0);
    INSERT INTO desk_accounts VALUES('owner','Graham Wallington','editor','k1',0),('res','Jackie Lighten','contributor','k2',0),('ref','A Referee','contributor','k3',0);
    CREATE TABLE account_passkeys(id TEXT PRIMARY KEY,owner,rp,label,public_key,counter,created,revoked);
    CREATE TABLE passkey_sessions(digest TEXT PRIMARY KEY,credential,created,expires);
    INSERT INTO account_passkeys VALUES('p1','owner','atlas.example','phone','key',0,1765800000,NULL),('p2','res','atlas.example','laptop','key',0,1765800000,NULL);
    CREATE TABLE heads(id PRIMARY KEY,revision);
    CREATE TABLE revisions(id,revision,kind,title,body,status,seq);
    CREATE TABLE drafts(id PRIMARY KEY,owner,contact,nonce,proposal,status,feedback DEFAULT '',publication);
    CREATE TABLE submission_checks_v2(draft,nonce,status,due,lease,interaction,verdict,report);
    CREATE TABLE referee_assignments(draft,revision,seat,reviewer,assigned_at,body,salt,commitment);
    CREATE TABLE mission_crew(account,mission,joined_at);`);
  const mission = {content: {field: "Statistics", mission: {milestones: [{id: "m1", title: "First step", task: "Compute the bound", done_when: "The bound is shown", evidence: ["calculation"]}]}}};
  db.prepare("INSERT INTO heads VALUES('urn:q:1','r1')").run();
  db.prepare("INSERT INTO revisions VALUES('urn:q:1','r1','question','Bound on recall',?, ?,1)").run(JSON.stringify(mission), JSON.stringify({question_disposition: "available"}));
  const proposal = {title: "Recall bound worked out", mode: "investigation", milestone: {id: "m1", evidence_kind: "calculation"}, target: {id: "urn:q:1", revision: "r1"}, body: "The full argument text.", artifacts: [{purpose: "calculation", sha256: "a".repeat(64), bytes: 10}]};
  db.prepare("INSERT INTO drafts VALUES('d1','res','jackie@example.invalid','n1',?,'received','Please add the derivation.',NULL)").run(JSON.stringify(proposal));
  db.prepare("INSERT INTO submission_checks_v2 VALUES('d1','n1','completed',1765900000,NULL,'int-1','supported','The calculation reproduces the printed bound.')").run();
  db.prepare("INSERT INTO referee_assignments VALUES('d1','n1',0,'ref','2026-12-15T10:00:00Z',?, 's', 'c')").run(JSON.stringify({verdict: "accept", reason: "Rerun matches."}));
  db.prepare("INSERT INTO mission_crew VALUES('res','urn:q:1','2026-12-14T09:00:00Z')").run();
  const token = "b".repeat(64), other = "c".repeat(64);
  db.prepare("INSERT INTO passkey_sessions VALUES(?,'p1',unixepoch(),unixepoch()+8000)").run(await sha(token));
  db.prepare("INSERT INTO passkey_sessions VALUES(?,'p2',unixepoch(),unixepoch()+8000)").run(await sha(other));
  return {db, token, other};
}
const get = (env, path, token) => admin(new Request("https://atlas.example" + path, {headers: token ? {cookie: "__Host-atlas_session=" + token} : {}}), env);

test("only the owner, signed in with a passkey, can open the admin section", async () => {
  const {db, token, other} = await store();
  const env = envFor(db);
  assert.equal((await get(env, "/admin")).status, 401);
  await assert.rejects(get(env, "/admin", other), /owner only/);
  await assert.rejects(get(envFor(db, {ADMIN_ACCOUNTS: ""}), "/admin", token), /owner only/);
  assert.equal((await get(env, "/admin", token)).status, 200);
});

test("every admin page shows the stored detail, and a missing table is reported rather than hidden", async () => {
  const {db, token} = await store();
  const env = envFor(db);
  const page = async (p) => { const r = await get(env, p, token); assert.equal(r.status, 200, p); return r.text(); };
  assert.match(await page("/admin/researchers"), /Jackie Lighten/);
  const person = await page("/admin/researchers/res");
  assert.match(person, /Recall bound worked out/);
  assert.match(person, /laptop/);
  const sub = await page("/admin/submissions/d1");
  assert.match(sub, /The calculation reproduces the printed bound/);
  assert.match(sub, /Rerun matches/);
  assert.match(sub, /The full argument text/);
  assert.match(sub, /Please add the derivation/);
  assert.match(await page("/admin/missions"), /m1: submitted, in review/);
  assert.match(await page("/admin/missions/urn%3Aq%3A1"), /Compute the bound/);
  const mail = await page("/admin/correspondence");
  assert.match(mail, /Check report \(supported\)/);
  assert.match(mail, /Referee verdict/);
  assert.match(await page("/admin/reviews"), /A Referee/);
  assert.match(await page("/admin/certificates"), /not set: certificates are off/);
  assert.match(await page("/admin/agents"), /has not been collected yet/);
  await env.STAGING.put("admin/feed/gcs/aether-xeroth-atlas-merlin/merlin/current.json", new TextEncoder().encode(JSON.stringify({ledger: [
    {id: "M-1", kind: "error", severity: "main result", outcome: "fails", headline: "One"},
    {id: "M-2", kind: "error", severity: "main result", outcome: "fails", headline: "Two", withdrawal: "Atlas misread it."}]})));
  const findings = await page("/admin/findings");
  assert.match(findings, /A main result fails<\/td><td[^>]*>One/);
  assert.match(findings, /Withdrawn\. Atlas misread it\.<\/td><td[^>]*>Two/);
  assert.match(await page("/admin/data"), /drafts/);
  assert.match(await page("/admin/data/table/drafts"), /jackie@example.invalid/);
  assert.match(await page("/admin"), /Submissions received, not yet decided/);
  db.exec("DROP TABLE submission_checks_v2");
  assert.match(await page("/admin/submissions/d1"), /Submission id/);
});

test("the feed accepts only the feed job's own identity, and an email sent is logged and shown", async () => {
  const {db, token} = await store();
  const env = envFor(db, {ADMIN_FEED_SUBJECT: "123"});
  await assert.rejects(receiveFeed(new Request("https://atlas.example/internal/admin-feed/runs.json", {method: "POST", body: "{}"}), env, "runs.json"), /Job identity required/);
  await logMail(env, "atlas@notify.example", "graham@example.invalid", "Claim held for review", "A name matched the sanctions list.");
  const mail = await (await get(env, "/admin/correspondence", token)).text();
  assert.match(mail, /Claim held for review/);
  assert.match(mail, /A name matched the sanctions list/);
});

test("connector logs store only fixed tool names and hide historical argument text", async () => {
  const {db, token} = await store();
  const env = envFor(db);
  const {logConnector} = await import("./admin.mjs");
  await logConnector(env, {id: "res"}, new Request("https://atlas.example/mcp", {method: "POST", body: JSON.stringify({jsonrpc: "2.0", id: 1, method: "tools/call", params: {name: "get_task", arguments: {mission: "private-task-canary", milestone: "m1"}}})}));
  await logConnector(env, {id: "res"}, new Request("https://atlas.example/mcp", {method: "POST", body: JSON.stringify({jsonrpc: "2.0", id: 2, method: "tools/list"})}));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_connector_calls").get().n, 1);
  const pageText = await (await get(env, "/admin/researchers/res", token)).text();
  assert.match(pageText, /get_task/);
  assert.doesNotMatch(pageText, /private-task-canary/);
  await logConnector(env, {id:"res"}, new Request("https://atlas.example/mcp",{method:"POST",body:JSON.stringify([{method:"tools/call",params:{name:"private-canary"}}])}));
  assert.deepEqual(db.prepare("SELECT tool,arguments FROM admin_connector_calls ORDER BY id").all().map(r=>[r.tool,r.arguments]),[["get_task",null],["other",null]]);
  db.exec("UPDATE admin_connector_calls SET arguments='private-canary'");
  assert.doesNotMatch(await (await get(env,"/admin/researchers/res",token)).text(),/private-canary/);
  assert.match(await (await get(env, "/admin/researchers", token)).text(), /other/);
});

test("xen1 can deliver its own state file with its key, and nothing else", async () => {
  const {db, token} = await store();
  const env = envFor(db, {ADMIN_XEN1_KEY: "k".repeat(64), ADMIN_FEED_SUBJECT: "123"});
  const post = (name, key) => receiveFeed(new Request("https://atlas.example/internal/admin-feed/" + name, {method: "POST", headers: {authorization: "Bearer " + key}, body: JSON.stringify({papers_summary: "70 read Anytime-valid inference", leases: [], status_log: ["reader done 1912.06116"]})}), env, name);
  assert.equal((await post("xen1.json", "k".repeat(64))).status, 200);
  await assert.rejects(post("runs.json", "k".repeat(64)), /Job identity required/);
  await assert.rejects(post("xen1.json", "x".repeat(64)), /Job identity required/);
  const reader = await (await get(env, "/admin/agents/paper-reader", token)).text();
  assert.match(reader, /70 read Anytime-valid inference/);
  assert.match(reader, /reader done 1912.06116/);
});

test("the advice on a mission proposal is shown to the editor in the form the advice job stores it", async () => {
  const {db, token} = await store();
  const env = envFor(db);
  const bucket = "aether-xeroth-atlas-mission-advice", put = (name, value) => env.STAGING.put("admin/feed/" + name, new TextEncoder().encode(JSON.stringify(value)));
  const records = {
    "proposals/0123456789abcdef/d1/n1.json": {draft: "d1", revision: "n1", status: "advice_ready", interaction: "i1", evidence: {i1: {answer: "{}", search: []}},
      recommendation: {decision: "revise", assessment: "The operator is not defined.", inspected: "The pinned source", requests: ["Define the operator."], duplicate_of: null}},
    "proposals/0123456789abcdef/d2/n2.json": {draft: "d2", revision: "n2", status: "requires_attention", interaction: "i2", evidence: {i2: {answer: "not JSON"}},
      validation_error: "JSONDecodeError", validation_detail: "Expecting value"},
  };
  await put("gcs-index.json", {objects: Object.keys(records).map((name) => ({bucket, name, size: 1, updated: "2026-12-26T00:00:00Z"}))});
  for (const [name, value] of Object.entries(records)) await put("gcs/" + bucket + "/" + name, value);
  const shown = await (await get(env, "/admin/agents/atlas-mission-advice", token)).text();
  const [first, second] = shown.split("Its working state")[1].split("Its stored files")[0].split("<tbody>")[1].split("</tr>");
  for (const part of ["/admin/submissions/d1", "advice_ready", "revise", "The operator is not defined.", "Define the operator."]) assert.ok(first.includes(part), part);
  for (const part of ["/admin/submissions/d2", "requires_attention", "JSONDecodeError: Expecting value", "<td>none</td>"]) assert.ok(second.includes(part), part);
});

test("the scout's page says what the scout is working on, also while it revises a returned proposal", async () => {
  const {db, token} = await store();
  const env = envFor(db);
  const working = async (active) => {
    await env.STAGING.put("admin/feed/gcs/aether-xeroth-atlas-scout/scout/current.json", new TextEncoder().encode(JSON.stringify({active, designed: {}})));
    return (await (await get(env, "/admin/agents/atlas-hosted-scout", token)).text()).split("Working on")[1].split("Stage")[0];
  };
  assert.match(await working({kind: "unit", unit: "paper:2412.12095", stage: "review"}), /paper:2412\.12095/);
  assert.match(await working({kind: "revision", owner_draft: "d1", nonce: "n1"}), /a new version of its proposal <a href="\/admin\/submissions\/d1">d1/);
  assert.match(await working(undefined), /nothing/);
});

test("a one-time owner sign-in link, issued with the store operator key, signs the owner in once", async () => {
  const {db} = await store();
  const env = envFor(db, {STORE_ADMIN_KEY: "s".repeat(64)});
  const {ownerLink} = await import("./admin.mjs");
  const ask = (account, key) => ownerLink(new Request("https://atlas.example/internal/admin-sign-in", {method: "POST", headers: {authorization: "Bearer " + key}, body: JSON.stringify({account})}), env);
  await assert.rejects(ask("owner", "x".repeat(64)), /Storage operator required/);
  await assert.rejects(ask("res", "s".repeat(64)), /Only an owner account/);
  const {url} = await (await ask("owner", "s".repeat(64))).json();
  const opened = await admin(new Request(url), env);
  assert.equal(opened.status, 200);
  const cookie = opened.headers.get("set-cookie").split(";")[0];
  assert.equal((await admin(new Request("https://atlas.example/admin", {headers: {cookie}}), env)).status, 200);
  await assert.rejects(admin(new Request(url), env), /used or has expired/);
  const researcherKey = "r".repeat(64);
  db.prepare("UPDATE desk_accounts SET key_hash=? WHERE id='res'").run(await sha(researcherKey));
  await assert.rejects(admin(new Request("https://atlas.example/admin", {headers: {cookie: "atlas_key=" + "a".repeat(64)}}), env).then(async (r) => { if (r.status === 401) throw Error("not signed in"); }), /not signed in/);
});
