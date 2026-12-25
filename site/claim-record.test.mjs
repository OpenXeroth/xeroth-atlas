import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { collection, paperPage, papersPage } from "./public.mjs";
import { searchAll, searchPage } from "./search.mjs";
import { syncCorpus } from "./aether.mjs";
import { outcome } from "./evidence.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const row = (key, kind, fields, more = {}) => ({ key, suffix: sha(key).slice(0, 8), kind, title: fields.statement || fields.headline || key, fields, ...more });
// A paper with a false theorem, its correction, a table of two values and a claim that rests on the theorem.
function published(change = {}) {
  const objects = new Map(), put = (o) => { const b = gzipSync(JSON.stringify(o)), h = sha(b); objects.set("collections/aether/" + h + ".gz", b); return h; };
  const link = (key, title) => ({ paper: "2606.27014", key, title });
  const rows = [
    row("claims/c075", "claim", { statement: "Regret is at most B.", comment: "The proof drops a term.", location: "§4.1, Theorem 4.1, PDF p. 5", premises: "One step.", paper: "2606.27014v2" }, {
      words: { text: "Then $r \\le B$.", source: "tex/a.tex", whole: false, licence: null }, rests_on: [{ ...link("claims/c050", "Goal probability"), replaces: "claims/c002" }],
      relied_on_by: [link("claims/c076", "Regret over T steps")], errors: [{ key: "errors/M-1", basis: "read" }],
      history: [{ event: "recorded", date: "2026-12-24" }, { event: "recorded first as", key: "claims/c004", date: "2026-11-02" }, { event: "error reported", key: "errors/M-1", date: "2026-12-16" }] }),
    row("claims/c072", "claim", { statement: "Regret is at most B + D." }),
    row("claims/c076", "claim", { statement: "Regret over T steps.", location: "§4.1, Theorem 4.2" }, { errors: [{ key: "errors/M-2", basis: "number" }] }),
    row("claims/c050", "claim", { statement: "Goal probability." }),
    row("claims/table-1", "claim", { statement: "Table 1 reports 2 values of accuracy.", location: "Table 1" }, { cells: ["claims/c010", "claims/c011"], words: { text: "Accuracy.", source: "table caption" } }),
    row("claims/c010", "claim", { statement: "Accuracy is 0.91.", regime: "Set A" }, { part_of: "claims/table-1" }),
    row("claims/c011", "claim", { statement: "Accuracy is 0.87.", regime: "Set B" }, { part_of: "claims/table-1" }),
    row("results/o001", "operator", { claim: "c010", title: "Accuracy on set A" }, { check_output: "a: NOT REPRODUCED computed 0.914 printed 0.91 difference 0.004 tolerance 0.005\nb: NOT REPRODUCED computed 0.92 printed 0.91 difference 0.01 tolerance 0.005" }),
    row("results/p003", "proof", { claim: "c072", title: "Corrected bound" }),
    row("errors/M-1", "error", { result: "Theorem 4.1", severity: "main result", headline: "The bound fails.", truth: "Regret 0.4 against 0.003.", known: "not searched", told: "No", checks: [{ kind: "two_ai_sessions", detail: "Both found 0.4." }] },
      { claims: [{ key: "claims/c075", basis: "read" }], detail: { fails_at: "Equation (41).", corrected_by: "claims/c072 results/p003", corrected_statement: "Add the dropped term.", correction_quality: "Neither part can be smaller.", relied_on: "Theorem 4.2 (claims/c076)." } }),
    row("errors/M-2", "error", { result: "Theorem 4.2", severity: "misprint", headline: "A wrong index.", checks: [] }, { claims: [{ key: "claims/c076", basis: "number" }] }),
  ].sort((a, b) => (a.suffix < b.suffix ? -1 : 1));
  const group = { slug: "2606.27014", family: "Papers", title: "A theory of planning", authors: ["Ann Author", "Bo Author", "Cy Author"], paper_version: "2606.27014v2", latest: "2606.27014v3", latest_date: "2026-12-20", compared: "2606.27014v3", unchanged: ["c075"],
    identity: "a".repeat(24), counts: { claim: 7, error: 2, operator: 1, proof: 1 }, values: 2, withdrawn_claims: 0, count: rows.length, parts: [[rows.at(-1).suffix, put(rows), rows.length]], ...change };
  const entries = rows.filter((r) => r.key !== "results/p003").map((r) => [0, r.key, r.kind, r.fields.location || r.fields.result || "", r.title]);
  const shards = {};
  entries.forEach((e, n) => { for (const w of new Set((e[4] + " " + e[3]).toLowerCase().match(/\d+(?:\.\d+)+|[a-z0-9]{2,40}/g))) ((shards[sha(w).slice(0, 2)] ??= {})[w] ??= []).push(n); });
  for (const s of Object.values(shards)) for (const w in s) s[w] = s[w].map((n, i, a) => (i ? n - a[i - 1] : n));
  const find = put({ count: entries.length, size: 400, blocks: [put(entries)], shards: Object.fromEntries(Object.entries(shards).map(([k, v]) => [k, put(v)])) });
  const errors = put([{ id: "M-1", kind: "error", paper: "2606.27014v2", severity: "main result", headline: "The bound fails.", checks: [] }]);
  const snapshot = put({ version: 1, commit: "c".repeat(40), groups: [group], counts: {}, index: {}, errors, find });
  const file = (b) => b && { body: new Response(b).body, json: async () => JSON.parse(b.toString()) };
  return { ARCHIVE: { head: async (k) => (k.endsWith("current.json") ? { customMetadata: { snapshot } } : null), get: async (k) => file(objects.get(k)) }, STAGING: { get: async () => null }, objects, put, group, find, errors };
}
const read = async (r) => (await r).text();

test("a claim's page holds the ten parts of its record in one order", async (t) => {
  t.mock.method(console, "error", () => {});
  const html = await read(paperPage(published(), "2606.27014", new URLSearchParams({ record: "claims/c075" })));
  const parts = ["Source", "What it says", "Atlas’s comment", "Conditions", "What it rests on", "What was found", "Where the proof fails", "Corrected statement", "How good the correction is", "What relied on it", "History"];
  const places = parts.map((p) => html.indexOf("<dt>" + p + "</dt>"));
  assert.ok(places.every((n, i) => n > 0 && (!i || n > places[i - 1])), String(places));
  assert.match(html, /Ann Author and others, <em>A theory of planning/);
  assert.match(html, /One sentence of the paper’s own words\. Its licence does not allow more/);
  assert.match(html, /recorded first as c002/);
  assert.match(html, /A main result is wrong as printed.*The bound fails.*Both found 0\.4.*A reader matched this error to this claim/s);
  assert.match(html, /record=claims%2Fc072">c072<\/a>: Regret is at most B \+ D.*record=results%2Fp003/s);
  assert.match(html, /First recorded as <a[^>]*>c004<\/a> · 2 November 2026/);
  assert.match(html, /Atlas read version 2.*version 3<\/a> on 20 December 2026\. The passage behind this claim stands there word for word/s);
  assert.match(await read(paperPage(published(), "2606.27014", new URLSearchParams({ record: "claims/c076" }))), /has changed there or is gone/);
});

test("an assistant, the data address and the page read the same record of a claim", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), at = (key) => new URLSearchParams({ record: key });
  const { claim } = (await collection(env, at("claims/c075"), "2606.27014")).record;
  assert.deepEqual(claim, JSON.parse(await read(paperPage(env, "2606.27014", new URLSearchParams({ record: "claims/c075", data: "1" })))));
  assert.equal(claim.says, "Regret is at most B.");
  assert.equal(claim.comment, "The proof drops a term.");
  assert.equal(claim.found.errors[0].severity, "A main result is wrong as printed");
  assert.deepEqual(claim.corrected.records.map((r) => r.key), ["claims/c072", "results/p003"]);
  assert.equal(claim.relied_on_by.claims[0].key, "claims/c076");
  const other = (await collection(env, at("claims/c076"), "2606.27014")).record.claim;
  assert.match(other.found.errors[0].tie, /by the number of the result/);
  assert.equal(other.fails_at, undefined);
});

test("a results table is one claim that holds its values, and rounding is not a failure", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), html = await read(paperPage(env, "2606.27014"));
  assert.match(html, /Browse 5 claims/);
  assert.match(html, /id=table-1>.*2 values · 1 checked/s);
  assert.doesNotMatch(html, /id=c010>/);
  const { claim } = (await collection(env, new URLSearchParams({ record: "claims/table-1" }), "2606.27014")).record;
  assert.deepEqual(claim.values.map((v) => [v.key, v.checks[0]?.status]), [["claims/c010", "Differs only in the last printed digit"], ["claims/c011", undefined]]);
  assert.deepEqual(outcome("x: NOT REPRODUCED computed 5.2 printed 5.0 difference 0.2 tolerance 0.05\ny: REPRODUCED computed 1 printed 1 difference 0 tolerance 0.5"), { reproduced: 1, last_digit: 0, not_reproduced: 1 });
  // A count is not rounded. One unit is all of a printed 1. It counts as rounding from two printed digits on.
  assert.deepEqual(outcome("a: NOT REPRODUCED computed 2 printed 3 difference 1 tolerance 0.5\nb: NOT REPRODUCED computed 0.001 printed 1 difference 0.999 tolerance 0.5\nc: NOT REPRODUCED computed 14 printed 13 difference 1 tolerance 0.5\ne: NOT REPRODUCED computed 24.3 printed 25 difference 0.7 tolerance 0.5\nd: NOT REPRODUCED computed 0.0004 printed 0.000 difference 0.0004 tolerance 0.0005"),
    { reproduced: 0, last_digit: 2, not_reproduced: 3 });
});

test("one search finds claims, errors and checks by every word and by a result's number", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), d = await searchAll(env, new URLSearchParams({ q: "Theorem 4.1" }));
  assert.deepEqual(d.records.results.map((r) => r.key).sort(), ["claims/c075", "claims/c076", "errors/M-1"], "both claims stand in section 4.1");
  assert.equal(d.records.results.find((r) => r.kind === "Reported error").url, "/papers/2606.27014?finding=M-1");
  assert.equal((await searchAll(env, new URLSearchParams({ q: "regret elephants" }))).records.total, 0);
  assert.match(await read(searchPage(env, new URLSearchParams({ q: "accuracy" }))), /3 found/);
  // A paper is found by its number however it is written, and by an author, whatever the length of its title.
  const again = published({ title: "A theory of planning with learned models of the world, of their errors and of what those errors cost a planner", authors: ["Ann Author", "Jörg Köhler", "Åse Sæbø"] });
  for (const q of ["2606.27014", "arXiv:2606.27014", "2606.27014v2", "https://arxiv.org/abs/2606.27014v2", "https://arxiv.org/pdf/2606.27014v2.pdf", "arxiv.org/abs/2606.27014", "https://www.arxiv.org/abs/2606.27014v2", "https://arxiv.org/html/2606.27014v2#S2", "https://arxiv.org/abs/2606.27014?context=cs.LG", "https://doi.org/10.48550/arXiv.2606.27014", "doi:10.48550/arXiv.2606.27014v2", "Kohler", "köhler planning", "Sæbø", "saebo"])
    assert.deepEqual((await searchAll(again, new URLSearchParams({ q }))).papers.map((p) => p.paper), ["2606.27014v2"], q);
  for (const q of ["https://arxiv.org/html/2606.27014v2#S2", "doi.org/10.48550/arXiv.2606.27014", "2606.27014v2"])
    assert.match(await read(papersPage(again, new URLSearchParams({ q }))), /<p class=dim>1 paper<\/p>/, q);
  assert.match(await read(searchPage(env, new URLSearchParams())), /Every word has to appear/);
});

test("the publishing job reads the reported errors, and an unreadable ledger is an error and not an empty list", async () => {
  const get = (env) => syncCorpus(new Request("https://atlas.test/internal/aether/errors"), env, "errors", async () => {});
  const ledger = { ledger: [{ id: "M-1", kind: "error", paper: "2606.27014v2", headline: "Wrong", sources: ["aether2/records/2606.27014/claims/c004.txt", "scratch/x.py"], authors_told: "not contacted", found_by: "secret", checks: [] }] };
  const { errors } = await (await get({ STAGING: { get: async () => ({ json: async () => ledger }) } })).json();
  assert.deepEqual(errors[0].records, ["claims/c004"]);
  assert.equal(errors[0].told, "No");
  assert.ok(!JSON.stringify(errors).includes("secret"));
  await assert.rejects(get({ STAGING: { get: async () => { throw new Error("down"); } } }), { status: 503 });
});
