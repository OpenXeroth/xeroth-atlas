import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { cloud, storeCloud } from "./cloud-collections.mjs";
test("a versioned source inventory preserves current and historical generations", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const sign = (subject) => new SignJWT({}).setProtectedHeader({ alg: "RS256" })
    .setSubject(subject).setIssuer("https://accounts.google.com")
    .setAudience("https://atlas.xeroth.ai/internal/cloud-collections").setExpirationTime("5m").sign(privateKey);
  const token = await sign("inventory");
  const objects = new Map(),
    env = {
      INVENTORY_GOOGLE_SUB: "inventory",
      ARCHIVE: {
        get: async (k) =>
          objects.has(k)
            ? { json: async () => JSON.parse(objects.get(k)) }
            : null,
        put: async (k, v) => {
          objects.set(k, v);
          return { etag: "stored" };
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
  const req = (previous = "", credential = token) =>
    new Request("https://atlas.invalid/internal/cloud-collections", {
      method: "POST",
      headers: { authorization: "Bearer " + credential, "x-atlas-previous-check": previous },
      body: JSON.stringify({ groups: [group] }),
    });
  const publish = (request) => storeCloud(request, env, publicKey);
  await assert.rejects(publish(req("", await sign("other-job"))), { status: 403 });
  const saved = await (await publish(req())).json();
  await assert.rejects(publish(req()), { status: 409 });
  await publish(req(saved.checked_at));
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
