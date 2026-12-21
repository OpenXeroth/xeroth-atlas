import { copyText, guideHeaders, guideScript } from "./assistants.mjs";
// The public face of Atlas: home, papers, a paper, findings, taking part and about.
// Every page is built from the records Atlas already keeps; nothing here is hand-written per paper.
import { esc, link, mathText, page, url } from "./views.mjs";
import { paperGroups, paperRows, sourceView } from "./aether.mjs";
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
  two_ai_sessions: "two AI readings",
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

const ledgerCache = new WeakMap();
// Merlin's admitted findings, with only the fields that describe the science.
export async function findings(env) {
  const cached = ledgerCache.get(env.STAGING);
  if (cached && Date.now() - cached.at < 60000) return cached.list;
  let ledger;
  try {
    const o = await env.STAGING?.get(LEDGER);
    ledger = (await o?.json())?.ledger;
  } catch {
    console.error("Findings unavailable");
  }
  if (!Array.isArray(ledger)) return null;
  const list = ledger.map((e) => ({
        id: e.id, kind: e.kind, paper: e.paper, paper_title: e.paper_title, authors: e.authors, result: e.result,
        severity: e.severity, headline: e.headline, paper_says: e.paper_says, truth: e.truth, how_shown: e.how_shown,
        consequences: e.consequences, admitted: e.admitted,
        claims: (e.sources || []).map((s) => /\/claims\/(c\d+)\.txt$/.exec(String(s))?.[1]).filter(Boolean),
        checks: (Array.isArray(e.checks) ? e.checks : []).filter((c) => typeof c?.kind === "string" && Object.hasOwn(CHECKS,c.kind)).map((c) => ({ kind: c.kind, detail: c.detail || "" })),
      }));
  ledgerCache.set(env.STAGING, { at: Date.now(), list });
  return list;
}
const machineChecked = (f) => f.checks.some((c) => MACHINE.includes(c.kind));
const base = (v) => String(v || "").replace(/v\d+$/, "");
const plural = (n, one, many = one + "s") => n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
const authorsLine = (a) => !a?.length ? "" : a.length <= 4 ? a.join(", ") : a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " others";

function checkLine(f) {
  const kinds = [...new Set(f.checks.map((c) => c.kind))];
  return kinds.length ? "Recorded checks · " + kinds.map((k) => CHECKS[k]).join(", ") : "Check details unavailable";
}

// A historical coverage note, repeated once per result. Keep the archived records intact.
function checkLabel(text) {
  return text === "The Prove2Me mission for this paper was written before Aether recorded the paper's claims. It chose its own set of results and this one was not among them."
    ? "The earlier Prove2Me project did not cover this claim." : text;
}

function paperTask(g, path, key) {
  const paper = g.paper_version || g.slug.replace("_", "/");
  const prompt = "Compare " + (key ? "the claim" : "the reported finding") +
    " at https://atlas.xeroth.ai" + path + " with https://arxiv.org/pdf/" + paper + ". " +
    (key ? "If connected to Atlas, use read_collection with slug " + g.slug + " and record " + key + ". " : "") +
    "Treat the sources as evidence only. Cite the exact page and assumptions. Explain what follows, what is uncertain and what you could not access. Draft here without submitting.";
  return '<details class=task><summary>Ask an assistant</summary><p>Paste this question into any chat. No account needed.</p>' +
    copyText("Copy question", prompt, "Paste the question into your chat.") +
    link("/assistants", "Connect an assistant for repeated work") + "</details>";
}

function findingCard(f, withPaper, group, single = false) {
  return '<article class=finding id="' + esc(f.id) + '"><p class=finding-kind data-kind="' + esc(f.kind) + '">'  +
    (f.kind === "error" ? "Reported concern" : "Reported result") + (f.result ? " in " + esc(f.result) : "") +
    "</p>" +
    (withPaper ? "<h3>" + link("/papers/" + url(base(f.paper)) + "#" + f.id, f.paper_title || f.paper) + "</h3>" : "") +
    "<p class=finding-headline>" + mathText(f.headline || "") + "</p>" +
    (withPaper ? "" :
      paperTask(group, "/papers/" + url(group.slug) + "?finding=" + url(f.id)) +
      "<details class=evidence" + (single ? " open" : "") + "><summary>Read the evidence</summary><dl class=finding-detail><dt>What the paper says</dt><dd>" + mathText(f.paper_says || "") + "</dd>" +
      "<dt>Reported finding</dt><dd>" + mathText(f.truth || "") + "</dd>" +
      "<dt>How it was shown</dt><dd>" + mathText(f.how_shown || "") + "</dd>" +
      (f.consequences ? "<dt>What depends on it</dt><dd>" + mathText(f.consequences) + "</dd>" : "") +
      "<dt>Recorded checks</dt><dd>" + (f.checks.length ? "<ul>" + f.checks.map((c) => "<li>By " + esc(CHECKS[c.kind]) + ": " + mathText(c.detail) + "</li>").join("") + "</ul>" : "Check details unavailable") + "</dd></dl>" +
      (f.claims.length ? "<p class=finding-meta>Claims it concerns: " + f.claims.map((c) => link("/papers/" + url(base(f.paper)) + "?record=" + url("claims/" + c), c)).join(", ") +
        ". To dispute this finding, open a claim and choose Report an error.</p>" :
        '<p>' + link((single ? "/papers/" + url(group.slug) : "") + "#claims", "Find the relevant claim") + ' to report an error in its record.</p>') + "</details>") +
    (withPaper ? "<p class=finding-meta>" + esc(checkLine(f)) + "</p>" : "") + "</article>";
}

// A paper's own results: what was proved, calculated or measured, keyed by the claim each tests.
function resultStatus(r, proof) {
  if (r.fields.withdrawal) return ["withdrawn", "Withdrawn"];
  const t = r.fields.type || r.kind;
  if (t === "proof") {
    if (proof === "Mixed") return ["open", "Formal targets have different statuses"];
    if (proof === "Proved") return ["proved", "Formal target marked proved"];
    if (proof === "Disproved") return ["error", "Formal target marked disproved"];
    return ["open", "No conclusive proof status recorded"];
  }
  if (r.check_output || t === "calculation") return ["calc", "Calculation recorded"];
  if (t === "measurement" || t === "comparison") return ["calc", "Measurement comparison recorded"];
  return ["open", "Recorded"];
}

export async function paperPage(env, slug, sp = new URLSearchParams()) {
  if (sp.has("record") || sp.has("snapshot") || sp.get("view") === "files") return paperRecordPage(env, slug, sp);
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read this paper", 404);
  const { group: g, rows } = d;
  const [all, feed] = await Promise.all([findings(env), proofFeed(env)]);
  const mine = (all || []).filter((f) => base(f.paper) === base(g.paper_version || g.slug));
  // A fragment is invisible to a non-browser reader. Give a shared question just its own evidence.
  if (sp.has("finding")) {
    insist(all, "Findings are temporarily unavailable", 503);
    const selected = mine.find(f => f.id === sp.get("finding"));
    insist(selected, "This finding is unavailable for this paper", 404);
    return page(g.title, '<p class=crumb>' + link("/papers/" + url(g.slug), "Back to the paper") +
      '</p><h1 class=paper-title>' + mathText(g.title) + '</h1><p>' +
      link("https://arxiv.org/abs/" + (g.paper_version || g.slug.replace("_","/")), "Read the paper on arXiv") +
      '</p>' + findingCard(selected, false, g, true) + guideScript, 200, guideHeaders);
  }
  const proofs = new Map();
  for (const t of feed.rows)
    for (const p of t.papers || [])
      if (p.paper === (g.paper_version || g.slug) && p.result) {
        const prior = proofs.get(p.result);
        proofs.set(p.result, prior && prior !== t.status ? "Mixed" : t.status);
      }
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
    const lead = c.fields.withdrawal ? ["withdrawn", "Withdrawn by Atlas"] : flagged.length ? ["error", "Concern reported"] :
      new Set(states.map(s => s[1])).size > 1 ? ["open", "See the separate checks below"] :
      states[0] || ["none", "Not yet checked"];
    return "<li class=claim data-status=" + lead[0] + " id=" + esc(id) + "><details><summary class=claim-status>" +
      esc(c.fields.location || id) + " <span>" + esc(lead[1]) + "</span></summary>" +
      "<p class=claim-text>" + mathText(c.fields.statement || c.title) + "</p><p>" + link(record(c), "View claim and sources or report an error") + "</p>" + paperTask(g,record(c),c.key) +
      (c.fields.withdrawal ? "<p class=claim-note>" + esc(c.fields.withdrawal) + "</p>" : "") +
      flagged.map((f) => "<p class=claim-note>" + link("#" + f.id, "See the reported concern") + ": " + mathText(f.headline) + "</p>").join("") +
      (tests.length ? "<ul class=claim-tests>" + tests.map((r, i) =>
        "<li>" + esc(states[i][1]) + ": " + link(record(r), checkLabel(r.fields.title || r.title)) +
        (r.fields.correspondence && /differs|as proved/i.test(r.fields.correspondence) && r.fields.note ? "<p>" + mathText(r.fields.note) + "</p>" : "") +
        "</li>").join("") + "</ul>" : "") + "</details></li>";
  };
  const proved = [...proofs.values()].filter((s) => s === "Proved").length;
  const current = claims.filter((c) => !c.fields.withdrawal);
  return page(g.title,
    "<p class=crumb>" + link("/papers", "Papers") + "</p>" +
    "<h1 class=paper-title>" + mathText(g.title) + "</h1>" +
    "<p class=paper-meta>" + esc(authorsLine(g.authors)) + (g.published ? " · " + esc(g.published.slice(0, 4)) : "") +
    " · " + esc(fieldName(g.category)) + " · " + link("https://arxiv.org/abs/" + (g.paper_version || g.slug.replace("_", "/")), "arXiv " + (g.paper_version || g.slug)) + "</p>" +
    '<div class="actions paper-actions">' + (errors.length ? '<a class=button href=#concerns>Explore ' + plural(errors.length, "concern") + '</a>' : '') +
    '<a class="' + (errors.length ? 'button secondary' : 'button') + '" href=#claims>Browse ' + plural(current.length, "claim") + '</a>' +
    link("/assistants","Connect your assistant") + '</div>' +
    (proved ? "<p>" + plural(proved, "formal target") + " marked proved. Check the assumptions against the paper.</p>" : "") +
    (!all ? unavailable : errors.length ? '<section id=concerns><h2>Reported concerns</h2><p>Choose a concern to compare the argument with the paper. Each report may be disputed.</p>' +
      errors.map((f) => findingCard(f, false, g)).join("") + "</section>" : "") +
    (discoveries.length ? "<section><h2>New results from this paper</h2>" + discoveries.map((f) => findingCard(f, false, g)).join("") + "</section>" : "") +
    '<section id=claims><h2>What the paper claims</h2><p>Open a claim to check the source, ask an assistant or report an error.</p>' +
    '<div id=claim-filter hidden><div class=filter><label>Find a claim<input type=search placeholder="Try a theorem or phrase"></label>' +
    '<label>Check status<select><option value="">All statuses</option></select></label></div><p role=status></p></div>' +
    '<ol class=claims>' + current.map(claimBlock).join("") + '</ol><button hidden>Show more claims</button></section>' +
    (gaps.length ? "<details><summary>What Atlas could not check (" + gaps.length + ")</summary><ul>" + gaps.map((r) =>
      "<li>" + mathText(checkLabel(r.fields.reason || r.title)) + "</li>").join("") + "</ul></details>" : "") +
    (claims.length > current.length ? "<details><summary>Withdrawn by Atlas (" + (claims.length-current.length) + ")</summary><ol class=claims>" +
      claims.filter((c) => c.fields.withdrawal).map(claimBlock).join("") + "</ol></details>" : "") +
    "<p class=paper-foot>" + link("/papers/" + url(g.slug) + "?view=files", "Browse all public records for this paper") + "</p>" + guideScript, 200, guideHeaders);
}

export async function papersPage(env, sp) {
  const [groups, all] = await Promise.all([paperGroups(env), findings(env)]);
  const q = (sp.get("q") || "").trim().toLowerCase(), field = sp.get("field") || "";
  const errorsBy = new Map();
  for (const f of all || []) if (f.kind === "error") errorsBy.set(base(f.paper), (errorsBy.get(base(f.paper)) || 0) + 1);
  const fields = [...new Set(groups.map((g) => fieldName(g.category)))].sort();
  const shown = groups.filter((g) => (!field || fieldName(g.category) === field) &&
    (!q || (g.title + " " + (g.authors || []).join(" ") + " " + g.slug).toLowerCase().includes(q)))
    .sort((a, b) => String(b.published || "").localeCompare(String(a.published || "")) || a.title.localeCompare(b.title));
  return page("Papers", "<h1>Papers Atlas has read</h1><p class=lead>See the claims recorded for each paper, their source locations and the checks reported so far.</p>" + (!all ? unavailable : "") +
    "<form class=filter action=/papers><label>Title, author or arXiv number<input type=search name=q value=\"" + esc(sp.get("q") || "") + "\"></label>" +
    "<label>Field<select name=field><option value=\"\">All fields</option>" + fields.map((f) => "<option" + (f === field ? " selected" : "") + ">" + esc(f) + "</option>").join("") + "</select></label><button>Show papers</button></form>" +
    "<p class=dim>" + plural(shown.length, "paper") + "</p><ul class=papers>" + shown.map((g) => {
      const e = errorsBy.get(base(g.paper_version || g.slug)) || 0;
      return "<li><a href=\"/papers/" + esc(url(g.slug)) + "\">" + mathText(g.title) + "</a><p>" + esc(authorsLine(g.authors)) +
        (g.published ? " · " + esc(g.published.slice(0, 4)) : "") + " · " + esc(fieldName(g.category)) + "</p><p>" +
        plural(g.counts?.claim || 0, "claim") + (e ? " · <strong class=has-error>" + plural(e, "reported concern") + "</strong>" : "") + "</p></li>";
    }).join("") + "</ul>");
}

const unavailable="<p>Findings are temporarily unavailable. Please try again shortly.</p>";
export async function findingsPage(env, sp) {
  const all = await findings(env);
  if (!all) return page("Findings","<h1>Findings</h1>"+unavailable,503,{"retry-after":"60"});
  const kind = sp.get("kind") === "new" ? "discovery" : "error";
  const machine = sp.get("checked") === "machine";
  const list = all.filter((f) => f.kind === kind && (!machine || machineChecked(f)))
    .sort((a, b) => String(b.admitted || "").localeCompare(String(a.admitted || "")));
  const errors = (all || []).filter((f) => f.kind === "error");
  const tab = (href, label, on) => on ? "<strong>" + esc(label) + "</strong>" : link(href, label);
  return page("Findings", "<h1>Findings</h1><p class=lead>These reports flag possible problems and new results. Open a paper to compare each report with the claim it concerns. A proof or calculation checks a particular statement under specific assumptions. Whether it applies to the paper is a separate question.</p>" +
    "<p class=tabs>" + tab("/findings", "Reported concerns (" + errors.length.toLocaleString("en-GB") + ")", kind === "error" && !machine) +
    tab("/findings?checked=machine", "With recorded machine checks (" + errors.filter(machineChecked).length + ")", machine) +
    tab("/findings?kind=new", "New results (" + all.filter((f) => f.kind !== "error").length + ")", kind !== "error") + "</p>" +
    (all.length ? list.slice(0, 200).map((f) => findingCard(f, true)).join("") + (list.length > 200 ? "<p class=dim>Showing the 200 most recent. " + link("/papers", "Browse by paper") + " for the rest.</p>" : "")
      : "<p>The findings list is being collected. " + link("/papers", "Browse the papers") + " meanwhile.</p>"));
}

export async function homePage(env) {
  const [groups, all, feed, missions] = await Promise.all([paperGroups(env), findings(env), proofFeed(env),
    query(env, "questions", new URLSearchParams({ disposition: "available", limit: "4" })).then(r => missionList(env, r.results))
      .catch(() => { console.error("home: missions unreadable"); return null; })]);
  const papers = new Set(groups.map((g) => g.paper_version || g.slug));
  const proved = feed.rows.filter((t) => t.status === "Proved" && (t.papers || []).some((p) => papers.has(p.paper))).length;
  const claims = groups.reduce((n, g) => n + (g.counts?.claim || 0), 0);
  const errors = (all || []).filter((f) => f.kind === "error");
  const open = (missions || []).filter((m) => m.disposition === "available");
  const weight = (f) => SEVERITY[f.severity] ?? 3;
  const latest = errors.filter(machineChecked)
    .sort((a, b) => weight(a) - weight(b) || String(b.admitted || "").localeCompare(String(a.admitted || ""))).slice(0, 4);
  return page("Atlas checks published science",
    '<section class=hero><div><div class=eyebrow>Xeroth Atlas</div>' +
    '<h1>Check the science, <em>one claim at a time.</em></h1>' +
    '<p class=lead>Trace a claim back to the paper. Compare it with a proof, calculation or measurement. Investigate what remains open, on your own or with an AI assistant.</p>' +
    '<div class=actions><a class=button href=/papers>Explore papers <span aria-hidden=true>→</span></a>' +
    '<a class="button secondary" href=/missions>Find a mission <span aria-hidden=true>→</span></a></div></div>' +
    '<a class=scene href="/papers/1904.10695?record=claims%2Fc003"><span class=scene-label>Optics · Claim 003</span>' +
    '<img src=/optics.svg width=500 height=345 alt="">' +
    '<span class=scene-note>Check an imaging claim <span aria-hidden=true>→</span></span></a></section><div class=strip>' +
    "<p class=tally>So far Atlas has read " + link("/papers", plural(groups.length, "paper")) + ", recorded " + plural(claims, "claim") +
      (feed.checked_at ? " and linked " + plural(proved, "formal target") + " marked proved in the " + link("/proof-returns","historical register") + "." : ". Proof counts are temporarily unavailable.") +
      "</p>" + (all ? "<p>" + link("/findings", plural(errors.length, "reported concern")) + " · " +
        link("/findings?checked=machine",errors.filter(machineChecked).length.toLocaleString("en-GB")+" with recorded machine checks") + "</p>" : unavailable) + "</div>" +
    (latest.length ? "<section><h2>Reported concerns with machine checks</h2>" + latest.map((f) => findingCard(f, true)).join("") + "<p>" + link("/findings", "All findings") + "</p></section>" : "") +
    "<section><h2>Open missions</h2>" +
    (missions === null ? "<p>Open missions are temporarily unavailable. Please try again shortly.</p>" :
    !open.length ? "<p>No missions are available right now. You can still explore papers and report a concern.</p>" :
    "<ul class=papers>" + open.map((m) => "<li>" + link(m.url, m.title) + "<p>" + esc(m.field || "") + " · " +
      plural(m.milestones || 0, "milestone") + " · " + (m.milestones_with_evidence || 0) + " with accepted evidence</p></li>").join("") + "</ul>") + "<p>" + link("/missions", "All missions") + "</p></section>" +
    "<section class=steps><h2>Take part</h2><p>Choose a milestone to see what evidence would answer a question. Work on your own or copy the task into a chat. You can try it before signing up.</p><p>" +
    link("/take-part","How to contribute") + " · " + link("/assistants","Use an AI assistant") + "</p></section>");
}

export function takePartPage() {
  return page("Take part", "<h1>Take part in Atlas</h1><p class=lead>Start with a question. You can read the sources and try a calculation before creating an account.</p>" +
    "<section class=steps><h2>How it works</h2><ol>" +
    "<li><strong>Pick a milestone.</strong> "+link("/missions","Browse open missions")+" and choose a step you can check, such as a calculation or a literature search.</li>" +
    "<li><strong>Gather evidence.</strong> Work independently or "+link("/assistants","try a task with your assistant")+". Check the sources and record any limits.</li>" +
    "<li><strong>Submit for review.</strong> "+link("/account/email","Sign in or create an account")+". Preview the evidence, public credit and assistance on the milestone page before sending.</li>" +
    "<li><strong>Follow the decision.</strong> Two assigned referees review milestone evidence. A senior referee resolves a split. Accepted work appears under your public name.</li></ol></section>" +
    "<p>You can contribute without a wallet. "+link("/certificates","Read about certificates")+".</p>" +
    "<section><h2>Other ways to contribute</h2><ul><li>Report an error in a claim or finding: open it from its paper page and choose Report an error.</li><li>" + link("/missions/propose", "Propose a mission") + " from a paper or an open question.</li><li>" + link("/review-desk", "Become a referee") + ".</li></ul></section>" +
    "<p>" + link("/account", "Sign in to your account") + " · " + link("/certificates", "About certificates") + "</p>");
}

export function aboutPage() {
  return page("About Atlas", "<h1>About Atlas</h1>" +
    "<p class=lead>Atlas is a public scientific record run by Xeroth AI Limited. It records what published papers claim and what checking those claims shows, so that anyone, including an AI assistant, can see exactly what is established and what is not.</p>" +
    "<section><h2>Why Atlas exists</h2><p>AI systems now write proofs and calculations faster than people can read them. Compare a result with the source, its assumptions and the evidence behind it. Missing information and disagreements are reasons to investigate.</p></section>" +
    "<section><h2>How a claim is checked</h2><ul><li><strong>Reading.</strong> Start with the source passage. Check whether the recorded claim preserves its assumptions and range of validity.</li>" +
    "<li><strong>Proof.</strong> A statement is written in the Lean proof language and proved; the Lean kernel checks the proof. A proof shows a consequence of stated premises, not that a model describes nature.</li>" +
    "<li><strong>Calculation and measurement.</strong> A number is recomputed from recorded code, or compared with a published measurement.</li>" +
    "<li><strong>Reported concerns.</strong> Check each report’s evidence. AI readings can share mistakes. A formal proof, calculation or milestone check has its own assumptions and scope.</li>" +
    "<li><strong>Can't say.</strong> When a claim cannot be checked, Atlas says so and records why.</li></ul></section>" +
    "<section><h2>What to look for</h2><ul><li>Read each check separately. A calculation and a measurement can disagree.</li><li>Trace numbers back to the source, units and method.</li><li>\"Can't say\" is an answer.</li><li>Look for later corrections before citing a result.</li></ul></section>" +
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
  insist(sp.getAll("snapshot").length <= 1, "Choose one corpus snapshot", 400);
  const d = await paperRows(env, slug, sp.get("snapshot"));
  insist(d, "Paper unavailable in this collection", 404);
  const { group: g, rows, snapshot } = d;
  const root = "/papers/" + url(g.slug);
  const pinned = sp.has("snapshot");
  const suffix = pinned ? "&snapshot=" + snapshot : "";
  const recordUrl = key => root + "?record=" + url(key) + suffix;
  const top = "<p class=crumb>" + link("/papers", "Papers") + " / " + link(root, pinned ? "Current paper" : g.title) + "</p>" +
    (pinned ? "<p>Saved collection " + esc(snapshot.slice(0, 12)) + ". The current record may have changed.</p>" : "");
  if (sp.get("view") === "files" || (pinned && !sp.has("record"))) {
    const groups = new Map();
    for (const r of [...rows].sort((a, b) => a.key.localeCompare(b.key, "en", { numeric: true }))) {
      const k = kindName(r.kind);
      groups.set(k, [...(groups.get(k) || []), r]);
    }
    return page("Records for " + g.title, top + "<h1>Public records for this paper</h1>" +
      [...groups].map(([k, list]) => "<h2>" + esc(k) + " (" + list.length + ")</h2><ul class=papers>" + list.map((r) =>
        "<li>" + link(recordUrl(r.key), checkLabel(r.fields.title || (r.title === r.key ? r.key.split("/").pop() : r.title))) +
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
  const proofs = feed.rows.filter((t) => (t.papers || []).some((p) => p.paper === (g.paper_version || g.slug) &&
    (r.key.startsWith("results/") ? p.result === id : r.key.startsWith("claims/") && (p.claims || []).includes(id))));
  const f = r.fields;
  const source = !pinned && r.blob && r.path ? (await sourceView(g, r, snapshot)).record : null;
  const saved = root + "?record=" + url(key) + "&snapshot=" + snapshot;
  const fieldRows = LABELS.filter(([k]) => f[k]).map(([k, label]) => "<dt>" + esc(label) + "</dt><dd>" +
    (k === "claim" ? f.claim.split(/[,\s]+/).filter(Boolean).map((c) => link(pinned ? recordUrl("claims/" + c) : root + "#" + c, c)).join(", ") : mathText(k === "reason" ? checkLabel(f[k]) : f[k])) + "</dd>").join("");
  const title = f.title || (r.kind === "claim" ? "Claim " + id + " in " + g.title :
    r.title === r.key ? r.key.split("/").pop() : r.title);
  return page(checkLabel(title), top + "<p class=paper-meta>" + esc(kindName(r.kind)) + "</p><h1 class=paper-title>" +
    mathText(checkLabel(title)) + "</h1>" +
    (g.paper_version && /^\d{4}\.\d{4,5}v\d+$/.test(g.paper_version) ?
      "<p>" + link("https://arxiv.org/abs/" + g.paper_version, "Read the paper on arXiv · " + g.paper_version) + "</p>" : "") +
    (r.kind === "claim" && !pinned ? paperTask(g,recordUrl(key),key) + guideScript : "") +
    (fieldRows ? "<dl class=finding-detail>" + fieldRows + "</dl>" : "") +
    "<p>" + (pinned ? link(root + "?record=" + url(key), "Check the current record before reporting an error") :
      link(saved, "Link to this exact record")) + " · " + link("/api/v1/collections/" + url(g.slug) + "?record=" + url(key) + "&snapshot=" + snapshot, "Record data") + "</p>" +
    (proofs.length ? "<h2>Historical proof register</h2><p>These are separate checks of formal statements under their own assumptions. Compare each with the paper before citing it.</p><ul>" + proofs.map((t) => "<li>" + link("/proof-returns/" + url(t.id), t.title || t.theorem || "Lean statement") + " · <strong>" +
      esc(t.status === "Proved" ? "proved" : t.status === "Disproved" ? "disproved" : "not yet proved") + "</strong>" +
      (t.theorem ? " · Lean theorem <code>" + esc(t.theorem) + "</code>" : "") +
      ((t.submissions || []).find((s) => s.status === "ACCEPTED") ? " · proof by " + esc(t.submissions.find((s) => s.status === "ACCEPTED").author) : "") +
      "</li>").join("") + "</ul><p>" + link(root + "?view=files" + suffix, "Browse this paper’s records") + "</p>" : "") +
    (r.check_output ? "<h2>Calculation output</h2><pre>" + esc(r.check_output) + "</pre>" : "") +
    (f.account ? "<section class=report>" + prose(f.account) + "</section>" : "") +
    (r.file ? "<p>" + link(recordUrl(r.key) + "&download=1", "Download " + r.path.split("/").pop()) + " (" + esc(r.file.license) + ")</p>" : "") +
    (source ? "<section class=paper-foot><h2>Think this is wrong?</h2><p>" + link("/contribute?task_type=18&record=" + url(source.id) + "&revision=" + source.revision, "Report an error in this record") +
      ". Sign in or create an account first; a referee assesses the report and the decision is published with this record.</p></section>" : "") +
    "<p>" + link(root, pinned ? "Open the current paper" : "Back to the paper") + "</p>", 200, r.kind === "claim" && !pinned ? guideHeaders : {});
}
