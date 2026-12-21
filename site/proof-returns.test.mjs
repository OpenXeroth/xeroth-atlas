import test from "node:test";
import assert from "node:assert/strict";
import {
  linkedReturn,
  proofReturns,
} from "./proof-returns.mjs";
const row = {
  id: "8e898505-1866-44d1-b3f8-b861f9e70989",
  environment: "a".repeat(40),
  theorem: "Optics.gain",
  title: "Gain",
  status: "Proved",
  papers: [{ paper: "1904.10695v1", claims: ["c003"], result: "p001" }],
  submissions: [],
  changed_at: "2026-01-01T00:00:00Z",
  first_seen_at: "2026-01-01T00:00:00Z",
  submissions_checked_at: "2026-01-01T00:00:00Z",
};
const feed = {
  aether_commit: "f".repeat(40),
  checked_at: row.changed_at,
  rows: [row],
};
const env = { ARCHIVE: { get: async () => ({ json: async () => feed }) } };
test("public paper and theorem links require the exact environment", async () => {
  assert.equal(
    (await proofReturns(env, new URLSearchParams({ q: "1904.10695" }))).total,
    1,
  );
  assert.equal(
    await linkedReturn(env, {
      theorem_id: row.id,
      environment: { mathlib: "another environment" },
    }),
    null,
  );
  assert.equal(
    (
      await linkedReturn(env, {
        theorem_id: row.id,
        environment: { mathlib: row.environment },
      })
    ).status,
    "Proved",
  );
  await assert.rejects(
    proofReturns(env, new URLSearchParams({ snapshot: "stale" })),
    /refreshed/,
  );
});
test("Captain targets without a paper-map result remain discoverable at their retained source", async () => {
  const candidate = {
    ...row,
    papers: [],
    sources: [
      {
        group: "2406.06129",
        record: "lean-agent/captain/missions/a001/paper.txt",
      },
    ],
  };
  const batch = { ...feed, rows: [candidate] };
  const environment = {
    ARCHIVE: { get: async () => ({ json: async () => batch }) },
  };
  const data = await proofReturns(
    environment,
    new URLSearchParams({ paper: "2406.06129" }),
  );
  assert.equal(data.total, 1);
  assert.deepEqual(data.results[0].sources, candidate.sources);
});

test("current catalogue matches both original identifiers and retains an absent historical target", async () => {
  const { catalogueReturn } = await import("./current-formal-index.mjs");
  const { gzipSync } = await import("node:zlib");
  const { createHash } = await import("node:crypto");
  const snapshot="e".repeat(40), dir=row.environment.slice(0,7);
  const indexed=[row.theorem,dir,row.id,"Proved","envs/statement.lean",
    [["9c531e7b-8e0b-4b77-a70a-93c301ef1ff1","1".repeat(64),"2".repeat(64),"envs/solution.lean","ACCEPTED","proof","Contributor"]]];
  const bytes=gzipSync(JSON.stringify(indexed)), digest=createHash("sha256").update(bytes).digest("hex");
  const gen={snapshot,generated_at:row.changed_at,environments:[{dir,mathlib_rev:row.environment}]};
  const env={ARCHIVE:{async get(key){return key.endsWith(snapshot)?
    {json:async()=>({snapshot,parts:[digest],blocks:[[row.theorem,row.theorem,0,0,bytes.length,digest]]})}:
    {arrayBuffer:async()=>bytes};}}};
  const result=await catalogueReturn(env,gen,row);
  assert.equal(result.submissions[0].original_sha256,indexed[5][0][1]);
  assert.equal(result.submissions[0].exported_sha256,indexed[5][0][2]);
  const missing=await catalogueReturn(env,gen,{...row,id:"another-target"});
  assert.deepEqual(missing,{snapshot,matched:false});
  assert.equal((await catalogueReturn(env,gen,{...row,environment:"0".repeat(40)})).matched,false);
});

test("historical decisions keep their credit when originals are absent or temporarily inaccessible", async () => {
  const {proofPage} = await import("./proof-returns.mjs");
  const record = {...row, submissions:[{id:"s1", status:"ACCEPTED", author:"Ada"}]};
  const render = (fields) => proofPage({record,checked_at:row.changed_at,...fields},new URLSearchParams()).text();
  const absent = await render({source_files_status:"absent from licensed export"});
  const unknown = await render({source_files_status:"archive unavailable"});
  const present = await render({source_files:"/files"});
  for (const page of [absent, unknown, present]) {
    assert.match(page,/Ada · ACCEPTED/);
    assert.match(page,/does not show a fresh Lean replay/);
    assert.match(page,/proof-submissions\/s1/);
  }
  assert.match(absent,/licensed export omits this target/);
  assert.match(unknown,/could not check the archive/);
  assert.doesNotMatch(unknown,/omits this target/);
  for (const page of [absent, unknown]) assert.doesNotMatch(page,/original\.lean/);
  assert.match(present,/files\/submissions\/s1\/original\.lean/);
});
