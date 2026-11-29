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
  const req = new Request("https://atlas.xeroth.ai/internal/proof-returns", {
    method: "PUT",
    headers: { authorization: "Bearer test" },
  });
  await assert.rejects(
    syncReturns(req, {
      PROOF_FEED_KEY: "test",
      ARCHIVE: {
        get: async () => ({ customMetadata: { checked_at: feed.checked_at } }),
      },
    }),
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
