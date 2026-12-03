import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import {
  ContractFactory,
  JsonRpcProvider,
  Wallet,
  parseUnits,
} from "ethers";
import { Store } from "./finance/store.mjs";
import { compileToken, anniversaries } from "./finance/contract.mjs";
import {
  declare,
  eligibility,
  postTask,
  openTasks,
  take,
  withdraw,
  submit,
  approve,
  reject,
  settle,
  statement,
} from "./finance/payments.mjs";
import { parseSanctions } from "./finance/screening.mjs";

// The Durable Object's SQL interface over node:sqlite.
function sqlOver(db) {
  return {
    exec(sql, ...args) {
      if (!args.length && /;\s*\S/.test(sql.trim().replace(/;$/, ""))) {
        db.exec(sql);
        return { toArray: () => [] };
      }
      const rows = db.prepare(sql).all(...args);
      return { toArray: () => rows };
    },
  };
}
// The research database (D1) over node:sqlite.
function d1Over(db) {
  return {
    prepare(sql) {
      const bound = (args) => ({
        first: async () => db.prepare(sql).get(...args) ?? null,
        run: async () => db.prepare(sql).run(...args),
        all: async () => ({ results: db.prepare(sql).all(...args) }),
      });
      return { bind: (...args) => bound(args), ...bound([]) };
    },
  };
}
const REV = "a".repeat(64);
function fixture(extraEnv = {}) {
  const raw = new DatabaseSync(":memory:");
  const store = new Store(sqlOver(raw));
  const research = new DatabaseSync(":memory:");
  research.exec(`CREATE TABLE heads(id TEXT PRIMARY KEY, revision TEXT);
    CREATE TABLE drafts(id TEXT PRIMARY KEY, owner TEXT, nonce TEXT, status TEXT, publication TEXT, proposal TEXT);
    CREATE TABLE assessments(id TEXT PRIMARY KEY, draft TEXT, reviewer TEXT, proposal_sha TEXT, body TEXT);
    CREATE TABLE research_award_outbox(award TEXT PRIMARY KEY, beneficiary TEXT NOT NULL, units TEXT NOT NULL, role TEXT NOT NULL, revision TEXT NOT NULL, assessment TEXT NOT NULL, publication TEXT, delivered INTEGER NOT NULL DEFAULT 0);
    INSERT INTO heads VALUES('urn:record:1','${REV}');`);
  const screening = {
    source: "test",
    checked: Date.now(),
    digest: "list-1",
    generated: "01/12/2026",
    names: ["ivan petrov", "acme shipping company"],
  };
  const env = {
    DB: d1Over(research),
    STAGING: { get: async () => ({ json: async () => screening }) },
    SUPPORTED_COUNTRIES: "GB",
    ...extraEnv,
  };
  const atomic = (fn) => {
    raw.exec("BEGIN");
    try {
      const r = fn();
      raw.exec("COMMIT");
      return r;
    } catch (e) {
      raw.exec("ROLLBACK");
      throw e;
    }
  };
  const service = { db: store, env, atomic, kick() {}, research };
  return service;
}
const day = 86400000;
const terms = (over = {}) => ({
  deliverable: "An independent referee report on the pinned revision",
  standard: "Covers every claim with source locations",
  dispute: "Email research@xeroth.ai within 14 days",
  submitBy: Date.now() + 7 * day,
  reviewBy: Date.now() + 14 * day,
  payBy: Date.now() + 15 * day,
  ...over,
});
async function ready(s, owner, name = "Ada Lovelace") {
  await declare(s, owner, { legalName: name, residence: "GB", workCountries: ["GB"] });
  s.db.put("wallet", owner, { address: Wallet.createRandom().address });
}
function draft(s, id, owner, extra = {}) {
  const proposal = { target: { id: "urn:record:1", revision: REV }, ...extra.proposal };
  s.research
    .prepare("INSERT INTO drafts VALUES(?,?,?,?,?,?)")
    .run(id, owner, extra.nonce || "n-" + id, extra.status || "review", extra.publication || null, JSON.stringify(proposal));
}

test("the sanctions parser reads every name part and the non-Latin names", () => {
  const people = Array.from({ length: 1100 }, (_, i) => `<Name><Name1>Person</Name1><Name6>N${i}</Name6></Name>`).join("");
  const xml = `<Designations><DateGenerated>26/11/2026</DateGenerated><Designation><Names><Name><Name1>Ivan</Name1><Name2>S.</Name2><Name6>PETROV</Name6><NameType>Primary Name</NameType></Name></Names><NonLatinNames><NonLatinName><NameNonLatinScript>Иван Петров</NameNonLatinScript></NonLatinName></NonLatinNames></Designation>${people}</Designations>`;
  const list = parseSanctions(xml);
  assert.ok(list.names.includes("ivan s petrov"));
  assert.ok(list.names.includes("иван петров"));
  assert.equal(list.generated, "26/11/2026");
});

test("a declaration is screened and limited to supported countries", async () => {
  const s = fixture();
  await declare(s, "a", { legalName: "Ada Lovelace", residence: "GB", workCountries: ["GB"] });
  assert.equal(eligibility(s, "a"), null);
  await declare(s, "b", { legalName: "Ivan Alexeyevich Petrov", residence: "GB", workCountries: ["GB"] });
  assert.match(eligibility(s, "b"), /reviewed/);
  await declare(s, "c", { legalName: "Marie Curie", residence: "FR", workCountries: ["GB"] });
  assert.match(eligibility(s, "c"), /not yet available/);
  await declare(s, "d", { legalName: "Grace Hopper", residence: "GB", workCountries: ["GB", "US"] });
  assert.match(eligibility(s, "d"), /not yet available/);
  assert.match(eligibility(s, "e"), /declaration/);
});

test("a researcher takes a task once, within its places and on its current terms", async () => {
  const s = fixture({ XEROTH_TOKEN: Wallet.createRandom().address, PAYER_ADDRESS: Wallet.createRandom().address });
  const task = await postTask(s, { id: "review-paper-one", role: "referee", target: "urn:record:1", revision: REV, units: "500000000", places: 2, terms: terms() });
  await assert.rejects(take(s, "a", { task: task.id, termsHash: task.termsHash }), /declaration/);
  await declare(s, "a", { legalName: "Ada Lovelace", residence: "GB", workCountries: ["GB"] });
  await assert.rejects(take(s, "a", { task: task.id, termsHash: task.termsHash }), /wallet/);
  s.db.put("wallet", "a", { address: Wallet.createRandom().address });
  await assert.rejects(take(s, "a", { task: task.id, termsHash: "old" }), /terms changed/);
  const first = await take(s, "a", { task: task.id, termsHash: task.termsHash });
  assert.equal(first.status, "committing");
  assert.equal((await take(s, "a", { task: task.id, termsHash: task.termsHash })).id, first.id);
  await ready(s, "b", "Grace Hopper");
  await ready(s, "c", "Rosalind Franklin");
  await take(s, "b", { task: task.id, termsHash: task.termsHash });
  await assert.rejects(take(s, "c", { task: task.id, termsHash: task.termsHash }), /taken/);
  assert.equal(openTasks(s.db).length, 0);
  await assert.rejects(take(s, "b", { task: "missing", termsHash: "x" }), /not open/);
});

test("submission rules: own work for a milestone, someone else's for a referee, a supported work country", async () => {
  const s = fixture({ XEROTH_TOKEN: Wallet.createRandom().address, PAYER_ADDRESS: Wallet.createRandom().address });
  const ref = await postTask(s, { id: "referee-task-1", role: "referee", target: "urn:record:1", revision: REV, units: "100", terms: terms() });
  const ms = await postTask(s, { id: "milestone-task-1", role: "milestone", milestone: "m1", target: "urn:record:1", revision: REV, units: "100", terms: terms() });
  await ready(s, "a");
  const r = await take(s, "a", { task: ref.id, termsHash: ref.termsHash });
  const m = await take(s, "a", { task: ms.id, termsHash: ms.termsHash });
  for (const c of [r, m]) s.db.put("claim", c.id, { ...s.db.get("claim", c.id), status: "committed" });
  draft(s, "mine", "a");
  draft(s, "theirs", "b");
  await assert.rejects(submit(s, "a", { claim: r.id, draft: "mine", workCountry: "GB" }), /someone else's/);
  await assert.rejects(submit(s, "a", { claim: m.id, draft: "theirs", workCountry: "GB" }), /your own work/);
  await assert.rejects(submit(s, "a", { claim: m.id, draft: "mine", workCountry: "US" }), /not yet available/);
  assert.equal((await submit(s, "a", { claim: m.id, draft: "mine", workCountry: "GB" })).status, "submitted");
  assert.equal((await submit(s, "a", { claim: r.id, draft: "theirs", workCountry: "GB" })).status, "submitted");
  await assert.rejects(submit(s, "a", { claim: m.id, draft: "mine", workCountry: "GB" }), /committed/);
});

test("approval needs an independent assessment of the submitted revision and is delivered once", async () => {
  const s = fixture({ XEROTH_TOKEN: Wallet.createRandom().address, PAYER_ADDRESS: Wallet.createRandom().address });
  const t = await postTask(s, { id: "milestone-task-2", role: "milestone", milestone: "m2", target: "urn:record:1", revision: REV, units: "700", terms: terms() });
  await ready(s, "a");
  const c = await take(s, "a", { task: t.id, termsHash: t.termsHash });
  s.db.put("claim", c.id, { ...s.db.get("claim", c.id), status: "committed" });
  draft(s, "work", "a", { status: "accepted", publication: "pub-1", proposal: { milestone: "m2" } });
  await submit(s, "a", { claim: c.id, draft: "work", workCountry: "GB" });
  s.research.prepare("INSERT INTO assessments VALUES(?,?,?,?,?)").run("self", "work", "a", "n-work", JSON.stringify({ basis: "self" }));
  await assert.rejects(approve(s, { claim: c.id }), /Independent assessment/);
  s.research.prepare("INSERT INTO assessments VALUES(?,?,?,?,?)").run("ind", "work", "z", "n-work", JSON.stringify({ basis: "independent" }));
  const approved = await approve(s, { claim: c.id });
  assert.equal(approved.status, "approved");
  assert.equal((await approve(s, { claim: c.id })).status, "approved");
  const row = s.research.prepare("SELECT * FROM research_award_outbox").all();
  assert.equal(row.length, 1);
  assert.equal(row[0].delivered, 1);
  assert.equal(row[0].units, "700");
});

test("a rejected or given-up task releases its commitment and reopens its place", async () => {
  const s = fixture({ XEROTH_TOKEN: Wallet.createRandom().address, PAYER_ADDRESS: Wallet.createRandom().address });
  const t = await postTask(s, { id: "milestone-task-3", role: "milestone", milestone: "m3", target: "urn:record:1", revision: REV, units: "1", terms: terms() });
  await ready(s, "a");
  const c = await take(s, "a", { task: t.id, termsHash: t.termsHash });
  assert.throws(() => withdraw(s, "a", { claim: c.id }), /no longer/);
  s.db.put("claim", c.id, { ...s.db.get("claim", c.id), status: "committed" });
  assert.equal(withdraw(s, "a", { claim: c.id }).status, "cancelling");
  assert.equal(openTasks(s.db).length, 1);
  assert.throws(() => reject(s, { claim: c.id, reason: "Did not meet the standard" }), /Nothing submitted/);
});

// ----- settlement against a local chain -----

const require = createRequire(import.meta.url);
const anvilBin = path.join(
  path.dirname(require.resolve("@foundry-rs/anvil/package.json")),
  "bin.mjs",
);
const OWNER_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const PAYER_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

test("settlement commits on take-on, pays accepted work once to the current wallet, and survives a lost broadcast", async () => {
  const node = spawn(anvilBin, ["--port", "18745", "--chain-id", "84532", "--silent"], {stdio: "ignore"});
  const url = "http://127.0.0.1:18745";
  const rpcp = new JsonRpcProvider(url, undefined, { cacheTimeout: -1 });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        await rpcp.getBlockNumber();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    const owner = new Wallet(OWNER_KEY, rpcp);
    const payer = new Wallet(PAYER_KEY);
    const build = compileToken();
    const t0 = (await rpcp.getBlock("latest")).timestamp;
    const c = await (await new ContractFactory(build.abi, build.bytecode, owner).deploy(
      "Xeroth", "tXEROTH", owner.address, 84532, anniversaries(t0 - 10, 6),
    )).waitForDeployment();
    await (await c.setPayer(payer.address)).wait();
    await (await c.authorise(parseUnits("1000", 8))).wait();
    const s = fixture({
      XEROTH_TOKEN: await c.getAddress(),
      PAYER_ADDRESS: payer.address,
      PAYER_KEY,
      CHAIN_RPC: url,
      CHAIN_ID: "84532",
    });
    const finalize = () => rpcp.send("anvil_mine", ["0x50"]);
    async function run() {
      for (let i = 0; i < 6; i++) {
        const again = await settle(s);
        await finalize();
        if (!again) break;
      }
    }
    const t = await postTask(s, { id: "milestone-chain-1", role: "milestone", milestone: "m", target: "urn:record:1", revision: REV, units: "250000000", terms: terms() });
    await ready(s, "a");
    const claim = await take(s, "a", { task: t.id, termsHash: t.termsHash });
    await run();
    let now = s.db.get("claim", claim.id);
    assert.equal(now.status, "committed");
    const [units, period, state] = await c.commitments(claim.id);
    assert.deepEqual([units, period, state], [250000000n, 0n, 1n]);
    assert.equal(await c.authorised(), parseUnits("1000", 8) - 250000000n);

    draft(s, "chain-work", "a", { status: "accepted", publication: "p", proposal: { milestone: "m" } });
    await submit(s, "a", { claim: claim.id, draft: "chain-work", workCountry: "GB" });
    s.research.prepare("INSERT INTO assessments VALUES(?,?,?,?,?)").run("ind2", "chain-work", "z", "n-chain-work", JSON.stringify({ basis: "independent" }));
    await approve(s, { claim: claim.id });
    // The researcher changes wallet before payment is sent: the new one is paid.
    const fresh = Wallet.createRandom().address;
    s.db.put("wallet", "a", { address: fresh });
    // The first broadcast response is lost.
    const realFetch = globalThis.fetch;
    let dropped = false;
    globalThis.fetch = async (u, init) => {
      if (!dropped && init?.body?.includes?.("eth_sendRawTransaction")) {
        dropped = true;
        throw Error("connection reset");
      }
      return realFetch(u, init);
    };
    try {
      await run();
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.ok(dropped);
    now = s.db.get("claim", claim.id);
    assert.equal(now.status, "paid");
    assert.equal(now.paidTo, fresh);
    assert.equal(await c.balanceOf(fresh), 250000000n);
    const [, , paidState] = await c.commitments(claim.id);
    assert.equal(paidState, 2n);
    assert.equal(statement(s.db, "a")[0].status, "paid");
    assert.equal(s.db.get("settlement", "current"), null);
    assert.equal(s.db.get("settlement", "halt"), null);
    // Nothing left to do: a further run signs nothing.
    const nonce = await rpcp.getTransactionCount(payer.address);
    await run();
    assert.equal(await rpcp.getTransactionCount(payer.address), nonce);
  } finally {
    rpcp.destroy();
    node.kill();
  }
});

test("a second batch is sent once the first is in a block, and statuses change only at finality", async () => {
  const node = spawn(anvilBin, ["--port", "18746", "--chain-id", "84532", "--silent"], {stdio: "ignore"});
  const url = "http://127.0.0.1:18746";
  const rpcp = new JsonRpcProvider(url, undefined, { cacheTimeout: -1 });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        await rpcp.getBlockNumber();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    const owner = new Wallet(OWNER_KEY, rpcp);
    const payer = new Wallet(PAYER_KEY);
    const build = compileToken();
    const t0 = (await rpcp.getBlock("latest")).timestamp;
    const c = await (await new ContractFactory(build.abi, build.bytecode, owner).deploy(
      "Xeroth", "tXEROTH", owner.address, 84532, anniversaries(t0 - 10, 6),
    )).waitForDeployment();
    await (await c.setPayer(payer.address)).wait();
    await (await c.authorise(parseUnits("1000", 8))).wait();
    const s = fixture({ XEROTH_TOKEN: await c.getAddress(), PAYER_ADDRESS: payer.address, PAYER_KEY, CHAIN_RPC: url, CHAIN_ID: "84532" });
    const t1 = await postTask(s, { id: "pipeline-task-1", role: "milestone", milestone: "m", target: "urn:record:1", revision: REV, units: "1", terms: terms() });
    const t2 = await postTask(s, { id: "pipeline-task-2", role: "milestone", milestone: "m", target: "urn:record:1", revision: REV, units: "2", terms: terms() });
    await ready(s, "a");
    await ready(s, "b", "Grace Hopper");
    const a = await take(s, "a", { task: t1.id, termsHash: t1.termsHash });
    await settle(s);
    const first = s.db.get("settlement", "current").hash;
    await rpcp.send("anvil_mine", ["0x1"]);
    const b = await take(s, "b", { task: t2.id, termsHash: t2.termsHash });
    await settle(s);
    const second = s.db.get("settlement", "current")?.hash;
    assert.ok(second && second !== first, "second batch sent while the first awaits finality");
    assert.ok(s.db.get("settlement-mined", first));
    assert.equal(s.db.get("claim", a.id).status, "committing");
    assert.equal(s.db.get("claim", b.id).status, "committing");
    await rpcp.send("anvil_mine", ["0x50"]);
    await settle(s);
    await settle(s);
    assert.equal(s.db.get("claim", a.id).status, "committed");
    assert.equal(s.db.get("claim", b.id).status, "committed");
    assert.equal(s.db.all("settlement-mined").length, 0);
    assert.equal(await rpcp.getTransactionCount(payer.address), 2);
  } finally {
    rpcp.destroy();
    node.kill();
  }
});

test("transient node errors retry a read and rejected contract calls stop", async (t) => {
  const { rpc } = await import("./finance/chain.mjs");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 503 });
    return Response.json(
      calls === 2
        ? { result: "0x14a34" }
        : { error: { code: 3, message: "reverted" } },
    );
  });
  assert.equal(await rpc("https://rpc.invalid", "eth_chainId", []), "0x14a34");
  await assert.rejects(
    rpc("https://rpc.invalid", "eth_call", []),
    /rejected eth_call/,
  );
  assert.equal(calls, 3);
});

test("wallet handoff requires separate address proof and fresh owner confirmation", async () => {
  const { walletPair } = await import("./finance/wallet-pair.mjs");
  const { newSession } = await import("./finance/owner.mjs");
  const s = fixture();
  const db = s.db;
  const service = { db, atomic: s.atomic, env: {}, activeAccount: async () => {} };
  const owner = newSession(db, "user", "reader", "passkey"),
    stranger = newSession(db, "other", "other", "passkey");
  const call = (route, b, session = owner, digest = "user") =>
    walletPair(
      service,
      route,
      new Request("https://atlas.example/account", {
        method: route === "status" ? "GET" : "POST",
      }),
      b,
      session,
      digest,
    );
  const first = await call("start", {}),
    { id } = await call("start", {});
  const wallet = Wallet.createRandom(),
    address = wallet.address;
  await assert.rejects(
    call("challenge", { id: first.id, address }, null, null),
    /expired/,
  );
  assert.equal(await call("status", {}, stranger, "other"), null);
  await assert.rejects(call("confirm", { id, address }), /signed address/);
  const { message } = await call("challenge", { id, address }, null, null);
  assert.match(message, /Chain ID: 84532/);
  await call(
    "prove",
    { id, signature: await wallet.signMessage(message) },
    null,
    null,
  );
  const signedPair = db.get("wallet-pair", id);
  db.put("wallet-pair", id, { ...signedPair, expires: Date.now() - 1000 });
  await assert.rejects(
    call("challenge", { id, address }, null, null),
    /expired/,
  );
  assert.equal(db.get("wallet", "reader"), null);
  assert.equal((await call("status", {})).address, address);
  await assert.rejects(
    call("confirm", { id, address }, stranger, "other"),
    /new wallet connection/,
  );
  const google = newSession(db, "google", "reader", "google");
  await assert.rejects(
    call("confirm", { id, address }, google, "google"),
    /passkey/,
  );
  await assert.rejects(
    call("confirm", { id, address: Wallet.createRandom().address }),
    /signed address/,
  );
  const saved = await call("confirm", { id, address });
  assert.equal(saved.address, address);
  await assert.rejects(
    call("confirm", { id, address }),
    /new wallet connection/,
  );
  const second = await call("start", {});
  await call("cancel", second);
  await assert.rejects(
    call("challenge", { id: second.id, address }, null, null),
    /expired/,
  );
});

test("address proof renews missing mobile permission and signs for the newly shared address without switching networks", async () => {
  const { proveDestination } = await import("./assets/sepolia-wallet.mjs");
  const addresses = ["0x" + "1".repeat(40), "0x" + "2".repeat(40)];
  let i = 0;
  const selected = [];
  const wallet = {
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts") return [addresses[i]];
      if (method === "wallet_requestPermissions") {
        assert.deepEqual(params, [{ eth_accounts: {} }]);
        i++;
        return [];
      }
      assert.equal(method, "personal_sign");
      assert.equal(params[1], addresses[i]);
      if (!i)
        throw Error("Invalid parameters: must provide an Ethereum address.");
      assert.equal(
        Buffer.from(params[0].slice(2), "hex").toString(),
        addresses[1],
      );
      return "signed";
    },
  };
  const result = await proveDestination(wallet, async (address) => {
    selected.push(address);
    return { message: address };
  });
  assert.deepEqual(selected, addresses);
  assert.deepEqual(result, { address: addresses[1], signature: "signed" });
});
