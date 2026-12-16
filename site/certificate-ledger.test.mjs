import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Interface, ZeroHash } from "ethers";
import { ledgerOperation } from "./certificate-ledger.mjs";
import { certificateRegister } from "./certificate-register.mjs";
import { prepareCertificates } from "./contribution-certificates.mjs";
import { publicAcceptance, releaseAcceptances } from "./acceptance-manifest.mjs";
import { sha, canonical } from "./record.mjs";

function fixture() {
  const db = new DatabaseSync(":memory:");
  const archive = new Map();
  const contract = "0x0000000000000000000000000000000000000001";
  const signer = "0x0000000000000000000000000000000000000002";
  const env = {
    PREVIEW_KEY: "test",
    CERTIFICATE_CHAIN_ID: "84532",
    CERTIFICATE_CONTRACT: contract,
    CERTIFICATE_RECORDER_ADDRESS: signer,
    ARCHIVE: {
      get: async (k) =>
        archive.has(k) ? { text: async () => archive.get(k) } : null,
    },
    DB: {
      prepare(query) {
        return {
          bind(...args) {
            const st = () => db.prepare(query);
            return {
              first: () => st().get(...args),
              all: () => ({ results: st().all(...args) }),
              run: () => ({
                results: st().all(...args),
                meta: { changes: db.prepare("SELECT changes() n").get().n },
              }),
            };
          },
        };
      },
      batch(stmts) {
        db.exec("BEGIN");
        try {
          const r = stmts.map((s) => s.run());
          db.exec("COMMIT");
          return r;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
    },
  };
  return { db, archive, contract, signer, env };
}

test("one reservation binds the archived approval, signer, calldata, event and final block", async () => {
  const { db, archive, contract, signer, env } = fixture();
  db.exec(
    "CREATE TABLE desk_accounts(id TEXT PRIMARY KEY);CREATE TABLE drafts(id TEXT PRIMARY KEY);CREATE TABLE revisions(id,revision,kind,body,seq);CREATE TABLE publications(id TEXT PRIMARY KEY,payload,seq,archived);INSERT INTO desk_accounts VALUES('author');INSERT INTO drafts VALUES('draft')",
  );
  await prepareCertificates(env);
  assert.equal(
    (await ledgerOperation(env, "recorder", "next", {})).status,
    "idle",
  );
  const contribution = "a".repeat(64),
    revision = "b".repeat(64),
    pub = "c".repeat(64);
  async function add(kind, id, content, seq=1) {
    const data = { id, kind, content };
    const r = { ...data, revision: await sha(canonical(data)) };
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(
      id,
      r.revision,
      kind,
      JSON.stringify(r),seq,
    );
    return r;
  }
  const result = await add("investigation", "r", {
    title: "Two intensities",
    body: "9/4",
    authors: [{ name: "Test" }],
    artifacts: [],
    sources: [],
    supersedes: [],
  });
  await add("review_decision", "d", {
    target: { id: "r", revision: result.revision },
    created_at: "2026-12-04",
    referee_round: {
      revision,
      verdict: "accept",
      commitments: ["d".repeat(64), "e".repeat(64)],
    },
  });
  db.prepare("INSERT INTO publications VALUES(?,?,1,1)").run(
    pub,
    JSON.stringify({ certificate_contributions: [contribution] }),
  );
  db.prepare(
    "INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)",
  ).run(
    contribution,
    "author",
    "draft",
    revision,
    "r",
    result.revision,
    pub,
    "Optics",
    "test",
  );
  const [receipt] = await releaseAcceptances(env, pub);
  const key = "certificates/sha256/" + receipt.digest + ".json";
  await assert.rejects(ledgerOperation(env, "recorder", "next", {}), {
    status: 503,
  });
  const manifestKey = "releases/"+pub+"/manifest.json";
  const event = {certificate_contributions:[contribution]};
  archive.set(manifestKey, JSON.stringify({release_id:pub, through_publication:1,event,
    acceptances:[{contribution,sha256:receipt.digest,path:key}]}));
  archive.set(key, "changed bytes");
  await assert.rejects(publicAcceptance(env, contribution), {status:503});
  archive.set(key, receipt.bytes);
  db.exec("UPDATE publications SET archived=0");
  await assert.rejects(publicAcceptance(env, contribution), {status:404});
  db.exec("UPDATE publications SET archived=1");
  assert.equal((await publicAcceptance(env, contribution)).bytes, receipt.bytes);
  const old="1".repeat(64), oldPub="2".repeat(64);
  const oldResult=await add("investigation","earlier",{...result.content,body:"Earlier accepted result"},0);
  await add("review_decision","earlier-decision",{
    target:{id:oldResult.id,revision:oldResult.revision},created_at:"2026-12-03",
    referee_round:{revision,verdict:"accept",commitments:["d".repeat(64),"e".repeat(64)]},
  },0);
  db.prepare("INSERT INTO drafts VALUES(?)").run("older");
  const oldEvent={certificate_contributions:[old]};
  db.prepare("INSERT INTO publications VALUES(?,?,0,1)").run(oldPub,JSON.stringify(oldEvent));
  db.prepare("INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)").run(
    old,"author","older",revision,oldResult.id,oldResult.revision,oldPub,"Optics","test");
  const [oldReceipt]=await releaseAcceptances(env,oldPub),oldPath="certificates/sha256/"+oldReceipt.digest+".json";
  archive.set(oldPath,oldReceipt.bytes);
  archive.set("releases/"+oldPub+"/manifest.json",JSON.stringify({release_id:oldPub,through_publication:0,event:oldEvent,
    acceptances:[{contribution:old,sha256:oldReceipt.digest,path:oldPath}]}));
  db.prepare(`INSERT INTO certificate_claims(id,contribution,account,manifest,origin,chain,contract,wallet,terms_hash,
    legal_name,residence,deadline,status) VALUES('claim',?,'author',?,'https://example.test',84532,?,?,?,'Fixture','GB',unixepoch()+3600,'ready_to_mint')`)
    .run(contribution,receipt.digest,contract,signer,revision);
  const jobs = await Promise.all(
    Array.from({ length: 3 }, () =>
      ledgerOperation(env, "recorder", "next", {}),
    ),
  );
  assert.equal(new Set(jobs.map((j) => j.job)).size, 1);
  assert.equal(jobs[0].contribution,contribution);
  const job = jobs[0].job,
    hash = "0x" + "4".repeat(64),
    blockHash = "0x" + "5".repeat(64);
  assert.equal(
    (await ledgerOperation(env, "recorder", "deliver", { job, hash }))
      .authorized,
    true,
  );
  await assert.rejects(
    ledgerOperation(env, "recorder", "deliver", {
      job,
      hash: "0x" + "6".repeat(64),
    }),
    { status: 409 },
  );
  const abi = new Interface([
    "function record(bytes32,bytes32,bytes32)",
    "event Recorded(bytes32 indexed contribution,bytes32 indexed revision,bytes32 indexed previous)",
  ]);
  const args = ["0x" + contribution, "0x" + receipt.digest, ZeroHash];
  const calls = {
    eth_chainId: "0x14a34",
    eth_getTransactionReceipt: {
      transactionHash: hash,
      blockHash,
      blockNumber: "0x10",
      to: contract,
      status: "0x1",
      logs: [],
    },
    eth_getTransactionByHash: {
      hash,
      blockHash,
      to: contract,
      from: signer,
      value: "0x0",
      input: abi.encodeFunctionData("record", args),
    },
  };
  let tip = 15;
  const read = async (_url, method, params) =>
    method === "eth_getBlockByNumber"
      ? params[0] === "finalized"
        ? { number: tip }
        : { hash: blockHash }
      : calls[method];
  const finish = () =>
    ledgerOperation(
      env,
      "recorder",
      "complete",
      { job, hash, block: 16, block_hash: blockHash },
      read,
    );
  await assert.rejects(finish(), { status: 409 });
  tip = 16;
  await assert.rejects(finish(), { status: 409 });
  calls.eth_getTransactionReceipt.logs = [
    { address: contract, topics: abi.encodeFilterTopics("Recorded", args) },
  ];
  calls.eth_getTransactionByHash.from = contract;
  await assert.rejects(finish(), { status: 409 });
  calls.eth_getTransactionByHash.from = signer;
  assert.equal((await finish()).status, "confirmed");
  assert.equal((await finish()).status, "confirmed");
  const register = await (
    await certificateRegister(
      new Request("https://test/api/v1/certificates"),
      env,
    )
  ).json();
  assert.equal(register.results[0].recorded_transaction, hash);
  assert.deepEqual(register.results[0].research_credit, ["Test"]);
  assert.equal(JSON.stringify(register).includes(signer), false);
  assert.equal((await ledgerOperation(env,"recorder","next",{})).contribution,old);
  db.close();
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

test("a claimed contribution is recorded ahead of earlier unclaimed ones, even behind a job reserved before the claim, and then minted for that claim", async () => {
  const { db, archive, contract, signer, env } = fixture();
  db.exec(
    "CREATE TABLE desk_accounts(id TEXT PRIMARY KEY);CREATE TABLE drafts(id TEXT PRIMARY KEY);CREATE TABLE revisions(id,revision,kind,body,seq);CREATE TABLE publications(id TEXT PRIMARY KEY,payload,seq,archived);INSERT INTO desk_accounts VALUES('author')",
  );
  await prepareCertificates(env);
  const accepted = [];
  for (const seq of [1, 2, 3, 4]) {
    const contribution = String(seq).repeat(64),
      pub = String(seq + 4).repeat(64),
      id = "r" + seq;
    const data = { id, kind: "investigation", content: { title: "T" + seq, body: "b", authors: [{ name: "Test" }], artifacts: [], sources: [], supersedes: [] } };
    const record = { ...data, revision: await sha(canonical(data)) };
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(id, record.revision, "investigation", JSON.stringify(record), seq);
    const decision = { id: "d" + seq, kind: "review_decision", content: { target: { id, revision: record.revision }, created_at: "2026-12-04",
      referee_round: { revision: "b".repeat(64), verdict: "accept", commitments: ["d".repeat(64), "e".repeat(64)] } } };
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(decision.id, await sha(canonical(decision)), "review_decision",
      JSON.stringify({ ...decision, revision: await sha(canonical(decision)) }), seq);
    db.prepare("INSERT INTO drafts VALUES(?)").run("draft" + seq);
    const event = { certificate_contributions: [contribution] };
    db.prepare("INSERT INTO publications VALUES(?,?,?,1)").run(pub, JSON.stringify(event), seq);
    db.prepare("INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)").run(
      contribution, "author", "draft" + seq, "b".repeat(64), id, record.revision, pub, "Optics", "test");
    const [receipt] = await releaseAcceptances(env, pub);
    const path = "certificates/sha256/" + receipt.digest + ".json";
    archive.set(path, receipt.bytes);
    archive.set("releases/" + pub + "/manifest.json", JSON.stringify({ release_id: pub, through_publication: seq, event,
      acceptances: [{ contribution, sha256: receipt.digest, path }] }));
    accepted.push({ contribution, digest: receipt.digest });
  }
  const [first, , , claimed] = accepted;
  // The recorder is already holding an unclaimed job, reserved before anyone claimed.
  assert.equal((await ledgerOperation(env, "recorder", "next", {})).contribution, first.contribution);
  // Production values: the claim's chain and deadline reach the store as text from the signing request.
  db.prepare(`INSERT INTO certificate_claims(id,contribution,account,manifest,origin,chain,contract,wallet,terms_hash,
    legal_name,residence,deadline,status) VALUES('claim',?,'author',?,'https://example.test',?,?,?,?,'Fixture','GB',?,'ready_to_mint')`)
    .run(claimed.contribution, claimed.digest, "84532", contract, signer, "b".repeat(64), String(Math.floor(Date.now() / 1000) + 3600));
  const lease = await ledgerOperation(env, "recorder", "next", {});
  assert.equal(lease.contribution, claimed.contribution);
  const hash = "0x" + "4".repeat(64), blockHash = "0x" + "5".repeat(64);
  const abi = new Interface(["function record(bytes32,bytes32,bytes32)", "event Recorded(bytes32 indexed contribution,bytes32 indexed revision,bytes32 indexed previous)"]);
  const args = ["0x" + claimed.contribution, "0x" + claimed.digest, ZeroHash];
  assert.equal((await ledgerOperation(env, "recorder", "deliver", { job: lease.job, hash })).authorized, true);
  const calls = {
    eth_chainId: "0x14a34",
    eth_getTransactionReceipt: { transactionHash: hash, blockHash, blockNumber: "0x10", to: contract, status: "0x1",
      logs: [{ address: contract, topics: abi.encodeFilterTopics("Recorded", args) }] },
    eth_getTransactionByHash: { hash, blockHash, to: contract, from: signer, value: "0x0", input: abi.encodeFunctionData("record", args) },
  };
  const read = async (_url, method, params) =>
    method === "eth_getBlockByNumber" ? (params[0] === "finalized" ? { number: 16 } : { hash: blockHash }) : calls[method];
  assert.equal((await ledgerOperation(env, "recorder", "complete", { job: lease.job, hash, block: 16, block_hash: blockHash }, read)).status, "confirmed");
  const mint = await ledgerOperation(env, "relayer", "next", {});
  assert.equal(mint.contribution, claimed.contribution);
  assert.equal(mint.wallet, signer);
  assert.equal(db.prepare("SELECT claim FROM certificate_chain_jobs WHERE job=?").get(mint.job).claim, "claim");
  db.close();
});
