import assert from "node:assert/strict";
import test from "node:test";
import { fisherExact, fisherCheck } from "./fisher.mjs";
test("tea tasting, probability-order ties, reported precision and fixed margins", () => {
  const t = [
    [3, 1],
    [1, 3],
  ];
  assert.deepEqual(fisherExact(t, "greater").p_exact, {
    numerator: "17",
    denominator: "70",
  });
  assert.deepEqual(fisherExact(t).p_exact, {
    numerator: "17",
    denominator: "35",
  });
  assert.equal(fisherExact(t, "greater", "0.243").report.compatible, true);
  assert.equal(fisherExact(t, "greater", "0.242").report.compatible, false);
  const exact = [
    [1, 0],
    [0, 1],
  ];
  assert.equal(
    fisherExact(exact, "greater", "0.5", "<").report.compatible,
    false,
  );
  assert.equal(
    fisherExact(exact, "greater", "5e-1", "<=").report.compatible,
    true,
  );
  assert.equal(
    fisherExact([
      [0, 1],
      [0, 2],
    ]).possible_tables,
    1,
  );
  assert.throws(() =>
    fisherExact([
      [0, 0],
      [0, 0],
    ]),
  );
  assert.throws(() =>
    fisherExact([
      [2501, 0],
      [0, 0],
    ]),
  );
  assert.throws(() => fisherExact(t, "greater", "1.1"));
});
test("API returns an actionable response for a malformed table", async () => {
  const r = await fisherCheck(
    new Request("https://atlas.test/api/v1/checks/fisher-exact", {
      method: "POST",
      body: '{"table":[[1],[2]]}',
    }),
  );
  assert.equal(r.status, 422);
});
