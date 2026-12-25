import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { published } from "./collection.fixture.mjs";
import { raised, raisedApi, raisedPage, raisedQuestion } from "./raised-questions.mjs";

const asked = (s) => new URLSearchParams(s);

test("the map raises five kinds of question, and each one comes with what Atlas holds on it", async () => {
  const env = published(), list = await raised(env);
  assert.deepEqual(list.map((q) => [q.kind, q.question]), [
    ["open", "The authors of “A theory of planning” leave this open: Does the bound hold for a horizon without end?"],
    ["stands", "An error is reported in Theorem 4.1 of “A theory of planning”, and 2 recorded results rest on it. Which of them still hold?"],
    ["software", "An error is reported in Theorem 4.2 of “A theory of planning”. Has the printed rule reached the software that people use, and what does it change there?"],
    ["departure", "The recorded conditions of 1 result of “A theory of planning” ask for something known, measured or solved exactly. In practice that holds only nearly. How much error does a small departure cause?"],
    ["strongest", "An error is reported in Theorem 4.1 of “A theory of planning”. What is the strongest true version?"],
  ]);
  const named = new RegExp(/"question":\{"type":"string","pattern":"([^"]+)"/.exec(JSON.stringify(JSON.parse(await readFile(new URL("../schemas/record.json", import.meta.url)))))[1]);
  for (const q of list) assert.match(q.id, named, "the record of a mission can name it");
  const open = await raisedQuestion(env, "open:2606.27014v2:q001");
  assert.match(open.text, /^QUESTION: The authors of “A theory of planning” leave this open: Does the bound hold for a horizon without end\?\n\nWHERE THE AUTHORS ASK IT: Section 6, PDF p\. 9 of A theory of planning, arXiv 2606\.27014v2\nTHEIR WORDS: “Whether .* is open\.”\n\nLook first for a later paper that answers it\./);
  assert.deepEqual([open.papers, open.records, open.place, open.rests], [["2606.27014v2"], [["2606.27014", "claims/q001"]], "Section 6, PDF p. 9", undefined]);
  const stands = await raisedQuestion(env, "stands:M-1");
  for (const part of ["THE RESULT: Theorem 4.1 of A theory of planning, arXiv 2606.27014v2", "- c075, §4.1, Theorem 4.1, PDF p. 5: Regret is at most B.", "- M-1, Theorem 4.1 of 2606.27014v2", "Corrected statement: Add the dropped term.",
    "Theorem 4.2 of 2606.27014v2\n- c076, §4.1, Theorem 4.2: Regret over T steps.", "The paper says: “By Theorem 4.1 each step is bounded.”", "Theorem 7 of 2701.00001v1"]) assert.ok(stands.text.includes(part), "it holds: " + part);
  // The scout opens the claim files by these names.
  assert.deepEqual([stands.papers, stands.records], [["2606.27014v2", "2701.00001v1"], [["2606.27014", "claims/c075"], ["2606.27014", "claims/c076"], ["2701.00001", "claims/c001"]]]);
  const departure = await raisedQuestion(env, "departure:2606.27014v2:exact");
  assert.match(departure.text, /THE CONDITION: the recorded conditions ask for something known, measured or solved exactly\. A program found them by their words\. Check first that the paper needs it\.\n\nRESULTS THAT NEED IT\n\nTheorem 4\.1 \(3 recorded results rest on it\)\n[^]*Where the condition stands: One step\./);
  assert.match((await raisedQuestion(env, "strongest:2606.27014v2:Theorem-4.1")).text, /RESULTS THAT REST ON IT\n- Theorem 4\.2 of 2606\.27014v2: Regret over T steps\./);
  await assert.rejects(raisedQuestion(env, "stands:M-7"), { status: 404 });
});

test("the questions can be searched by subject and paper, on the page and as data", async () => {
  const env = published();
  assert.deepEqual([(await raisedApi(env, "", asked("kind=software"))).total, (await raisedApi(env, "", asked("q=planning"))).total, (await raisedApi(env, "", asked("q=radar"))).total, (await raisedApi(env, "", asked("paper=2606.27014"))).total], [1, 5, 0, 5]);
  await assert.rejects(raisedApi(env, "", asked("kind=other")), { status: 400 });
  // The scout reads a question again when the results or the reports it is about change.
  assert.deepEqual((await raisedApi(env, "", asked(""))).results.map((q) => [q.concerns, q.errors]), [[["Section 6, PDF p. 9 of 2606.27014v2"], []], [["Theorem 4.2 of 2606.27014v2", "Theorem 7 of 2701.00001v1"], ["M-1"]], [["Theorem 4.2 of 2606.27014v2"], ["M-2"]],
    [["Theorem 4.1 of 2606.27014v2"], []], [["Theorem 4.1 of 2606.27014v2"], ["M-1"]]]);
  const html = await (await raisedPage(env, "", asked(""))).text();
  for (const part of ["What do the authors leave open?", "Which results still hold?", "Has a wrong rule reached software?", "What does a small departure cost?", "What is the strongest true version?", 'href="/missions/questions/stands%3AM-1"']) assert.ok(html.includes(part), "the page shows: " + part);
  const one = await (await raisedPage(env, "stands:M-1", asked(""))).text();
  assert.match(one, /No mission works on this yet\. <a href="\/missions\/propose\?question=stands%3AM-1">Propose one<\/a>/);
});
