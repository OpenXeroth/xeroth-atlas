import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { homePage, papersPage, paperPage, findingsPage } from "./public.mjs";
import { findingsList } from "./findings.mjs";

const hash = (o) => createHash("sha256").update(JSON.stringify(o)).digest("hex");
function env({ extraProofs = [], version = "1503.02159v1" } = {}) {
  const objects = new Map();
  const put = (o) => { const h = hash(o); objects.set("collections/aether/" + h + ".gz", gzipSync(JSON.stringify(o))); return h; };
  const rows = [
    { key: "claims/c002", suffix: "b", kind: "claim", title: "Second", fields: { statement: "The second claim.", location: "Theorem 2" } },
    { key: "claims/c001", suffix: "a", kind: "claim", title: "First", fields: { statement: "The first claim, $x^2$.", location: "Theorem 1" } },
    { key: "results/p001", suffix: "c", kind: "proof", title: "Theorem 1", fields: { claim: "c001", type: "proof", title: "Theorem 1 in Lean" } },
    { key: "claims/q002", suffix: "f", kind: "open question", title: "Is the phase needed?", fields: { type: "open question", statement: "Is the phase needed?", location: "Section 4, PDF p. 9", answer: "No: arXiv:1601.00001v1 does without it." } },
    { key: "claims/q001", suffix: "e", kind: "open question", title: "Is the constant sharp?", fields: { type: "open question", statement: "Is the constant sharp?", location: "Section 3, PDF p. 7" } },
    { key: "lean-agent/captain/missions/a013/paper.txt", suffix: "d", kind: "Captain mission", title: "lean-agent/captain/missions/a013/paper.txt", fields: {} },
  ];
  const group = { slug: "1503.02159", family: "Papers", title: "Phaseless inverse scattering", bibliographic_title: "Phaseless inverse scattering",
    authors: ["Roman Novikov"], published: "2015-03-07", category: "math-ph", paper_version: version, identity: "x", counts: { claim: 2 }, parts: [["d", put(rows)]] };
  const snapshot = put({ version: 1, groups: [group], counts: {}, index: {} });
  const oldGroup = { ...group, paper_version: "1503.02159v2", parts: [["d", put([{
    ...rows[0], fields:{statement:"Earlier reading."}, file:{text:"old bytes",license:"test"},path:"example.lean"
  }, rows[1], rows[2]])]] };
  const saved = put({version:1,groups:[oldGroup]});
  const feed = { checked_at: "2026-12-17", rows: [{ id: "t1", status: "Proved", papers: [{ paper: "1503.02159v1", result: "p001", claims: ["c001"] }] }, ...extraProofs] };
  objects.set("feeds/aether-proofs.json", Buffer.from(JSON.stringify(feed)));
  const ledger = { ledger: [{ id: "M-1", kind: "error", paper: "1503.02159v1", paper_title: "Phaseless inverse scattering", result: "Theorem 2",
    severity: "main result", headline: "Theorem 2 uses half the phase.", paper_says: "Says", truth: "Truth", how_shown: "Shown", admitted: "2026-12-16",
    sources: ["aether2/records/1503.02159/claims/c002.txt"], checks: [{ kind: "rerun_calculation", detail: "Rerun gives 0.42." }],
    known_already: "not searched", authors_told: "no author contacted (contact recorded as someone@example.edu)", found_by: "secret" }] };
  const r2 = (b) => b && { body: new Response(b).body, json: async () => JSON.parse(b.toString()), text: async () => b.toString(), customMetadata: {} };
  return {
    saved,
    ARCHIVE: {
      async head(k) { return k.endsWith("current.json") ? { customMetadata: { snapshot } } : null; },
      async get(k) { return r2(objects.get(k)); },
    },
    STAGING: { async get() { return r2(Buffer.from(JSON.stringify(ledger))); } },
  };
}

test("a paper page states the paper, its errors and its claims in order, and no file paths", async () => {
  const html = await (await paperPage(env(), "1503.02159")).text();
  assert.match(html, /<h1 class=paper-title>Phaseless inverse scattering<\/h1>/);
  assert.match(html, /Roman Novikov · 2015 · Mathematical physics/);
  assert.match(html, /Reported errors/);
  assert.match(html, /Theorem 2 uses half the phase/);
  assert.match(html, /By a calculation: Rerun gives 0.42/);
  assert.ok(html.indexOf("The first claim") < html.indexOf("The second claim"), "claims in the paper's order");
  assert.match(html, /data-status=proved id=c001/);
  assert.match(html, /data-status=error id=c002/);
  assert.doesNotMatch(html, /lean-agent|Captain|secret/);
  // Nobody has compared this error with the published paper, and the page says so.
  assert.match(html, /<dt>In the published version<\/dt><dd>Not compared yet\.<\/dd>/);
});

test("a paper page lists the questions its authors leave open, with a later answer where one is known", async () => {
  const e = env(), html = await (await paperPage(e, "1503.02159")).text();
  const part = html.slice(html.indexOf("<section id=questions>"), html.indexOf("</section>", html.indexOf("<section id=questions>")));
  assert.match(part, /<h2>Questions the authors leave open<\/h2>/);
  assert.ok(part.indexOf("Is the constant sharp?") > 0 && part.indexOf("Is the constant sharp?") < part.indexOf("Is the phase needed?"), "questions in the paper's order");
  assert.match(part, /Section 3, PDF p\. 7/);
  assert.equal(part.match(/Answered since\./g).length, 1);
  assert.match(part, /No: arXiv:1601\.00001v1 does without it\./);
  // A question is not a claim: it is not counted as one and not listed among them.
  assert.match(html, /Browse 2 claims/);
  assert.doesNotMatch(html, /id=q001/);
  const files = await (await paperPage(e, "1503.02159", new URLSearchParams("view=files"))).text();
  assert.match(files, /Question the authors leave open \(2\)/);
});

test("an unread paper is a 404", async () => {
  await assert.rejects(paperPage(env(), "9999.99999"), /not read this paper/);
});

test("home retains paper evidence and reports unavailable missions when the writer is missing", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const e = env();
  const papers = await (await papersPage(e, new URLSearchParams())).text();
  assert.match(papers, /1 paper</);
  assert.match(papers, /1 reported error/);
  const findings = await (await findingsPage(e, new URLSearchParams())).text();
  assert.match(findings, /With recorded machine checks \(1\)/);
  assert.doesNotMatch(findings, /secret/);
  const home = await (await homePage(e)).text();
  assert.equal(errors.mock.callCount(), 1);
  assert.match(home, /Open missions are temporarily unavailable/);
  assert.ok(home.includes("href=https://open.xeroth.ai/") && home.includes("src=/xeroth-green.png"));
  assert.ok(home.includes('href="/papers/1904.10695?record=claims%2Fc003"'));
  assert.doesNotMatch(home, /fonts\.(googleapis|gstatic)\.com/);
  assert.doesNotMatch(home, /0 research missions/);
  assert.match(home, /read <a href="\/papers">1 paper<\/a>, recorded 2 claims and linked 1 formal target marked proved/);
});

test("a paper's record page speaks plainly and the file list names records by what they are", async () => {
  const e = env();
  const rec = await (await paperPage(e, "1503.02159", new URLSearchParams({ record: "results/p001" }))).text();
  assert.match(rec, /Theorem 1 in Lean/);
  assert.match(rec, /<dt>Claim it tests<\/dt><dd><a href="\/papers\/1503.02159#c001">c001<\/a>/);
  assert.match(rec, /<strong>proved<\/strong>/);
  assert.doesNotMatch(rec, /private research repository|proposal/);
  const files = await (await paperPage(e, "1503.02159", new URLSearchParams({ view: "files" }))).text();
  assert.match(files, /<h2>Proof work \(1\)<\/h2>/);
  assert.match(files, /<h2>Claim \(2\)<\/h2>/);
  await assert.rejects(paperPage(e, "1503.02159", new URLSearchParams({ record: "nope" })), /no such record/);
});

test("the public findings page reports only known checks and distinguishes missing data",async()=>{
  const environment=env();
  const ledger=[[],[{kind:"one_ai_session"}],[{kind:"two_ai_sessions"}],[{kind:"constructor",detail:"hidden"}],[{kind:"mission_checker"}]]
    .map((checks,i)=>({id:"f"+i,paper:"1503.02159",kind:"error",checks}));
  environment.STAGING={get:async()=>({json:async()=>({ledger})})};
  const html=await (await findingsPage(environment,new URLSearchParams())).text();
  assert.equal(html.match(/Check details unavailable/g).length,2);
  assert.match(html,/one AI reading/);
  assert.match(html,/two AI readings/);
  assert.match(html,/With recorded machine checks \(1\)/);
  assert.doesNotMatch(html,/hidden|independent AI|confirmed by machine/);
  environment.STAGING={get:async()=>null};
  const missing=await findingsPage(environment,new URLSearchParams());
  assert.equal(missing.status,503);
  assert.match(await missing.text(),/temporarily unavailable/);
  const paper=await (await paperPage(environment,"1503.02159")).text();
  assert.match(paper,/Findings are temporarily unavailable/);
  assert.match(paper,/The first claim/);
});

test("saved record links, related claims and downloads stay on the requested collection", async () => {
  const e = env(), snapshot = e.saved, slug = "1503.02159";
  const view = options => paperPage(e, slug, new URLSearchParams({snapshot, ...options}));
  const fileList = await (await view({view:"files"})).text();
  assert.ok(fileList.includes("claims%2Fc002&amp;snapshot=" + snapshot));
  const old = await (await view({record:"claims/c002"})).text();
  assert.match(old, /Earlier reading/);
  assert.doesNotMatch(old, /The second claim|task_type=18/);
  assert.ok(old.includes("snapshot=" + snapshot + "&amp;download=1"));
  assert.equal(await (await view({record:"claims/c002", download:"1"})).text(), "old bytes");
  const result = await (await view({record:"results/p001"})).text();
  assert.ok(result.includes("claims%2Fc001&amp;snapshot=" + snapshot));
  assert.doesNotMatch(result, /<strong>proved/);
  await assert.rejects(view({snapshot:""}), {status:400});
  await assert.rejects(view({snapshot:"a".repeat(64)}), {status:404});
  await assert.rejects(paperPage(e, slug, new URLSearchParams("snapshot="+snapshot+"&snapshot="+snapshot)), {status:400});
});

test("a different paper version or conflicting formal outcomes cannot give a claim a proved label", async () => {
  const other = await (await paperPage(env({version:"1503.02159v2"}),"1503.02159")).text();
  assert.doesNotMatch(other,/data-status=proved/);
  const mixed = env({extraProofs:[{id:"other", status:"Disproved", papers:[{paper:"1503.02159v1",result:"p001"}]}]});
  const html = await (await paperPage(mixed, "1503.02159")).text();
  assert.match(html,/Formal targets have different statuses/);
  assert.doesNotMatch(html,/data-status=proved/);
  assert.match(html,/See the whole record or report an error/);
});

test("reading one error or claim gives a public question with the right source", async () => {
  const r = await paperPage(env(), "1503.02159");
  assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
  const html = await r.text();
  assert.match(html, /href=#errors>Read 1 reported error/);
  assert.match(html, /href=#claims>Browse 2 claims/);
  assert.match(html, /<details class=evidence><summary>Read the evidence/);
  assert.ok(html.includes("https://atlas.xeroth.ai/papers/1503.02159?finding=M-1"));
  assert.ok(html.includes("https://arxiv.org/pdf/1503.02159v1"));
  assert.ok(html.includes("read_collection with slug 1503.02159 and record claims/c002"));
  assert.match(html, /id=c002><details><summary/);
  assert.match(html, /Copy question/);
});

test("a shared question opens only that paper's finding with its evidence expanded", async () => {
  const view = finding => paperPage(env(), "1503.02159", new URLSearchParams({finding}));
  const html = await (await view("M-1")).text();
  assert.match(html, /<details class=evidence open>.*Rerun gives 0.42/s);
  assert.doesNotMatch(html, /class=claims|secret/);
  await assert.rejects(view("M-missing"), {status:404});
});

const listed = (ledger) => {
  const e = env();
  e.STAGING = { get: async () => ({ json: async () => ({ ledger }) }) };
  return e;
};
test("every reported finding opens, whether or not Atlas has read its paper", async () => {
  const error = { kind: "error", checks: [], headline: "Wrong", severity: "misprint" };
  const e = listed([{ ...error, id: "M-1", paper: "1503.02159v1" }, { ...error, id: "M-2", paper: "cond-mat/0408414v2", paper_title: "Self-affine surfaces" },
    { id: "M-3", kind: "discovery", paper: "2504.10143v1", paper_title: "A paper not read", checks: [], headline: "New" },
    { id: "M-4", kind: "discovery", paper: null, paper_title: null, checks: [], headline: "Traced through 18 texts", result: "Which results rely on it?" }]);
  // An older arXiv number is stored under a name without its slash.
  const { ARCHIVE } = e, get = ARCHIVE.get;
  ARCHIVE.get = async (k) => {
    const o = await get(k), v = o && !k.endsWith("proofs.json") && await new Response(o.body.pipeThrough(new DecompressionStream("gzip"))).json();
    if (v?.groups) v.groups.push({ ...v.groups[0], slug: "cond-mat_0408414", paper_version: "cond-mat/0408414v2", title: "Self-affine surfaces" });
    return v ? { body: new Response(gzipSync(JSON.stringify(v))).body } : o;
  };
  const errors = await (await findingsPage(e, new URLSearchParams())).text();
  assert.ok(errors.includes('href="/papers/1503.02159?finding=M-1"') && errors.includes('href="/papers/cond-mat_0408414?finding=M-2"'));
  assert.match(await (await paperPage(e, "cond-mat_0408414", new URLSearchParams({ finding: "M-2" }))).text(), /Wrong/);
  const results = await (await findingsPage(e, new URLSearchParams({ kind: "new" }))).text();
  assert.ok(results.includes('href="/findings?finding=M-3"') && results.includes('href="/findings?finding=M-4"'));
  const alone = (finding) => findingsPage(e, new URLSearchParams({ finding }));
  assert.match(await (await alone("M-3")).text(), /https:\/\/arxiv\.org\/abs\/2504\.10143v1.*has not read this paper/s);
  assert.match(await (await alone("M-4")).text(), /Traced through 18 texts/);
  assert.equal((await alone("M-1")).headers.get("location"), "/papers/1503.02159?finding=M-1");
  await assert.rejects(alone("M-9"), { status: 404 });
});

test("each error says what happens to the result, and only a failure says that it fails", async () => {
  const say = (severity, outcome, note = "") => ({ kind: "error", paper: "1503.02159v1", severity, outcome, outcome_note: note, checks: [] });
  const rows = [say("misprint"), say("secondary result", "slip", "Reverse the sign."), say("headline result", "condition", "There are at least two classes."),
    say("main result", "proof", "It covers one sample size."), say("proof gap only"), say("headline result"), say("secondary result", "fails", "It is false for two points."),
    say("headline result", "fails", "It is false."), say("main result", "empty", "The bound is never below the largest possible loss.")].map((e, i) => ({ ...e, id: "M-" + i, headline: "Error " + i }));
  const e = listed(rows);
  const all = await (await findingsPage(e, new URLSearchParams())).text();
  assert.deepEqual([...all.matchAll(/>Error (\d)</g)].map((m) => m[1]), ["7", "6", "5", "8", "3", "4", "2", "1", "0"], "the most serious first");
  const said = Object.fromEntries([...all.matchAll(/<article class=finding id="(M-\d)">.*?<strong>(.*?)<\/strong>(.*?)<\/p>/gs)].map((m) => [m[1], m[2] + m[3]]));
  assert.equal(said["M-7"], "The paper’s main result fails. It is false.");
  assert.equal(said["M-5"], "An error is reported in the paper’s main result.");
  assert.equal(said["M-3"], "The proof of a main result fails, and the result may still be true. It covers one sample size.");
  assert.equal(said["M-2"], "The paper’s main result leaves out a condition that it needs. Condition: There are at least two classes.");
  assert.equal(said["M-1"], "A supporting result contains a slip. Correction: Reverse the sign.");
  assert.equal(said["M-8"], "A main result says nothing as printed. The bound is never below the largest possible loss.");
  assert.doesNotMatch(all, /wrong as printed/);
  assert.match(all, /Results that fail \(2\).*Results not graded yet \(1\).*Results that say nothing as printed \(1\).*Proofs that fail \(2\).*Results that need a condition \(1\).*Results with a slip to correct \(1\).*Misprints \(1\)/s);
  const failing = await (await findingsPage(e, new URLSearchParams({ serious: "fails" }))).text();
  assert.deepEqual([...failing.matchAll(/>Error (\d)</g)].map((m) => m[1]), ["7", "6"]);
  const paper = await (await paperPage(env(), "1503.02159")).text();
  assert.match(paper, /Already known\?<\/dt><dd>Not searched\..*Authors told\?<\/dt><dd>No\./s);
  assert.doesNotMatch(paper, /example\.edu/);
});

test("the home page leads with the most serious error of each paper that a machine has checked", async () => {
  const e = listed([["2501.00001v1", "headline result", "fails", "two_ai_sessions"], ["2501.00001v1", "main result", "fails", "rerun_calculation"],
    ["2501.00001v1", "secondary result", "fails", "lean_kernel"], ["2501.00002v1", "headline result", "condition", "lean_kernel"],
    ["2501.00003v1", "secondary result", "fails", "rerun_calculation"], ["2501.00004v1", "main result", "proof", "rerun_calculation"],
    ["2501.00005v1", "misprint", null, "lean_kernel"]].map(([paper, severity, outcome, kind], i) =>
    ({ id: "M-" + i, kind: "error", paper, severity, outcome, outcome_note: "n", headline: "Error " + i, checks: [{ kind, detail: "d" }] })));
  const home = await (await homePage(e)).text();
  assert.deepEqual([...home.matchAll(/>Error (\d)</g)].map((m) => m[1]), ["1", "4", "5", "3"]);
});

test("a result says what was known before it, and a finding shows that its paper has changed and what Atlas corrected", async () => {
  const e = listed([{ id: "M-1", kind: "discovery", paper: "2504.10143v8", paper_title: "Traced", headline: "New", checks: [], known_already: "Cai and co-authors printed the example first",
    published: "The proceedings still print the theorem", corrections: [{ file: "a.json", date: "2026-12-25", by: "x", why: "The card named no source", before: { truth: "secret" } }] }]);
  const get = e.STAGING.get;
  e.STAGING.get = async () => ({ json: async () => ({ ...await (await get()).json(), changed: { "M-1": [{ paper: "2504.10143", version: 9, date: "2026-10-25", comment: "v9: <b>corrected</b>", judged: 8 },
    { paper: "2504.10143", correction: "10.1090/proc/1", kind: "erratum", title: "Erratum to <b>Traced</b>" },
    { paper: "2504.10143", correction: "10.1090/proc/2", kind: "expression_of_concern", title: "Concern" }] } }) });
  const html = await (await findingsPage(e, new URLSearchParams({ finding: "M-1" }))).text();
  assert.match(html, /Already known\?<\/dt><dd>Cai and co-authors printed the example first\.<\/dd>.*In the published version<\/dt><dd>The proceedings still print the theorem\./s);
  assert.match(html, /The paper has changed since Atlas judged it\. <a href="https:\/\/arxiv\.org\/abs\/2504\.10143v9">Version 9<\/a> is dated 2026-10-25, with the authors’ note “v9: &lt;b&gt;corrected/);
  assert.match(html, /registered an erratum for this paper: <a href="https:\/\/doi\.org\/10\.1090\/proc\/1">Erratum to &lt;b&gt;Traced&lt;\/b&gt;<\/a>\. Atlas has not compared/);
  assert.match(html, /registered an expression of concern for this paper: <a/);
  assert.match(html, /Corrected on Atlas<\/dt><dd>2026-12-25\. The card named no source\./);
  assert.doesNotMatch(html, /Authors told|secret/);
});

test("a withdrawn finding leaves every list and count, and its own page and its paper keep the reason", async () => {
  const row = (id, more) => ({ id, kind: "error", paper: "1503.02159v1", paper_title: "T", severity: "headline result", outcome: "fails", outcome_note: "It is false.", headline: "Finding " + id,
    checks: [{ kind: "lean_kernel", detail: "d" }], admitted: "2026-12-01", ...more });
  const e = env(), wrong = { withdrawal: "The paper’s own definition excludes the example", corrections: [{ date: "2026-12-25", why: "Atlas used another definition" }] };
  e.STAGING = { get: async () => ({ json: async () => ({ ledger: [row("M-1", { later: "One later paper states it as proved" }), row("M-2", wrong), row("M-3", { ...wrong, paper: "1234.56789v1" })] }) }) };
  const list = await (await findingsPage(e, new URLSearchParams())).text();
  assert.match(list, /Reported errors \(1\).*With recorded machine checks \(1\).*Results that fail \(1\)/s);
  assert.doesNotMatch(list, /M-2|M-3/);
  assert.match(await (await papersPage(e, new URLSearchParams())).text(), /1 reported error</);
  const paper = await (await paperPage(e, "1503.02159")).text();
  assert.match(paper, /Read 1 reported error<.*Later papers that use it<\/dt><dd>One later paper states it as proved\..*Errors and results that Atlas reported and has withdrawn \(1\)/s);
  for (const html of [await (await paperPage(e, "1503.02159", new URLSearchParams({ finding: "M-2" }))).text(), await (await findingsPage(e, new URLSearchParams({ finding: "M-3" }))).text()]) {
    assert.match(html, /withdrawn by Atlas<\/p>.*<strong>Atlas was wrong here\.<\/strong> The paper’s own definition excludes the example\./s);
    assert.match(html, /Corrected on Atlas<\/dt><dd>2026-12-25\. Atlas used another definition\./);
    assert.doesNotMatch(html, /main result fails/);
  }
  const data = await findingsList(e, new URLSearchParams({ since: "2026-12-25" }));
  assert.deepEqual([data.total, data.withdrawn.map((f) => f.id)], [0, ["M-2", "M-3"]]);
  assert.equal((await findingsList(e, new URLSearchParams())).results[0].id, "M-1");
});

test("the findings are served as data, by the day they were admitted or corrected", async () => {
  const row = (id, more) => ({ id, kind: "error", paper: "1503.02159v1", severity: "main result", checks: [], admitted: "2026-12-01T08:00:00+00:00", ...more });
  const e = listed([row("M-old", { authors_told: "no author contacted (someone@example.edu)", found_by: "secret" }), row("M-new", { admitted: "2026-12-26T08:00:00+00:00", outcome: "fails", outcome_note: "It is false." }),
    row("M-corrected", { corrections: [{ date: "2026-12-25", why: "w" }], outcome: "slip", outcome_note: "Double it." }), row("M-result", { kind: "discovery", severity: null, admitted: "2026-12-25T09:00:00+00:00" })]);
  const ask = async (q) => findingsList(e, new URLSearchParams(q));
  const today = await ask({ since: "2026-12-25" });
  assert.deepEqual(today.results.map((f) => f.id), ["M-new", "M-result", "M-corrected"]);
  assert.equal(today.results[0].happens, "A main result fails");
  assert.equal(today.results[2].note, "Correction: Double it.");
  assert.deepEqual((await ask({ since: "2026-12-25", kind: "discovery" })).results.map((f) => f.id), ["M-result"]);
  assert.deepEqual((await ask({ serious: "fails" })).results.map((f) => f.id), ["M-new"]);
  const first = await ask({ limit: "3" });
  assert.deepEqual([first.total, first.next, (await ask({ limit: "3", page: "2" })).next], [4, 2, null]);
  assert.deepEqual([(await ask({ paper: "arXiv:1503.02159" })).total, (await ask({ paper: "1503.0215" })).total], [4, 0], "a paper is named by its whole number");
  assert.doesNotMatch(JSON.stringify(await ask({})), /example\.edu|secret/);
  for (const q of [{ since: "yesterday" }, { limit: "0" }, { page: "1.5" }, { kind: "all" }, { serious: "wrong" }]) await assert.rejects(ask(q), { status: 400 });
});

test("home finds a usable step beyond the first page and drops it when the archive catches up", async () => {
  const {DatabaseSync} = await import("node:sqlite");
  const {readFileSync} = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/public.sql", import.meta.url), "utf8"));
  db.exec("INSERT INTO publications VALUES (1,'batch','{}',1)");
  const e = env();
  e.DB = {prepare: q => ({bind: (...args) => ({
    first: () => db.prepare(q).get(...args), all: () => ({results: db.prepare(q).all(...args)})
  })})};
  function add(id, kind, content, status={}) {
    db.prepare("INSERT INTO revisions VALUES (?,'r',?,?,?,?,1)").run(id,kind,id,
      JSON.stringify({id,revision:"r",kind,content}),JSON.stringify(status));
    db.prepare("INSERT INTO heads VALUES (?,'r')").run(id);
  }
  function mission(id, steps) {
    add(id,"question",{title:id,field:"Statistics",opportunity:{},
      mission:{milestones:steps.map(s=>({title:"Step "+s.id,evidence:["argument"],...s}))}},
      {question_disposition:"available"});
  }
  function evidence(id, step, accepted) {
    const record = id+"-"+step;
    add(record,"investigation",{milestone:{id:step}});
    db.prepare("INSERT INTO relations VALUES (?,'r','explores',?,'r','revision investigated')").run(record,id);
    if (accepted) add("decision-"+record,"review_decision",{target:{id:record,revision:"r"},referee_round:{verdict:"accept"}});
  }
  for (let n=0;n<26;n++) {
    mission("finished"+n,[{id:"m1"}]);
    evidence("finished"+n,"m1",true);
  }
  mission("pending",[{id:"m1"},{id:"m2",depends_on:["m1"]}]);
  evidence("pending","m1",false);
  mission("ready",[{id:"m1"},{id:"m2",depends_on:["m1"]}]);
  evidence("ready","m1",true);
  const section = async () => (await (await homePage(e)).text()).split("<h2>Open missions</h2>")[1].split("</section>")[0];
  const before = await section();
  assert.match(before, /href="\/missions\/ready"/);
  assert.match(before, /Step m2/);
  assert.doesNotMatch(before,/finished|pending/);
  evidence("ready","m2",true);
  const after = await section();
  assert.doesNotMatch(after,/finished|pending|ready/);
  assert.match(after,/href="\/tasks"/);
  db.close();
});
