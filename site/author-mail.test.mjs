import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {answer, open, receiveMail, state, stopRoute} from "./author-mail.mjs";
import {correspondence} from "./author-letters.mjs";

function envFor(extra = {}) {
  const db = new DatabaseSync(":memory:");
  const stmt = (query) => ({bind(...args) {
    const s = db.prepare(query);
    return {first: () => s.get(...args), all: () => ({results: s.all(...args)}), run: () => ({meta: s.run(...args)}), spec: [query, args]};
  }});
  const objects = new Map();
  const sent = [];
  return {
    db, sent, objects,
    DB: {prepare: (q) => stmt(q), batch: (list) => list.map((s) => s.run())},
    STAGING: {async put(k, v) { objects.set(k, v); }},
    CLAIM_EMAIL: {async send(m) { sent.push(m); return {messageId: "cf-" + sent.length}; }},
    CERTIFICATE_EMAIL_FROM: "atlas@notify.example", AUTHOR_LETTERS: "on",
    ...extra,
  };
}

const finding = {
  id: "M-0123456789", kind: "error", paper: "1807.03858v5", paper_title: "Algorithmic Framework", result: "Theorem 3.1",
  paper_says: "Reward never decreases.", truth: "The current policy must stay available.", how_shown: "Two policies with rewards 1 and 0.",
  consequences: "The guarantee holds once the policy is available.", severity: "main result", outcome: "condition", outcome_note: "The current policy stays available.",
  checks: [{kind: "two_ai_sessions", detail: "Both sessions agreed."}, {kind: "rerun_calculation", detail: "The rerun gives reward 0."}],
};
const prep = {latest_version: "1807.03858v5", known_search: {known: false, summary: "No erratum or comment found.", sources: []}, machine_check_shows_error: true};
const people = [{name: "Yuping Luo", email: "Luo@Example.edu", source: "the paper's LaTeX source on arXiv, file main.tex, line 12"}, {name: "Tengyu Ma", email: "ma@gmail.com", source: "the page https://example.edu/ma"}];

function raw(from, subject, body, extra = "") {
  const text = "From: " + from + "\r\nTo: atlas@notify.example\r\nSubject: " + subject + "\r\nMessage-ID: <x" + Math.random() + "@example.edu>\r\n" + extra + "\r\n" + body;
  return {from, to: "atlas@notify.example", raw: new Blob([text]).stream()};
}

test("the first email is written from the finding, says it is automated, and gives the address source and the way to stop", async () => {
  const env = envFor();
  const r = await open(env, {finding, preparation: prep, recipients: people});
  assert.deepEqual(r.sent_to, ["luo@example.edu", "ma@gmail.com"]);
  const m = env.sent[0];
  assert.match(m.subject, /^An error in Theorem 3\.1 of "Algorithmic Framework" \(arXiv 1807\.03858v5\) \[Atlas ref [0-9A-F]{6}\]$/);
  assert.match(m.text, /sent automatically by Atlas/);
  assert.match(m.text, /No person read it before it was sent/);
  assert.match(m.text, /The current policy must stay available/);
  assert.match(m.text, /What happens to the result\nA main result leaves out a condition that it needs\. Condition: The current policy stays available\.\n/);
  assert.match(m.text, /By a calculation: The rerun gives reward 0/);
  assert.match(m.text, /Atlas took each address from: luo@example\.edu, the paper's LaTeX source on arXiv, file main\.tex, line 12; ma@gmail\.com, the page https:\/\/example\.edu\/ma\./);
  assert.match(m.text, /single word stop/);
  assert.match(m.text, /company number 15994337/);
  assert.doesNotMatch(m.text, /contribute/, "a personal address among the recipients removes the invitation");
  assert.match(m.headers["List-Unsubscribe"], /\/mail\/stop\?t=[0-9a-f]{48}/);
  await assert.rejects(open(env, {finding, preparation: prep, recipients: people}), /already has a thread/);
});

test("nothing is sent without a machine check, the latest version, and a search that found it unreported, or after Atlas withdrew it", async () => {
  const env = envFor();
  await assert.rejects(open(env, {finding: {...finding, withdrawal: "Atlas read another definition."}, preparation: prep, recipients: people}), /withdrawn this finding/);
  await assert.rejects(open(env, {finding: {...finding, checks: [{kind: "two_ai_sessions", detail: "x"}]}, preparation: prep, recipients: people}), /machine check/);
  await assert.rejects(open(env, {finding, preparation: {...prep, latest_version: "1807.03858v6"}, recipients: people}), /latest arXiv version/);
  await assert.rejects(open(env, {finding, preparation: {...prep, known_search: {known: true}}, recipients: people}), /not already known/);
  await assert.rejects(open(env, {finding, preparation: {...prep, machine_check_shows_error: false}, recipients: people}), /machine check must have established/);
  assert.equal(env.sent.length, 0);
});

test("institutional recipients get the invitation; the daily limit and open threads hold", async () => {
  const env = envFor({AUTHOR_MAIL_DAILY: "2"});
  await open(env, {finding, preparation: prep, recipients: [people[0]]});
  assert.match(env.sent[0].text, /atlas\.xeroth\.ai\/contribute/);
  await assert.rejects(open(env, {finding: {...finding, id: "M-1111111111"}, preparation: prep, recipients: [people[0]]}), /already has an open thread/);
  await open(env, {finding: {...finding, id: "M-2222222222"}, preparation: prep, recipients: [{name: "B", email: "b@example.edu", source: "x"}]});
  await assert.rejects(open(env, {finding: {...finding, id: "M-3333333333"}, preparation: prep, recipients: [{name: "C", email: "c@example.edu", source: "x"}]}), /daily limit/);
});

test("a reply is matched to its thread, answered once by the reply agent, and stop ends all email to that address", async () => {
  const env = envFor();
  const {ref} = await open(env, {finding, preparation: prep, recipients: [people[0]]});
  await receiveMail(raw("luo@example.edu", "Re: An error [Atlas ref " + ref + "]", "I think the theorem assumes this implicitly."), env);
  let s = await state(env);
  assert.equal(s.threads[0].state, "replied");
  assert.equal(s.waiting.length, 1);
  await answer(env, {message: s.waiting[0], action: "reply", state: "disputed", model: "gemini-4-neon", body: "The printed statement does not include that assumption; section 3 states only the step size.", note: "Author says the assumption is implicit."});
  assert.equal(env.sent.length, 2);
  assert.match(env.sent[1].text, /reply agent \(gemini-4-neon\)/);
  assert.ok(env.sent[1].headers["In-Reply-To"]);
  await assert.rejects(answer(env, {message: s.waiting[0], action: "reply", state: "answered", model: "m", body: "Again and again and again."}), /already been handled/);
  s = await state(env);
  assert.equal(s.threads[0].state, "disputed");
  await receiveMail(raw("Luo@example.edu", "Re: An error [Atlas ref " + ref + "]", "stop\n\n> quoted"), env);
  s = await state(env);
  assert.deepEqual(s.suppressed, ["luo@example.edu"]);
  assert.equal(s.threads[0].state, "stopped");
  await assert.rejects(open(env, {finding: {...finding, id: "M-4444444444"}, preparation: prep, recipients: [people[0]]}), /asked for no email/);
});

test("automatic replies and unknown senders are stored but not queued for an answer; the stop link works", async () => {
  const env = envFor();
  await open(env, {finding, preparation: prep, recipients: [people[0]]});
  await receiveMail(raw("luo@example.edu", "Out of office", "Away until January.", "Auto-Submitted: auto-replied\r\n"), env);
  await receiveMail(raw("someone@else.org", "Hello", "Who are you?"), env);
  const s = await state(env);
  assert.equal(s.waiting.length, 0);
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM author_messages WHERE direction='in'").get().n, 2);
  assert.equal(env.objects.size, 2);
  const token = env.db.prepare("SELECT stop_token t FROM author_recipients").get().t;
  assert.equal((await stopRoute(new Request("https://atlas.example/mail/stop?t=" + token), env)).status, 200);
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM mail_suppressions").get().n, 0);
  await stopRoute(new Request("https://atlas.example/mail/stop?t=" + token, {method: "POST"}), env);
  assert.equal(env.db.prepare("SELECT email FROM mail_suppressions").get().email, "luo@example.edu");
});

test("no first letter goes out until the owner turns letters on", async () => {
  const env = envFor({AUTHOR_LETTERS: undefined});
  await assert.rejects(open(env, {finding, preparation: prep, recipients: people}), /turned off/);
  assert.deepEqual([env.sent.length, (await state(env)).letters], [0, false]);
});

test("a passage that two reviewers found ambiguous is put to its authors, in the words of the record and nobody else's", async () => {
  const env = envFor(), id = "urn:xeroth-atlas:investigation:00000000-0000-4000-8000-000000000001";
  const evidence = {passage: "for all sufficiently small n", first_reading: "n below a fixed bound", second_reading: "n below a bound that depends on x"};
  env.db.exec("CREATE TABLE publications(seq,archived);CREATE TABLE revisions(id,revision,kind,seq,body);INSERT INTO publications VALUES(1,1)");
  env.db.prepare("INSERT INTO revisions VALUES(?,'r','investigation',1,?)").run(id, JSON.stringify({content: {job: {paper: "2606.27014v2", result: "Theorem 2"}, gap: {reason: "ambiguous_source", evidence}}}));
  const [question] = (await state(env)).questions;
  assert.deepEqual(question, {id, revision: "r", paper: "2606.27014v2", result: "Theorem 2", ...evidence});
  const ask = {...question, paper_title: "Small cases"}, latest = {latest_version: "2606.27014v2"};
  await assert.rejects(open(env, {question: {...ask, second_reading: "something else"}, preparation: latest, recipients: people}), /two reviewers found ambiguous/);
  const {ref} = await open(env, {question: ask, preparation: latest, recipients: [people[0]]});
  assert.match(env.sent[0].subject, /^A question about Theorem 2 of "Small cases"/);
  for (const part of ["The passage\nfor all sufficiently small n", "First reading\nn below a fixed bound", "Which of the two did you mean, or is it neither?", "/records/" + encodeURIComponent(id) + "/revisions/r"]) assert.ok(env.sent[0].text.includes(part), part);
  assert.deepEqual((await state(env)).questions, []);
  await receiveMail(raw("luo@example.edu", "Re: A question [Atlas ref " + ref + "]", "The second reading.\r\npublish\r\nY. Luo, luo@example.edu\r\n\r\nOn Friday, Atlas wrote:\r\n> The passage"), env);
  const {told, reply} = (await correspondence(env)).get(id);
  assert.match(told, /^Yes, on \d+ \w+ \d{4}\. They replied on \d+ \w+ \d{4}\.$/);
  assert.equal(reply, "The second reading.\nY. Luo,");
});

test("the record says whether the authors agree, and shows their words only when they ask for it", async () => {
  const env = envFor(), {ref} = await open(env, {finding, preparation: prep, recipients: [people[0]]});
  const say = async (text) => { await receiveMail(raw("luo@example.edu", "Re: An error [Atlas ref " + ref + "]", text), env); return (await correspondence(env)).get(finding.id); };
  assert.match((await correspondence(env)).get(finding.id).told, /They have not replied\.$/);
  assert.equal((await say("The assumption is stated in Section 2.")).reply, undefined);
  await answer(env, {message: (await state(env)).waiting[0], action: "no_reply", state: "disputed", model: "m"});
  assert.match((await correspondence(env)).get(finding.id).told, /They replied on .* and disagree\.$/);
  assert.equal((await say("Section 2 states it.\nPublish.")).reply, "Section 2 states it.");
});
