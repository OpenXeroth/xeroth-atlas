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
