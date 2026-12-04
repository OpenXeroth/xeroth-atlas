import test from "node:test";
import assert from "node:assert/strict";
import { exportedSubmissions } from "./exported-submissions.mjs";
import { sha } from "./record.mjs";

const snapshot = "1".repeat(40),
  path = "envs/1234567/Theorems/Thm_Example_x.lean";
const proof = "theorem solution : True := by\n  trivial\n";
const uid = (n) => "01234567-0123-4123-8123-01234567890" + n;
const solution = (n, name = "Example.x") =>
  new Response(
    "-- Prove2me | solution " +
      n +
      " for " +
      name +
      "\n-- status  : ACCEPTED   (prove)\n-- author  : Joël\n-- url     : https://prove2.me/submissions/" +
      uid(n) +
      "\n\n" +
      proof,
  );
test("a newer export returns credited proof bytes through public, numbered solution files", async () => {
  const paths = [];
  const result = await exportedSubmissions(
    snapshot,
    path,
    "Example.x",
    async (url) => {
      paths.push(new URL(url).pathname.split("/").at(-1));
      return paths.length <= 2
        ? solution(paths.length)
        : new Response(null, { status: 404 });
    },
  );
  assert.deepEqual(paths, [
    "Sol_Example_x.lean",
    "Sol_Example_x_2.lean",
    "Sol_Example_x_3.lean",
  ]);
  assert.equal(result.submission_count, 2);
  const second = result.returned_submissions[1];
  assert.equal(second.author, "Joël");
  assert.equal(second.solution_sha256, await sha(proof));
  assert.equal(second.id, uid(2));
  assert.ok(second.exported_file.includes(snapshot));
});
test("transport failures and mismatched proof identities cannot report a successful return", async () => {
  await assert.rejects(
    exportedSubmissions(
      snapshot,
      path,
      "Example.x",
      async () => new Response(null, { status: 503 }),
    ),
    /503/,
  );
  await assert.rejects(
    exportedSubmissions(snapshot, path, "Example.x", async () =>
      solution(1, "Other"),
    ),
    /mismatch/,
  );
});

test("latest export joins the header UUID and name in the selected Mathlib environment", async () => {
  const { exportedTheorem } = await import("./exported-submissions.mjs");
  const env = { dir: "1234567", mathlib_rev: "1234567" + "0".repeat(33) };
  const gen = { snapshot, generated_at: "2026-01-01T00:00:00Z" };
  const read = async (u) =>
    u.includes("/Theorems/")
      ? new Response(
          "-- name    : Example.x\n-- status  : Proved\n-- url     : https://prove2.me/theorems/" +
            uid(1) +
            "\n\nstatement",
        )
      : u.endsWith("_2.lean")
        ? new Response(null, { status: 404 })
        : solution(1);
  const row = await exportedTheorem(gen, env, "Example.x", uid(1), read);
  assert.equal(row.returned_submissions[0].solution_sha256, await sha(proof));
  assert.equal(
    await exportedTheorem(gen, env, "Example.x", uid(2), read),
    null,
  );
  assert.equal(await exportedTheorem(gen, env, "Example_x", null, read), null);
});

test("sharded exports preserve the submitted digest when imports were rewritten", async () => {
  const { exportedTheorem } = await import("./exported-submissions.mjs");
  const target = uid(1), submitted = "a".repeat(64), exported = await sha(proof);
  const dir="1234567", name="Example.x", root="envs/"+dir+"/";
  const statement=root+"Theorems/hex_01/hex_23/Thm_Example_x.lean";
  const file=root+"Solutions/hex_01/hex_23/Sol_Example_x_renamed.lean";
  const row=[name,dir,target,"Proved",statement,[[uid(2),submitted,exported,file,"ACCEPTED","prove","Joël"]]];
  const read=async u=>{
    if(u.endsWith(statement)) return new Response("-- name : Example.x\n-- status : Proved\n-- url : https://prove2.me/theorems/"+target+"\n\nstatement");
    assert.ok(u.endsWith(file)); return new Response((await solution(1).text()).replace(uid(1),uid(2)));
  };
  const args=[{snapshot},{dir,mathlib_rev:dir+"0".repeat(33)},name,target,read,row];
  const got=await exportedTheorem(...args);
  assert.equal(got.returned_submissions[0].solution_sha256,submitted);
  assert.equal(got.returned_submissions[0].exported_sha256,exported);
  row[5][0][2]="0".repeat(64);
  await assert.rejects(exportedTheorem(...args),/differs from export/);
});
