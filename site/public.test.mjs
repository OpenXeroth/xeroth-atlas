import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { homePage, papersPage, paperPage, findingsPage } from "./public.mjs";

const hash = (o) => createHash("sha256").update(JSON.stringify(o)).digest("hex");
function env({ extraProofs = [], version = "1503.02159v1" } = {}) {
  const objects = new Map();
  const put = (o) => { const h = hash(o); objects.set("collections/aether/" + h + ".gz", gzipSync(JSON.stringify(o))); return h; };
  const rows = [
    { key: "claims/c002", suffix: "b", kind: "claim", title: "Second", fields: { statement: "The second claim.", location: "Theorem 2" } },
    { key: "claims/c001", suffix: "a", kind: "claim", title: "First", fields: { statement: "The first claim, $x^2$.", location: "Theorem 1" } },
    { key: "results/p001", suffix: "c", kind: "proof", title: "Theorem 1", fields: { claim: "c001", type: "proof", title: "Theorem 1 in Lean" } },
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
    authors_told: "secret", found_by: "secret" }] };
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
  assert.match(html, /Reported concerns/);
  assert.match(html, /Theorem 2 uses half the phase/);
  assert.match(html, /By a calculation rerun from its recorded code: Rerun gives 0.42/);
  assert.ok(html.indexOf("The first claim") < html.indexOf("The second claim"), "claims in the paper's order");
  assert.match(html, /data-status=proved id=c001/);
  assert.match(html, /data-status=error id=c002/);
  assert.doesNotMatch(html, /lean-agent|Captain|secret/);
});

test("an unread paper is a 404", async () => {
  await assert.rejects(paperPage(env(), "9999.99999"), /not read this paper/);
});

test("home retains paper evidence and reports unavailable missions when the writer is missing", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const e = env();
  const papers = await (await papersPage(e, new URLSearchParams())).text();
  assert.match(papers, /1 paper</);
  assert.match(papers, /1 reported concern/);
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
  assert.match(html,/View claim and sources/);
});

test("reading one concern or claim gives a public question with the right source", async () => {
  const r = await paperPage(env(), "1503.02159");
  assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
  const html = await r.text();
  assert.match(html, /href=#concerns>Explore 1 concern/);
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
