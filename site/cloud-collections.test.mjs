import { test } from "node:test";
import assert from "node:assert/strict";
import { cloud, storeCloud } from "./cloud-collections.mjs";
test("a versioned source inventory preserves current and historical generations", async () => {
  const objects = new Map(),
    env = {
      PROOF_FEED_KEY: "fixture",
      ARCHIVE: {
        get: async (k) =>
          objects.has(k)
            ? { json: async () => JSON.parse(objects.get(k)) }
            : null,
        put: async (k, v) => {
          objects.set(k, v);
        },
      },
    };
  const group = {
    bucket: "aether-xeroth-memory",
    prefix: "cards/sample",
    objects: 0,
    bytes: 0,
    noncurrent: 1,
    noncurrent_bytes: 238,
    updated: "2026-11-28T11:00:00Z",
    fingerprint: "d".repeat(64),
    references: [
      {
        name: "record.json",
        generation: "1234",
        crc32c: "AAAAAA==",
        bytes: 238,
        noncurrent: true,
      },
    ],
  };
  const req = () =>
    new Request("https://atlas.invalid/internal/cloud-collections", {
      method: "POST",
      headers: { authorization: "Bearer fixture" },
      body: JSON.stringify({ groups: [group] }),
    });
  const saved = await (await storeCloud(req(), env)).json();
  await storeCloud(req(), env);
  assert.equal(objects.size, 2);
  const result = await cloud(
    env,
    new URLSearchParams({
      snapshot: saved.snapshot,
      group: "aether-xeroth-memory/cards/sample",
    }),
  );
  assert.equal(result.objects, 0);
  assert.equal(result.noncurrent, 1);
  assert.equal(result.results[0].references[0].generation, "1234");
});
