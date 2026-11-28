import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { corpus, corpusPage, aetherRecord, syncCorpus } from "./aether.mjs";
import { sha } from "./record.mjs";

async function fixture() {
  const objects = new Map();
  const env = {
    PROOF_FEED_KEY: "test",
    ARCHIVE: {
      head: async (k) => objects.get(k),
      get: async (k) => {
        const o = objects.get(k);
        return o && { ...o, body: new Response(o.bytes).body };
      },
      put: async (k, bytes, opts) => {
        const old = objects.get(k);
        if (old && opts.onlyIf.etagDoesNotMatch === "*") return null;
        if (opts.onlyIf.etagMatches && old?.etag !== opts.onlyIf.etagMatches)
          return null;
        const o = {
          bytes,
          etag: await sha(bytes),
          customMetadata: opts.customMetadata,
        };
        objects.set(k, o);
        return o;
      },
    },
  };
  async function put(path, b, base = "") {
    return syncCorpus(
      new Request("https://atlas.test/internal/aether/" + path, {
        method: "PUT",
        headers: { authorization: "Bearer test", "x-atlas-base": base },
        body: b,
      }),
      env,
      path,
    );
  }
  const keys = [];
  async function pack(data) {
    const bytes = gzipSync(JSON.stringify(data));
    const hash = await sha(bytes);
    keys.push(hash);
    await put("objects/" + hash, bytes);
    return hash;
  }
  const key = "claims/c003",
    suffix = (await sha(key)).slice(0, 8);
  const row = {
    key,
    suffix,
    path: "aether2/records/1234.56789/claims/c003.txt",
    kind: "claim",
    blob: "b".repeat(40),
    title: "Equal intensity",
    fields: {
      withdrawal: "superseded by claims/c004",
      statement: "Mean intensity is insufficient.",
    },
  };
  const group = {
    slug: "1234.56789",
    identity: (await sha("1234.56789")).slice(0, 24),
    title: "Optics",
    family: "Papers",
    counts: { claim: 1 },
    count: 1,
    withdrawn: 1,
    parts: [[suffix, await pack([row]), 1]],
  };
  const index = {
    [(await sha("intensity")).slice(0, 2)]: await pack({ intensity: [0] }),
  };
  const manifest = {
    version: 1,
    groups: [group],
    commit: "a".repeat(40),
    archive: "c".repeat(40),
    exporter: "d".repeat(64),
    counts: { claims_files: 1, results_files: 1 },
    index,
  };
  const snapshot = await pack(manifest);
  const head = JSON.stringify({
    snapshot,
    exporter: manifest.exporter,
    commit: manifest.commit,
    objects: keys,
  });
  await put("head", head);
  return { env, snapshot, put, head };
}
test("word search, paper record, native citation and historical snapshot agree", async () => {
  const { env, snapshot } = await fixture();
  const search = await corpus(env, new URLSearchParams({ q: "intensity" }));
  assert.equal(search.total, 1);
  const page = await corpus(
    env,
    new URLSearchParams({ kind: "claim", state: "withdrawn" }),
    "1234.56789",
  );
  const row = page.results[0];
  const result = await corpus(
    env,
    new URLSearchParams({ record: row.key, snapshot }),
    "1234.56789",
  );
  assert.match(result.record.fields.statement, /insufficient/);
  const imported = await aetherRecord(env, row.id, null, snapshot);
  assert.equal(imported.status.review, "superseded");
  assert.equal(
    (await aetherRecord(env, row.id, imported.record.revision)).record.revision,
    imported.record.revision,
  );
  assert.equal(await aetherRecord(env, row.id, "d".repeat(64)), null);
  assert.match(
    await (
      await corpusPage(
        env,
        new URLSearchParams({ record: row.key }),
        "1234.56789",
      )
    ).text(),
    /Contribute a finding/,
  );
});
test("stale refresh and incorrect content address cannot change the public head", async () => {
  const { env, put, head, snapshot } = await fixture();
  await assert.rejects(put("head", head), /changed during refresh/);
  await assert.rejects(put("objects/" + snapshot, "different"), /digest/);
  assert.equal((await corpus(env, new URLSearchParams())).snapshot, snapshot);
});
