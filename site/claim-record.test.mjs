import assert from "node:assert/strict";
import test from "node:test";
import { collection, paperPage, papersPage } from "./public.mjs";
import { dependencies } from "./connections.mjs";
import { searchAll, searchPage } from "./search.mjs";
import { aetherRecord, syncCorpus } from "./aether.mjs";
import { couldNot, outcome } from "./evidence.mjs";
import { published, row, sha } from "./collection.fixture.mjs";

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
  assert.match(html, /A main result fails\..*The horizon is random\. The bound fails.*Both found 0\.4.*A reader matched this error to this claim/s);
  assert.match(html, /record=claims%2Fc072">c072<\/a>: Regret is at most B \+ D.*record=results%2Fp003/s);
  assert.match(html, /First recorded as <a[^>]*>c004<\/a> · 2 November 2026/);
  assert.match(html, /Atlas read version 2.*version 3<\/a> on 20 December 2026\. The passage behind this claim stands there word for word/s);
  assert.match(await read(paperPage(published(), "2606.27014", new URLSearchParams({ record: "claims/c076" }))), /has changed there or is gone/);
  assert.match(await read(paperPage(published(), "2606.27014", new URLSearchParams({ record: "claims/c050" }))), /<dt>What it rests on<\/dt><dd><figure.*?<\/figure><p>The reading of the paper names The covering lemma\. Atlas has no claim of the paper by that name\./);
});

test("an assistant, the data address and the page read the same record of a claim", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), at = (key) => new URLSearchParams({ record: key });
  const { claim } = (await collection(env, at("claims/c075"), "2606.27014")).record;
  assert.deepEqual(claim, JSON.parse(await read(paperPage(env, "2606.27014", new URLSearchParams({ record: "claims/c075", data: "1" })))));
  assert.equal(claim.says, "Regret is at most B.");
  assert.equal(claim.comment, "The proof drops a term.");
  assert.deepEqual([claim.found.errors[0].severity, claim.found.errors[0].note], ["A main result fails", "The horizon is random."]);
  assert.deepEqual(claim.corrected.records.map((r) => r.key), ["claims/c072", "results/p003"]);
  assert.deepEqual(claim.rests_on.map((r) => [r.key, r.kind, r.state, r.replaces]), [["claims/c050", "requires", "recorded", "claims/c002"]]);
  assert.deepEqual(claim.relied_on_by.claims.map((r) => [r.key, r.state, r.passage]), [["claims/c076", "recorded", "By Theorem 4.1 each step is bounded."]]);
  assert.deepEqual([claim.relied_on_by.further, claim.relied_on_by.papers], [2, 1], "two results of the second paper rest on it through Theorem 4.2");
  assert.deepEqual(claim.also_named_by.map((r) => r.key), ["claims/c072"], "a mention in a statement is not something the claim supports");
  const check = (await collection(env, at("claims/c072"), "2606.27014")).record.claim.found.checks[0], sentence = "whether the formal statement says what the paper means";
  assert.deepEqual([check.kind, check.leaves_open], ["Proof", sentence]);
  assert.ok((await read(paperPage(env, "2606.27014", at("claims/c072")))).includes("A proof leaves open " + sentence + "."), "the page says it too");
  const other = (await collection(env, at("claims/c076"), "2606.27014")).record.claim;
  assert.match(other.found.errors[0].tie, /by the number of the result/);
  assert.equal(other.fails_at, undefined);
});

test("each paper's formulas are drawn with its own commands, on the page and for an assistant", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), at = (params) => paperPage(env, "2606.27014", new URLSearchParams(params)), drawn = /<mi mathvariant="double-struck">E<\/mi>/;
  assert.match(await read(at({ record: "claims/c075" })), new RegExp("<blockquote class=own-words>Then .*" + drawn.source, "s"));
  assert.deepEqual((await collection(env, new URLSearchParams({ record: "claims/c075" }), "2606.27014")).record.claim.shorthands, { "\\risk": "\\E[R]", "\\E": "\\mathbb{E}" });
  // The second paper means another letter by the same name, and its passage stands on both pages.
  for (const page of [{ record: "claims/c076" }, { view: "connections" }]) assert.match(await read(at(page)), /to <span class="katex">.*?<mi mathvariant="script">L<\/mi>/s, JSON.stringify(page));
  const [use] = (await dependencies(env, { paper: "2606.27014", result: "Theorem 4.2", direction: "in" })).rests_on_this.direct;
  assert.deepEqual(use.shorthands, { "\\loss": "\\mathcal{L}" });
  assert.deepEqual([(await collection(env, new URLSearchParams(), "2701.00001")).group.shorthands, (await collection(env, new URLSearchParams())).results.map((g) => g.shorthands)],
    [{ "\\loss": "\\mathcal{L}" }, [undefined, undefined]], "a list of papers leaves them out");
});

test("an address opens the records of papers and nothing else, whichever collection it names", async (t) => {
  t.mock.method(console, "error", () => {});
  const other = { slug: "other", family: "Other", title: "Other", count: 1, parts: [] };
  const env = published({ family: "Other" }, {}, (put) => ({ previous: put({ version: 1, commit: "b".repeat(40), groups: [other] }) }));
  const { snapshot } = (await env.ARCHIVE.head("current.json")).customMetadata, at = new URLSearchParams({ record: "claims/c072", snapshot });
  await assert.rejects(paperPage(env, "2606.27014", at), { status: 404 });
  await assert.rejects(collection(env, at, "2606.27014"), { status: 404 });
  const id = ("a".repeat(24) + sha("claims/c072").slice(0, 8)).replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  assert.equal(await aetherRecord(env, "urn:xeroth-atlas:source:" + id, null, snapshot), null);
  const list = await collection(env, new URLSearchParams({ snapshot })), changes = await collection(env, new URLSearchParams({ snapshot, view: "changes" }));
  assert.deepEqual([list.total, list.families, list.results.map((g) => g.slug)], [1, { Papers: 1 }, ["2701.00001"]]);
  assert.deepEqual(changes.results.map((g) => [g.slug, g.change]), [["2701.00001", "added"]]);
});

test("a record that was replaced says so first", async (t) => {
  t.mock.method(console, "error", () => {});
  const old = published({}, {}, () => ({}), [row("claims/c004", "claim", { statement: "An older reading.", withdrawal: "superseded by claims/c075" }, { history: [{ event: "recorded" }, { event: "replaced by", key: "claims/c075" }] }),
    row("claims/c005", "claim", { statement: "A wrong reading.", withdrawal: "The page was misread" })]);
  const page = async (id) => read(paperPage(old, "2606.27014", new URLSearchParams({ record: "claims/" + id })));
  assert.match(await page("c004"), /Atlas has replaced this record\.<\/strong> Read <a href="[^"]*record=claims%2Fc075[^"]*">c075<\/a> instead\..*<dt>What it says/s);
  assert.match(await page("c005"), /Atlas has withdrawn this record\.<\/strong> The page was misread/);
  assert.doesNotMatch(await page("c075"), /Atlas has (?:replaced|withdrawn) this record/);
});

test("anyone who opens a claim is told of an error in what it rests on, through any number of steps", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), page = (paper, record) => read(paperPage(env, paper, new URLSearchParams({ record })));
  assert.match(await page("2606.27014", "claims/c076"), />Theorem 4\.2<\/text><text[^>]*>this claim</, "the drawing names the claim by its result");
  assert.match(await page("2606.27014", "claims/c076"), /An error is reported in something this claim rests on.*It rests on <a[^>]*>Theorem 4\.1<\/a>\. A main result fails\. The bound fails\./s);
  assert.match(await page("2701.00001", "claims/c002"), /It rests on <a[^>]*>Theorem 4\.1<\/a> of 2606\.27014 through <a[^>]*>Theorem 4\.2<\/a>/);
  assert.doesNotMatch(await page("2606.27014", "claims/c072"), /An error is reported in something/, "a mention is not support");
  assert.match(await page("2701.00001", "claims/c001"), /It rests on <a[^>]*>Theorem 4\.2<\/a> of 2606\.27014\. A misprint\. A wrong index\. <a[^>]*>Read the evidence<\/a>\. Atlas matched the two by the number of the result\. No reader has yet confirmed/, "an unconfirmed match is not passed on as a fact");
  const html = await page("2606.27014", "claims/c076");
  assert.match(html, /<figure class=links>.*class="faulty".*Each arrow points to what a result rests on/s);
  assert.match(html, /Theorem 7<\/a><\/strong> of Other, <em>Safe planning<\/em>.*That result requires this.*Safety follows from the bound on each step\./s);
  assert.match(html, /No reviewer has judged these links yet/);
});

test("an assistant is told what rests on a printed result, in every paper, and what it rests on", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), ask = (a) => dependencies(env, a);
  const v = await ask({ paper: "2606.27014", result: "Theorem 4.1" });
  assert.deepEqual(v.result.map((r) => r.key), ["claims/c075"], "Section 4.1 is not Theorem 4.1");
  assert.deepEqual(v.rests_on_this.direct.map((r) => r.result), ["Theorem 4.2"]);
  assert.deepEqual(v.rests_on_this.further.map((r) => [r.paper, r.result, r.steps, r.through]), [["2701.00001", "Theorem 7", 2, "Theorem 4.2"], ["2701.00001", "Corollary 8", 3, "2701.00001 Theorem 7"]]);
  const w = await ask({ paper: "arXiv:2606.27014v2", result: "thm. 4.2", direction: "in" });
  assert.deepEqual(w.rests_on_this.direct.map((r) => [r.paper_title, r.result, r.kind, r.how, r.passage]), [["Safe planning", "Theorem 7", "requires", "Safety follows from the bound on each step.", "Apply Theorem 4.2 of Author et al. [2606.27014] to $\\loss$."]]);
  assert.equal(w.this_rests_on, undefined);
  assert.deepEqual((await ask({ paper: "2701.00001", result: "c002", direction: "out" })).errors_in_what_it_rests_on.map((e) => [e.result, e.errors.map((x) => x.id), /No reader has yet confirmed/.test(e.errors[0].tie)]), [["Theorem 4.2", ["M-2"], true], ["Theorem 4.1", ["M-1"], false]]);
  const papers = await ask({ paper: "2606.27014" });
  assert.deepEqual(papers.used_by.map((p) => [p.title, p.read, p.unread]), [["Safe planning", { requires: 1 }, 1]]);
  await assert.rejects(ask({ paper: "2606.27014", result: "Theorem 9" }), { status: 404, message: /holds no record of Theorem 9/ });
  const html = await read(paperPage(env, "2606.27014"));
  assert.match(html, /Papers in Atlas that use this one \(1\).*Safe planning<\/a><p>That paper: requires it · 1 passage nobody has read/s);
  assert.match(await read(paperPage(env, "2606.27014", new URLSearchParams({ view: "connections", with: "2701.00001" }))), /Requires it\.<\/strong> <a[^>]*>Theorem 7<\/a> → <a[^>]*>Theorem 4\.2<\/a>.*Not read yet/s);
});

test("a results table is one claim that holds its values, and rounding is not a failure", async (t) => {
  t.mock.method(console, "error", () => {});
  const env = published(), html = await read(paperPage(env, "2606.27014"));
  assert.match(html, /Browse 5 claims/);
  assert.match(html, /id=table-1>.*2 values · 1 checked/s);
  assert.doesNotMatch(html, /id=c010>/);
  const { claim } = (await collection(env, new URLSearchParams({ record: "claims/table-1" }), "2606.27014")).record;
  assert.deepEqual(claim.values.map((v) => [v.key, v.checks[0]?.status]), [["claims/c010", "Differs only in the last printed digit"], ["claims/c011", "Could not check · the paper does not print the data that the check needs"]]);
  assert.deepEqual(outcome("x: NOT REPRODUCED computed 5.2 printed 5.0 difference 0.2 tolerance 0.05\ny: REPRODUCED computed 1 printed 1 difference 0 tolerance 0.5"), { reproduced: 1, last_digit: 0, not_reproduced: 1 });
  // A count is not rounded. One unit is all of a printed 1. It counts as rounding from two printed digits on.
  assert.deepEqual(outcome("a: NOT REPRODUCED computed 2 printed 3 difference 1 tolerance 0.5\nb: NOT REPRODUCED computed 0.001 printed 1 difference 0.999 tolerance 0.5\nc: NOT REPRODUCED computed 14 printed 13 difference 1 tolerance 0.5\ne: NOT REPRODUCED computed 24.3 printed 25 difference 0.7 tolerance 0.5\nd: NOT REPRODUCED computed 0.0004 printed 0.000 difference 0.0004 tolerance 0.0005"),
    { reproduced: 0, last_digit: 2, not_reproduced: 3 });
});

test("a claim that could not be checked says why in one of five ways, and what was found opens it again", async (t) => {
  t.mock.method(console, "error", () => {});
  const gap = (fields) => couldNot({ key: "results/g001", fields: {}, ...fields })[1];
  assert.equal(gap({ why: "missing_premise" }), "Could not check · a step, definition or condition is missing");
  assert.equal(gap({ why: "missing_material", searched: "not public" }), "Could not check · two reviewers confirmed that the data or code is not public");
  // These two are not reasons. The claim is still to be checked.
  for (const r of [{ why: "open" }, { why: "missing_material", found: { address: "https://example.org/a.csv" } }]) assert.equal(couldNot({ key: "results/g001", fields: {}, ...r })[0], "none");
  const html = await read(paperPage(published(), "2606.27014"));
  assert.match(html, /What Atlas could not check \(2\)<\/summary>.*next_task<\/code> with kind missing.*<strong>Table 1<\/strong>, 1 result: the paper does not print the data that a check needs\. The scores of set B are not published\. <a href="[^"]*g001[^"]*">The record/s);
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
