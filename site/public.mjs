// The public face of Atlas: home, papers, a paper, findings, taking part and about.
// Every page is built from the records Atlas already keeps; nothing here is hand-written per paper.
import { esc, link, mathText, page, url } from "./views.mjs";
import { paperGroups, paperRows } from "./aether.mjs";
import { proofFeed } from "./proof-returns.mjs";
import { query } from "./api.mjs";
import { missionList } from "./missions.mjs";
import { insist } from "./record.mjs";

const LEDGER = "admin/feed/gcs/aether-xeroth-atlas-merlin/merlin/current.json";
const MACHINE = ["lean_kernel", "rerun_calculation", "mission_checker"];
const CHECKS = {
  lean_kernel: "a proof checked by the Lean proof assistant",
  rerun_calculation: "a calculation rerun from its recorded code",
  mission_checker: "Atlas's milestone checker",
  two_ai_sessions: "two independent AI readings",
  one_ai_session: "one AI reading",
  moderator: "a moderator",
};
// arXiv's primary categories in plain words. An unlisted code is shown as arXiv gives it.
const FIELDS = {
  "math-ph": "Mathematical physics", "math.MP": "Mathematical physics", "math.AP": "Partial differential equations",
  "math.PR": "Probability", "math.ST": "Statistics", "stat.TH": "Statistics", "stat.ML": "Machine learning",
  "stat.ME": "Statistical methods", "stat.AP": "Applied statistics", "stat.CO": "Statistical computing",
  "cs.LG": "Machine learning", "cs.AI": "Artificial intelligence", "cs.CV": "Computer vision", "cs.CL": "Language",
  "cs.IT": "Information theory", "math.IT": "Information theory", "cs.DS": "Algorithms", "cs.CC": "Computational complexity",
  "cs.CR": "Security and privacy", "cs.FL": "Formal languages", "cs.NE": "Neural computing", "cs.SY": "Control",
  "eess.SP": "Signal processing", "eess.IV": "Image processing", "eess.SY": "Control", "math.OC": "Optimisation",
  "math.NA": "Numerical analysis", "cs.NA": "Numerical analysis", "math.FA": "Functional analysis", "math.CA": "Analysis",
  "math.GR": "Group theory", "math.RA": "Algebra", "math.CO": "Combinatorics", "math.MG": "Geometry", "math.DG": "Geometry",
  "math.GM": "Mathematics", "math.SP": "Spectral theory", "math.DS": "Dynamical systems", "math.NT": "Number theory",
  "physics.optics": "Optics", "physics.class-ph": "Classical physics", "physics.comp-ph": "Computational physics",
  "physics.ao-ph": "Atmospheric physics", "physics.geo-ph": "Geophysics", "physics.data-an": "Data analysis",
  "physics.acoustics": "Acoustics", "physics.app-ph": "Applied physics", "physics.ins-det": "Instruments",
  "physics.flu-dyn": "Fluid dynamics", "cond-mat.dis-nn": "Disordered systems", "cond-mat.stat-mech": "Statistical mechanics",
  "cond-mat.mtrl-sci": "Materials", "cond-mat.mes-hall": "Condensed matter", "cond-mat.soft": "Soft matter",
  "quant-ph": "Quantum physics", "gr-qc": "Gravitation", "hep-th": "High-energy theory", "hep-ph": "Particle physics",
  "astro-ph.IM": "Astronomical instruments", "astro-ph.CO": "Cosmology", "astro-ph.GA": "Galaxies",
  "astro-ph.SR": "Stars", "astro-ph.EP": "Planets", "astro-ph.HE": "High-energy astrophysics", "q-bio.NC": "Neuroscience",
  "nlin.CD": "Chaos", "econ.EM": "Econometrics",
};
const SEVERITY = { "headline result": 0, "main result": 0, "secondary result": 1, "supporting result": 2 };
export const fieldName = (code) => FIELDS[code] || code || "Unclassified";

let ledgerCache = null;
// Merlin's admitted findings, with only the fields that describe the science.
export async function findings(env) {
  if (ledgerCache && Date.now() - ledgerCache.at < 60000) return ledgerCache.list;
  const o = await env.STAGING?.get(LEDGER);
  const list = o
    ? ((await o.json()).ledger || []).map((e) => ({
        id: e.id, kind: e.kind, paper: e.paper, paper_title: e.paper_title, authors: e.authors, result: e.result,
        severity: e.severity, headline: e.headline, paper_says: e.paper_says, truth: e.truth, how_shown: e.how_shown,
        consequences: e.consequences, admitted: e.admitted,
        claims: (e.sources || []).map((s) => /\/claims\/(c\d+)\.txt$/.exec(String(s))?.[1]).filter(Boolean),
        checks: (e.checks || []).filter((c) => c && CHECKS[c.kind]).map((c) => ({ kind: c.kind, detail: c.detail || "" })),
      }))
    : [];
  ledgerCache = { at: Date.now(), list };
  return list;
}
const machineChecked = (f) => f.checks.some((c) => MACHINE.includes(c.kind));
const base = (v) => String(v || "").replace(/v\d+$/, "");
const plural = (n, one, many = one + "s") => n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
const authorsLine = (a) => !a?.length ? "" : a.length <= 4 ? a.join(", ") : a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " others";

function checkLine(f) {
  const kinds = [...new Set(f.checks.map((c) => c.kind))];
  return "Checked by " + kinds.map((k) => CHECKS[k]).join(", ");
}

function findingCard(f, withPaper) {
  return "<article class=finding id=" + esc(f.id) + "><p class=finding-kind data-kind=" + esc(f.kind) + ">" +
    (f.kind === "error" ? "Error" : "New result") + (f.result ? " in " + esc(f.result) : "") +
    (machineChecked(f) ? " · machine-checked" : "") + "</p>" +
    (withPaper ? "<h3>" + link("/papers/" + url(base(f.paper)) + "#" + f.id, f.paper_title || f.paper) + "</h3>" : "") +
    "<p class=finding-headline>" + mathText(f.headline || "") + "</p>" +
    (withPaper ? "" :
      "<dl class=finding-detail><dt>What the paper says</dt><dd>" + mathText(f.paper_says || "") + "</dd>" +
      "<dt>What Atlas found</dt><dd>" + mathText(f.truth || "") + "</dd>" +
      "<dt>How it was shown</dt><dd>" + mathText(f.how_shown || "") + "</dd>" +
      (f.consequences ? "<dt>What depends on it</dt><dd>" + mathText(f.consequences) + "</dd>" : "") +
      "<dt>How it was checked</dt><dd><ul>" + f.checks.map((c) => "<li>By " + esc(CHECKS[c.kind]) + ": " + mathText(c.detail) + "</li>").join("") + "</ul></dd></dl>" +
      (f.claims.length ? "<p class=finding-meta>Claims it concerns: " + f.claims.map((c) => link("/papers/" + url(base(f.paper)) + "?record=" + url("claims/" + c), c)).join(", ") +
        ". To dispute this finding, open a claim and choose Report an error.</p>" : "")) +
    (withPaper ? "<p class=finding-meta>" + esc(checkLine(f)) + "</p>" : "") + "</article>";
}

// A paper's own results: what was proved, calculated or measured, keyed by the claim each tests.
function resultStatus(r, proof) {
  if (r.fields.withdrawal) return ["withdrawn", "Withdrawn"];
  const t = r.fields.type || r.kind;
  if (t === "proof") {
    if (proof === "Proved") return ["proved", "Proved in Lean"];
    if (proof === "Disproved") return ["error", "Disproved in Lean"];
    return ["open", "Stated in Lean, not yet proved"];
  }
  if (r.check_output || t === "calculation") return ["calc", "Checked by calculation"];
  if (t === "measurement" || t === "comparison") return ["calc", "Compared with measurement"];
  return ["open", "Recorded"];
}

export async function paperPage(env, slug, sp = new URLSearchParams()) {
  if (sp.has("record") || sp.get("view") === "files") return paperRecordPage(env, slug, sp);
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read this paper", 404);
  const { group: g, rows } = d;
  const [all, feed] = await Promise.all([findings(env), proofFeed(env)]);
  const mine = all.filter((f) => base(f.paper) === base(g.paper_version || g.slug));
  const proofs = new Map();
  for (const t of feed.rows)
    for (const p of t.papers || [])
      if (base(p.paper) === base(g.paper_version || g.slug) && p.result) proofs.set(p.result, t.status);
  const byId = (a, b) => a.key.localeCompare(b.key, "en", { numeric: true });
  const claims = rows.filter((r) => r.kind === "claim").sort(byId);
  const results = rows.filter((r) => r.key.startsWith("results/")).sort(byId);
  const gaps = rows.filter((r) => r.kind === "gap");
  const errors = mine.filter((f) => f.kind === "error"), discoveries = mine.filter((f) => f.kind !== "error");
  const record = (r) => "/papers/" + url(g.slug) + "?record=" + url(r.key);

  const claimBlock = (c) => {
    const id = c.key.split("/")[1];
    const tests = results.filter((r) => r.fields.claim === id);
    const flagged = errors.filter((f) => f.claims.includes(id));
    const states = tests.map((r) => resultStatus(r, proofs.get(r.key.split("/")[1])));
    const lead = c.fields.withdrawal ? ["withdrawn", "Withdrawn by Atlas"] : flagged.length ? ["error", "Error found"] :
      states.find((s) => s[0] === "proved") || states.find((s) => s[0] === "calc") || states[0] || ["none", "Not yet checked"];
    return "<li class=claim data-status=" + lead[0] + " id=" + esc(id) + "><p class=claim-status>" + esc(lead[1]) +
      (c.fields.location ? " <span>" + esc(c.fields.location) + "</span>" : "") + "</p>" +
      "<p class=claim-text>" + mathText(c.fields.statement || c.title) + "</p>" +
      (c.fields.withdrawal ? "<p class=claim-note>" + esc(c.fields.withdrawal) + "</p>" : "") +
      flagged.map((f) => "<p class=claim-note>" + link("#" + f.id, "Atlas found an error here") + ": " + mathText(f.headline) + "</p>").join("") +
      (tests.length ? "<ul class=claim-tests>" + tests.map((r, i) =>
        "<li>" + esc(states[i][1]) + ": " + link(record(r), r.fields.title || r.title) +
        (r.fields.correspondence && /differs|as proved/i.test(r.fields.correspondence) && r.fields.note ? "<p>" + mathText(r.fields.note) + "</p>" : "") +
        "</li>").join("") + "</ul>" : "") + "</li>";
  };
  const proved = [...proofs.values()].filter((s) => s === "Proved").length;
  const current = claims.filter((c) => !c.fields.withdrawal);
  return page(g.title,
    "<p class=crumb>" + link("/papers", "Papers") + "</p>" +
    "<h1 class=paper-title>" + mathText(g.title) + "</h1>" +
    "<p class=paper-meta>" + esc(authorsLine(g.authors)) + (g.published ? " · " + esc(g.published.slice(0, 4)) : "") +
    " · " + esc(fieldName(g.category)) + " · " + link("https://arxiv.org/abs/" + (g.paper_version || g.slug.replace("_", "/")), "arXiv " + (g.paper_version || g.slug)) + "</p>" +
    "<p class=paper-summary>Atlas recorded " + plural(current.length, "claim") + " from this paper" +
    (proved ? ", proved " + plural(proved, "statement") + " in Lean" : "") +
    (errors.length ? " and found " + plural(errors.length, "error") : "") + ".</p>" +
    (errors.length ? "<section><h2>Errors Atlas found</h2>" + errors.map((f) => findingCard(f, false)).join("") + "</section>" : "") +
    (discoveries.length ? "<section><h2>New results from this paper</h2>" + discoveries.map((f) => findingCard(f, false)).join("") + "</section>" : "") +
    "<section><h2>What the paper claims</h2><ol class=claims>" + current.map(claimBlock).join("") + "</ol></section>" +
    (gaps.length ? "<section><h2>What Atlas could not check</h2><ul>" + gaps.map((r) => "<li>" + mathText(r.fields.reason || r.title) + "</li>").join("") + "</ul></section>" : "") +
    (claims.length > current.length ? "<section><h2>Withdrawn by Atlas</h2><ol class=claims>" + claims.filter((c) => c.fields.withdrawal).map(claimBlock).join("") + "</ol></section>" : "") +
    "<section class=paper-foot><h2>If you wrote this paper</h2><p>If Atlas is wrong about your paper, " + link("/take-part", "create an account") +
    ", open the claim or finding and choose Report an error. A referee assesses the report and the decision is published with the record.</p><p>" +
    link("/papers/" + url(g.slug) + "?view=files", "Every record and working file Atlas keeps for this paper") + "</p></section>");
}

export async function papersPage(env, sp) {
  const [groups, all] = await Promise.all([paperGroups(env), findings(env)]);
  const q = (sp.get("q") || "").trim().toLowerCase(), field = sp.get("field") || "";
  const errorsBy = new Map();
  for (const f of all) if (f.kind === "error") errorsBy.set(base(f.paper), (errorsBy.get(base(f.paper)) || 0) + 1);
  const fields = [...new Set(groups.map((g) => fieldName(g.category)))].sort();
  const shown = groups.filter((g) => (!field || fieldName(g.category) === field) &&
    (!q || (g.title + " " + (g.authors || []).join(" ") + " " + g.slug).toLowerCase().includes(q)))
    .sort((a, b) => String(b.published || "").localeCompare(String(a.published || "")) || a.title.localeCompare(b.title));
  return page("Papers", "<h1>Papers Atlas has read</h1><p class=lead>For each paper, Atlas records every claim it makes, where it is in the paper, and what checking it showed.</p>" +
    "<form class=filter action=/papers><label>Title, author or arXiv number<input type=search name=q value=\"" + esc(sp.get("q") || "") + "\"></label>" +
    "<label>Field<select name=field><option value=\"\">All fields</option>" + fields.map((f) => "<option" + (f === field ? " selected" : "") + ">" + esc(f) + "</option>").join("") + "</select></label><button>Show papers</button></form>" +
    "<p class=dim>" + plural(shown.length, "paper") + "</p><ul class=papers>" + shown.map((g) => {
      const e = errorsBy.get(base(g.paper_version || g.slug)) || 0;
      return "<li><a href=\"/papers/" + esc(url(g.slug)) + "\">" + mathText(g.title) + "</a><p>" + esc(authorsLine(g.authors)) +
        (g.published ? " · " + esc(g.published.slice(0, 4)) : "") + " · " + esc(fieldName(g.category)) + "</p><p>" +
        plural(g.counts?.claim || 0, "claim") + (e ? " · <strong class=has-error>" + plural(e, "error") + " found</strong>" : "") + "</p></li>";
    }).join("") + "</ul>");
}

export async function findingsPage(env, sp) {
  const all = await findings(env);
  const kind = sp.get("kind") === "new" ? "discovery" : "error";
  const machine = sp.get("checked") === "machine";
  const list = all.filter((f) => f.kind === kind && (!machine || machineChecked(f)))
    .sort((a, b) => String(b.admitted || "").localeCompare(String(a.admitted || "")));
  const errors = all.filter((f) => f.kind === "error");
  const tab = (href, label, on) => on ? "<strong>" + esc(label) + "</strong>" : link(href, label);
  return page("Findings", "<h1>What Atlas found</h1><p class=lead>Errors in published papers and new results, each with how it was checked. An error is listed once two independent AI readings agree on it with quotations from the paper; machine-checked errors were also confirmed by a Lean proof or a rerun calculation.</p>" +
    "<p class=tabs>" + tab("/findings", "Errors (" + errors.length.toLocaleString("en-GB") + ")", kind === "error" && !machine) +
    tab("/findings?checked=machine", "Machine-checked errors (" + errors.filter(machineChecked).length + ")", machine) +
    tab("/findings?kind=new", "New results (" + all.filter((f) => f.kind !== "error").length + ")", kind !== "error") + "</p>" +
    (all.length ? list.slice(0, 200).map((f) => findingCard(f, true)).join("") + (list.length > 200 ? "<p class=dim>Showing the 200 most recent. " + link("/papers", "Browse by paper") + " for the rest.</p>" : "")
      : "<p>The findings list is being collected. " + link("/papers", "Browse the papers") + " meanwhile.</p>"));
}

export async function homePage(env) {
  const [groups, all, feed, missions] = await Promise.all([paperGroups(env), findings(env), proofFeed(env),
    query(env, "questions", new URLSearchParams({ limit: "100" })).then(async (r) => ({ results: await missionList(env, r.results) })).catch((e) => { console.error("home: missions unreadable", e.stack || e); return { results: [] }; })]);
  const papers = new Set(groups.map((g) => base(g.paper_version || g.slug)));
  const proved = feed.rows.filter((t) => t.status === "Proved" && (t.papers || []).some((p) => papers.has(base(p.paper)))).length;
  const claims = groups.reduce((n, g) => n + (g.counts?.claim || 0), 0);
  const errors = all.filter((f) => f.kind === "error");
  const open = (missions.results || []).filter((m) => m.disposition === "available");
  const weight = (f) => SEVERITY[f.severity] ?? 3;
  const latest = errors.filter(machineChecked)
    .sort((a, b) => weight(a) - weight(b) || String(b.admitted || "").localeCompare(String(a.admitted || ""))).slice(0, 4);
  return page("Atlas checks published science",
    "<section class=hero><h1>Atlas checks published science, one claim at a time.</h1>" +
    "<p class=lead>Atlas reads research papers, writes down exactly what each one claims, and checks the claims with Lean proofs, calculations and measurements. It records what holds, what is wrong and what nobody can yet say. Researchers and their AI assistants do the work and earn a research certificate for each accepted result.</p>" +
    "<p class=tally>So far Atlas has read " + link("/papers", plural(groups.length, "paper")) + ", recorded " + plural(claims, "claim") +
      ", proved " + plural(proved, "statement") + " from them in Lean and found " + link("/findings", plural(errors.length, "error")) +
      ", " + errors.filter(machineChecked).length.toLocaleString("en-GB") + " of them confirmed by machine. " + link("/missions", plural(open.length, "research mission")) + " are open.</p></section>" +
    (latest.length ? "<section><h2>Recent errors, confirmed by machine</h2>" + latest.map((f) => findingCard(f, true)).join("") + "<p>" + link("/findings", "All findings") + "</p></section>" : "") +
    "<section><h2>Open missions</h2><ul class=papers>" + open.slice(0, 4).map((m) => "<li>" + link(m.url, m.title) + "<p>" + esc(m.field || "") + " · " +
      plural(m.milestones || 0, "milestone") + " · " + (m.milestones_with_evidence || 0) + " done</p></li>").join("") + "</ul><p>" + link("/missions", "All missions") + "</p></section>" +
    "<section class=steps><h2>Take part</h2><ol><li><strong>Create an account</strong> with your email and a passkey.</li><li><strong>Pick a milestone</strong> from a mission or a paper.</li><li><strong>Work it with your AI assistant</strong>, using Atlas's instructions, and submit the evidence. Once a reviewer accepts it you earn a research certificate.</li></ol><p>" +
    link("/take-part", "How taking part works") + "</p></section>" +
    "<section><h2>For AI assistants</h2><p>Add the connector <code>https://atlas.xeroth.ai/mcp</code> to Claude or another assistant, sign in with your passkey when asked, and say <em>start</em>. " + link("/llms.txt", "Instructions for assistants") + ".</p></section>");
}

export function takePartPage() {
  return page("Take part", "<h1>Take part in Atlas</h1><p class=lead>Anyone can do research on Atlas with an AI assistant. You choose the work, your assistant follows Atlas's instructions, and a reviewer checks the result before it is published under your name.</p>" +
    "<section class=steps><h2>How it works</h2><ol>" +
    "<li><strong>Create an account.</strong> " + link("/account/email", "Register with your email and a passkey") + ". Doing research needs no identity check; claiming a certificate asks for a short sanctions check.</li>" +
    "<li><strong>Connect your assistant.</strong> In Claude, add the connector <code>https://atlas.xeroth.ai/mcp</code> and sign in with your passkey when asked. Or copy a task from its page into any chat.</li>" +
    "<li><strong>Pick a milestone.</strong> " + link("/missions", "Missions") + " are open research questions broken into checkable steps: a Lean proof, a calculation, a counterexample, a literature search.</li>" +
    "<li><strong>Submit the evidence.</strong> Your assistant submits it through the connector, or you submit it on the milestone's page. You are responsible for your assistant's work.</li>" +
    "<li><strong>Review.</strong> A referee checks that the evidence answers the milestone. Accepted evidence is published with your name.</li>" +
    "<li><strong>Your certificate.</strong> Each accepted result earns a research certificate: a unique token that records the result and points to it in the public record. You can claim it to your own wallet.</li></ol></section>" +
    "<section><h2>Other ways to contribute</h2><ul><li>Report an error in a claim or finding: open it from its paper page and choose Report an error.</li><li>" + link("/missions/propose", "Propose a mission") + " from a paper or an open question.</li><li>" + link("/review-desk", "Become a referee") + ".</li></ul></section>" +
    "<p>" + link("/account", "Sign in to your account") + " · " + link("/certificates", "About certificates") + "</p>");
}

export function aboutPage() {
  return page("About Atlas", "<h1>About Atlas</h1>" +
    "<p class=lead>Atlas is a public scientific record run by Xeroth AI Limited. It records what published papers claim and what checking those claims shows, so that anyone, including an AI assistant, can see exactly what is established and what is not.</p>" +
    "<section><h2>Why Atlas exists</h2><p>AI systems now write proofs and calculations faster than people can read them. Atlas keeps each result tied to the exact words of its source, the premises it uses and the check that supports it, so a result can be trusted without anyone having to take a model's word for it.</p></section>" +
    "<section><h2>How a claim is checked</h2><ul><li><strong>Reading.</strong> An AI reader quotes each claim from the paper's source, with its location, premises and range of validity.</li>" +
    "<li><strong>Proof.</strong> A statement is written in the Lean proof language and proved; the Lean kernel checks the proof. A proof shows a consequence of stated premises, not that a model describes nature.</li>" +
    "<li><strong>Calculation and measurement.</strong> A number is recomputed from recorded code, or compared with a published measurement.</li>" +
    "<li><strong>Errors.</strong> An error is recorded when two independent AI readings agree on it with quotations; machine-checked errors are also confirmed by a proof or a rerun calculation.</li>" +
    "<li><strong>Can't say.</strong> When a claim cannot be checked, Atlas says so and records why.</li></ul></section>" +
    "<section><h2>The rules Atlas keeps</h2><ul><li>Results are never collapsed into a single verdict or score.</li><li>Every number is tied to its source.</li><li>\"Can't say\" is an answer.</li><li>The record is never overwritten: a correction supersedes the old entry, which stays readable.</li></ul></section>" +
    "<section><h2>Who runs it</h2><p>Atlas is maintained by Graham Wallington for Xeroth AI Limited, registered in England and Wales, company number 15994337. To dispute a claim or a finding, open it on its paper's page and choose Report an error; a referee assesses the report and the decision is published.</p><p>Atlas's software and proof tooling are released under the Apache 2.0 licence and its own research text under CC BY 4.0. Quoted papers keep their original terms. " +
    link("https://github.com/OpenXeroth/xeroth-atlas", "Source code") + "</p></section>");
}

const LABELS = [["statement", "Statement"], ["location", "Where in the paper"], ["premises", "Premises"], ["regime", "Where it applies"],
  ["claim", "Claim it tests"], ["correspondence", "How it matches the paper"], ["note", "Note"], ["theorem", "Lean theorem"],
  ["quantity", "Quantity"], ["units", "Units"], ["reported_value", "Value the paper reports"], ["computed", "Value Atlas computed"],
  ["outcome", "Outcome"], ["reason", "Reason"], ["finding", "Finding"], ["supersedes", "Replaces"], ["withdrawal", "Withdrawn"],
  ["contributor", "Contributor"], ["accepted_at", "Accepted"], ["verdict", "Verdict"]];
const KINDS = { claim: "Claim", proof: "Proof", calculation: "Calculation", measurement: "Measurement", gap: "Gap",
  "paper review": "Reading report", "research report": "Formalisation report", "paper artifact": "Lean source",
  "Captain mission": "Proof work", "Captain review": "Proof review", "proof receipt": "Lean proof receipt", "check output": "Calculation output" };
const kindName = (k) => KINDS[k] || k;
const prose = (t) => String(t || "").split(/\n{2,}/).map((p) => "<p>" + mathText(p.trim()) + "</p>").join("");

// One record of a paper, in plain words, with the evidence it carries.
export async function paperRecordPage(env, slug, sp) {
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read this paper", 404);
  const { group: g, rows } = d;
  const top = "<p class=crumb>" + link("/papers", "Papers") + " / " + link("/papers/" + url(g.slug), g.title) + "</p>";
  if (sp.get("view") === "files") {
    const groups = new Map();
    for (const r of [...rows].sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }))) {
      const k = kindName(r.kind);
      groups.set(k, [...(groups.get(k) || []), r]);
    }
    return page("Records for " + g.title, top + "<h1>Every record Atlas keeps for this paper</h1>" +
      [...groups].map(([k, list]) => "<h2>" + esc(k) + " (" + list.length + ")</h2><ul class=papers>" + list.map((r) =>
        "<li>" + link("/papers/" + url(g.slug) + "?record=" + url(r.key), r.fields.title || (r.title === r.key ? r.key.split("/").pop() : r.title)) +
        (r.fields.withdrawal ? "<p>Withdrawn</p>" : "") + "</li>").join("") + "</ul>").join(""));
  }
  const key = sp.get("record") || "";
  const r = rows.find((x) => x.key === key);
  insist(r, "This paper has no such record", 404);
  if (sp.has("download")) {
    insist(r.file?.text, "No file is kept for this record", 404);
    return new Response(r.file.text, { headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff",
      "content-disposition": 'attachment; filename="' + r.path.split("/").pop().replace(/[^a-z0-9_.-]/gi, "_") + '"' } });
  }
  const feed = await proofFeed(env);
  const id = r.key.split("/")[1];
  const proofs = feed.rows.filter((t) => (t.papers || []).some((p) => base(p.paper) === base(g.paper_version || g.slug) &&
    (r.key.startsWith("results/") ? p.result === id : r.key.startsWith("claims/") && (p.claims || []).includes(id))));
  const f = r.fields;
  const fieldRows = LABELS.filter(([k]) => f[k]).map(([k, label]) => "<dt>" + esc(label) + "</dt><dd>" +
    (k === "claim" ? f.claim.split(/[,\s]+/).filter(Boolean).map((c) => link("/papers/" + url(g.slug) + "#" + c, c)).join(", ") : mathText(f[k])) + "</dd>").join("");
  return page(r.fields.title || r.title, top + "<p class=paper-meta>" + esc(kindName(r.kind)) + "</p><h1 class=paper-title>" +
    mathText(f.title || (r.title === r.key ? r.key.split("/").pop() : r.title)) + "</h1>" +
    (fieldRows ? "<dl class=finding-detail>" + fieldRows + "</dl>" : "") +
    (proofs.length ? "<h2>Lean proof</h2><ul>" + proofs.map((t) => "<li>" + mathText(t.title || t.theorem || "Lean statement") + ": <strong>" +
      esc(t.status === "Proved" ? "proved" : t.status === "Disproved" ? "disproved" : "not yet proved") + "</strong>" +
      (t.theorem ? " · Lean theorem <code>" + esc(t.theorem) + "</code>" : "") +
      ((t.submissions || []).find((s) => s.status === "ACCEPTED") ? " · proof by " + esc(t.submissions.find((s) => s.status === "ACCEPTED").author) : "") +
      "</li>").join("") + "</ul><p>" + link("/papers/" + url(g.slug) + "?view=files", "The Lean source files are listed with this paper's records") + "</p>" : "") +
    (r.check_output ? "<h2>Calculation output</h2><pre>" + esc(r.check_output) + "</pre>" : "") +
    (f.account ? "<section class=report>" + prose(f.account) + "</section>" : "") +
    (r.file ? "<p>" + link("/papers/" + url(g.slug) + "?record=" + url(r.key) + "&download=1", "Download " + r.path.split("/").pop()) + " (" + esc(r.file.license) + ")</p>" : "") +
    (r.id ? "<section class=paper-foot><h2>Think this is wrong?</h2><p>" + link("/contribute?task_type=18&record=" + url(r.id), "Report an error in this record") +
      ". Sign in or create an account first; a referee assesses the report and the decision is published with this record.</p></section>" : "") +
    "<p>" + link("/papers/" + url(g.slug), "Back to the paper") + "</p>");
}
