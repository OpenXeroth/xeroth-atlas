import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyPassage, makePassage } from "./assets/source-checks/passage.mjs";
const H = (...buffers) => {
  const h = createHash("sha256");
  for (const b of buffers) h.update(b);
  return h.digest();
};
test("a crossing passage binds bytes, position, source and the final short block", async () => {
  const file = Buffer.from(
    "first 16 bytes! and a second line with π and a tail.",
  );
  const digest = H(file).toString("hex");
  let level = [];
  for (let i = 0; i < file.length; i += 16)
    level.push(H(Buffer.from([0]), file.subarray(i, i + 16)));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2)
      next.push(H(Buffer.from([1]), level[i], level[i + 1] || level[i]));
    level = next;
  }
  const registry = {
    [digest]: { size: file.length, root: level[0].toString("hex") },
  };
  const w = await makePassage(registry, file, "with π and a tail.");
  assert.deepEqual(await verifyPassage(registry, w), registry[digest]);
  for (const bad of [
    { ...w, offset: w.offset - 1 },
    { ...w, quote: "with π and a sail." },
    { ...w, file_sha256: "1".repeat(64) },
    { ...w, chunks: w.chunks.slice(1) },
  ])
    await assert.rejects(verifyPassage(registry, bad));
  await assert.rejects(makePassage(registry, file, "a"), /more than once/);
});

test("a signed ResNet passage binds the version, file identity and quotation", async () => {
  const {readFile} = await import("node:fs/promises");
  const {checkSourcePassage} = await import("./source-passage.mjs");
  const w=JSON.parse(await readFile(new URL("../tests/fixtures/publisher-resnet-passage.json",import.meta.url)));
  assert.equal((await checkSourcePassage(w)).paper,"1512.03385v1");
  const swapped=structuredClone(w);
  swapped.attestation.source.paper="1512.03385v2";
  swapped.attestation.source.source="https://arxiv.org/src/1512.03385v2";
  await assert.rejects(checkSourcePassage(swapped));
  await assert.rejects(checkSourcePassage({...w,offset:w.offset+1}));
});

test("the issuer refuses changed publisher bytes at the same version before signing", async () => {
  const {fetchPassage} = await import("./admit-paper.mjs");
  const input={paper:"1234.00001v1",quote:"A changed sentence."};
  const original=new TextEncoder().encode("\\documentclass{article}\nA changed sentence.\n");
  const store={
    async put(key,digest,options) {
      assert.equal(key,"source-admission/versions/1234.00001v1.sha256");
      assert.equal(digest,H(original).toString("hex"));
      assert.deepEqual(options.onlyIf,{etagDoesNotMatch:"*"});
      return null;
    },
    async get() {return new Response("0".repeat(64));}
  };
  await assert.rejects(fetchPassage({STAGING:store},input,async()=>new Response(original)),
    e=>e.status===409 && e.message.includes("archive has changed"));
});
