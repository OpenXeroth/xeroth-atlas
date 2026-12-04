import test from "node:test";
import assert from "node:assert/strict";
import {
  linkedReturn,
  proofReturns,
  validateFeed,
  syncReturns,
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
  validateFeed({ ...feed, rows: [{ ...row, papers: [], missions: [row.id] }] });
  assert.throws(() =>
    validateFeed({
      ...feed,
      rows: [{ ...row, papers: [], missions: ["unconfirmed"] }],
    }),
  );
  validateFeed(feed);
  validateFeed({
    ...feed,
    rows: [
      { ...row, previous_status: "Open", status_changed_at: row.changed_at },
    ],
  });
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
test("refuse private source fields and concurrent replacements", async () => {
  assert.throws(
    () => validateFeed({ ...feed, rows: [{ ...row, contact: "private" }] }),
    /Invalid public theorem/,
  );
  const { generateKeyPair, SignJWT } = await import("jose");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const token = await new SignJWT({}).setProtectedHeader({ alg: "RS256" }).setSubject("returns")
    .setIssuer("https://accounts.google.com").setAudience("https://atlas.xeroth.ai/internal/proof-returns")
    .setExpirationTime("5m").sign(privateKey);
  const req = new Request("https://atlas.xeroth.ai/internal/proof-returns", {
    method: "PUT",
    headers: { authorization: "Bearer " + token },
  });
  await assert.rejects(
    syncReturns(req, {
      RETURNS_GOOGLE_SUB: "returns",
      ARCHIVE: {
        get: async () => ({ customMetadata: { checked_at: feed.checked_at } }),
      },
    }, publicKey),
    /changed during refresh/,
  );
});

test("describe a newly proved target separately from a newly tracked one", async () => {
  const { compareReturns } = await import("./proof-returns.mjs");
  const next = {
    ...feed,
    rows: [
      { ...row, status: "Proved", submissions: [{ id: "accepted" }] },
      { ...row, id: "new" },
    ],
  };
  const changes = compareReturns(
    {
      ...feed,
      rows: [
        { ...row, status: "Open" },
        { ...row, id: "removed" },
      ],
    },
    next,
  );
  assert.deepEqual(
    changes.entries.map((e) => e.kind),
    ["theorem_updated", "tracking_started", "tracking_ended"],
  );
  assert.deepEqual(changes.entries[0].added_submissions, ["accepted"]);
  assert.equal(changes.entries[0].previous_status, "Open");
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
  validateFeed(batch);
  const environment = {
    ARCHIVE: { get: async () => ({ json: async () => batch }) },
  };
  const data = await proofReturns(
    environment,
    new URLSearchParams({ paper: "2406.06129" }),
  );
  assert.equal(data.total, 1);
  assert.deepEqual(data.results[0].sources, candidate.sources);
  assert.throws(() =>
    validateFeed({
      ...feed,
      rows: [
        { ...candidate, sources: [{ group: "fake", record: "../../private" }] },
      ],
    }),
  );
});

test("current catalogue matches both original identifiers and retains an absent historical target", async () => {
  const { catalogueReturn } = await import("./current-formal-index.mjs");
  const { gzipSync } = await import("node:zlib");
  const { createHash } = await import("node:crypto");
  const { returnPage } = await import("./proof-returns.mjs");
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
  const html=await returnPage({checked_at:row.changed_at,record:row,catalogue:missing},new URLSearchParams()).text();
  assert.match(html,/Absent from this export/);
  assert.match(html,/Proved/);
});
