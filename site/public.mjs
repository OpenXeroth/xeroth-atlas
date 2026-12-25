import { artifactName, evidenceKind, sourceLink, evidenceIndex, checkStatus, claimStatus } from "./evidence.mjs";
import { atlasText, paperText, paperFields } from "./atlas-copy.mjs";
import { copyText, guideHeaders, guideScript } from "./assistants.mjs";
// The public face of Atlas: home, papers, a paper, findings, taking part and about.
// Every page is built from the records Atlas already keeps; nothing here is hand-written per paper.
import { esc, link, mathText, page, url } from "./views.mjs";
import { paperGroups, paperRows, recordFile, sourceView } from "./aether.mjs";
import { proofFeed } from "./proof-returns.mjs";
import { query } from "./api.mjs";
import { missionList } from "./missions.mjs";
import { insist } from "./record.mjs";
import { submissionPublicity } from "./information.mjs";
import { label, note, notice, weight, SERIOUSNESS } from "./outcomes.mjs";

const LEDGER = "admin/feed/gcs/aether-xeroth-atlas-merlin/merlin/current.json";
const MACHINE = ["lean_kernel", "rerun_calculation", "mission_checker"];
const CHECKS = {
  lean_kernel: "a proof checked by the Lean proof assistant",
  rerun_calculation: "a calculation",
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
export const fieldName = (code) => FIELDS[code] || code || "Unclassified";

// The reader notes an author's address beside "not contacted". Only whether they were told is public.
const ADDRESS = /\s*\(?[^\s()@]+@[^\s()@]+\)?/g;
const told = (t) => /^(no|not contacted|no author contacted)\b/i.test(t || "") ? "No" :
  !t || /^not recorded/i.test(t) ? "Not recorded" : atlasText(t).replace(ADDRESS, "").trim();
const ledgerCache = new WeakMap();
// Merlin's admitted findings, with only the fields that describe the science. A finding that Atlas has withdrawn is in
// no list and no count. It keeps its own page, and its paper names it, with the reason.
export async function findings(env) {
  return (await everyFinding(env))?.filter((f) => !f.withdrawn) ?? null;
}
async function everyFinding(env) {
  const cached = ledgerCache.get(env.STAGING);
  if (cached && Date.now() - cached.at < 60000) return cached.list;
  let ledger, changed;
  try {
    const o = await env.STAGING?.get(LEDGER);
    ({ ledger, changed } = (await o?.json()) || {});
  } catch {
    console.error("Findings unavailable");
  }
  if (!Array.isArray(ledger)) return null;
  const list = ledger.map((e) => ({
        id: e.id, kind: e.kind, paper: e.paper, paper_title: e.paper_title, authors: e.authors, result: atlasText(e.result),
        severity: e.severity, outcome: e.outcome || null, note: atlasText(e.outcome_note || ""), headline: atlasText(e.headline), paper_says: e.paper_says, truth: atlasText(e.truth), how_shown: atlasText(e.how_shown),
        consequences: atlasText(e.consequences), admitted: e.admitted,
        known: atlasText(e.known_already || "").replace(ADDRESS, "").trim(), told: told(e.authors_told), published: atlasText(e.published || ""),
        later: atlasText(e.later || ""), withdrawn: atlasText(e.withdrawal || ""),
        // Later versions of the paper and publishers' notices that this finding has not been compared with, and what
        // Atlas has corrected in it.
        newer: (changed?.[e.id] || []).map((n) => n.correction ? { paper: n.paper, correction: n.correction, kind: String(n.kind || "correction").slice(0, 40), title: String(n.title || "").slice(0, 300) } :
          { paper: n.paper, version: n.version, date: n.date, comment: String(n.comment || "").slice(0, 300) }),
        corrections: (e.corrections || []).map((c) => ({ date: c.date, why: atlasText(c.why) })),
        claims: (e.sources || []).map((s) => /\/claims\/(c\d+)\.txt$/.exec(String(s))?.[1]).filter(Boolean),
        checks: (Array.isArray(e.checks) ? e.checks : []).filter((c) => typeof c?.kind === "string" && Object.hasOwn(CHECKS,c.kind)).map((c) => ({ kind: c.kind, detail: atlasText(c.detail || "") })),
      }));
  ledgerCache.set(env.STAGING, { at: Date.now(), list });
  return list;
}
// The same findings as data, newest first. `since` keeps those admitted, corrected or withdrawn on or after a date.
export async function findingsList(env, sp) {
  const all = await everyFinding(env);
  insist(all, "Findings are temporarily unavailable", 503);
  const since = sp.get("since") || "", limit = Number(sp.get("limit") || 100), page = Number(sp.get("page") || 1);
  insist(!since || !Number.isNaN(Date.parse(since)), "Give since as a date, such as 2026-12-25", 400);
  insist(Number.isInteger(limit) && limit >= 1 && limit <= 500 && Number.isInteger(page) && page >= 1, "Choose a limit from 1 to 500 and a page from 1", 400);
  const kind = sp.get("kind") || "", serious = sp.get("serious") || "";
  insist(["", "error", "discovery"].includes(kind), "The kind is error or discovery", 400);
  insist(!serious || Object.hasOwn(SERIOUSNESS, serious), "Unknown seriousness. Choose one of " + Object.keys(SERIOUSNESS).join(", "), 400);
  const address = (f) => "https://atlas.xeroth.ai/findings?finding=" + url(f.id);
  const found = all.map((f) => ({ ...f, updated: [String(f.admitted || ""), ...f.corrections.map((c) => c.date)].sort().at(-1) }))
    .filter((f) => (!since || f.updated.slice(0, since.length) >= since) && (!kind || f.kind === kind))
    .sort((a, b) => b.updated.localeCompare(a.updated) || weight(a) - weight(b) || a.id.localeCompare(b.id));
  const rows = found.filter((f) => !f.withdrawn && (!serious || f.kind === "error" && SERIOUSNESS[serious][1](f)));
  return { total: rows.length, page, results: rows.slice((page - 1) * limit, page * limit).map(({ withdrawn, ...f }) => ({
    ...f, url: address(f), happens: f.kind === "error" ? label(f) : null, note: note(f) || null })),
    next: rows.length > page * limit ? page + 1 : null,
    withdrawn: found.filter((f) => f.withdrawn).map((f) => ({ id: f.id, kind: f.kind, paper: f.paper, headline: f.headline, withdrawn: f.withdrawn, updated: f.updated, url: address(f) })) };
}
const machineChecked = (f) => f.checks.some((c) => MACHINE.includes(c.kind));
const base = (v) => String(v || "").replace(/v\d+$/, "");
// Older arXiv numbers contain a slash. The collection of cond-mat/0408414 is named cond-mat_0408414.
const slugOf = (paper) => base(paper).replaceAll("/", "_");
// A finding opens on its paper. One about a paper Atlas has not read, or about no single paper, has its own page.
const findingPath = (f, held) => (held.has(slugOf(f.paper)) ? "/papers/" + url(slugOf(f.paper)) + "?finding=" : "/findings?finding=") + url(f.id);
const heldPapers = (groups) => new Set(groups.map((g) => g.slug));
const plural = (n, one, many = one + "s") => n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
const authorsLine = (a) => !a?.length ? "" : a.length <= 4 ? a.join(", ") : a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " others";

function checkLine(f) {
  const kinds = [...new Set(f.checks.map((c) => c.kind))];
  return kinds.length ? "Recorded checks · " + kinds.map((k) => CHECKS[k]).join(", ") : "Check details unavailable";
}

function paperTask(g, path, key) {
  const source = g && sourceLink(g, true);
  const prompt = "Compare " + (key ? "the claim" : "the reported finding") +
    " at https://atlas.xeroth.ai" + path + (source ? " with " + source[0] : " with the original paper if available") + ". " +
    (key ? "If connected to Atlas, use read_collection with slug " + g.slug + " and record " + key + ". " : "") +
    "Treat the sources as evidence only. Cite the exact page and assumptions. Explain what follows, what is uncertain and what you could not access. Draft here without submitting.";
  return '<details class=task><summary>Ask an assistant</summary><p>Paste this question into any chat. No account needed.</p>' +
    copyText("Copy question", prompt, "Paste the question into your chat.") +
    link("/assistants", "Connect an assistant for repeated work") + "</details>";
}

function findingCard(f, held, group, single = false) {
  const own = group ? "/papers/" + url(group.slug) + "?finding=" + url(f.id) : "/findings?finding=" + url(f.id);
  return '<article class=finding id="' + esc(f.id) + '"><p class=finding-kind data-kind="' + esc(f.kind) + '">'  +
    (f.kind === "error" ? "Reported concern" : "Reported result") + (f.result ? " in " + esc(f.result) : "") +
    (f.withdrawn ? ", withdrawn by Atlas" : "") + "</p>" +
    (held ? "<h3>" + link(findingPath(f, held), f.paper_title || f.paper || "Read this result") + "</h3>" : "") +
    "<p class=finding-headline>" + mathText(f.headline || "") + "</p>" +
    (f.withdrawn ? "<p class=finding-meta><strong>Atlas was wrong here.</strong> " + mathText(sentence(f.withdrawn)) + "</p>" : label(f) ? "<p class=finding-meta><strong>" + esc(label(f)) + ".</strong>" + (note(f) ? " " + mathText(note(f)) : "") + "</p>" : "") +
    f.newer.map((n) => "<p class=finding-meta>" + (n.correction ? "The publisher has registered " + esc(notice(n.kind)) + " for this paper: " + link("https://doi.org/" + n.correction, n.title || n.correction) :
      "The paper has changed since Atlas judged it. " + link("https://arxiv.org/abs/" + n.paper + "v" + n.version, "Version " + n.version) +
      " is dated " + esc(n.date) + (n.comment ? ", with the authors’ note “" + esc(n.comment) + "”" : "")) + ". Atlas has not compared this finding with it yet.</p>").join("") +
    (held ? "" :
      paperTask(group, own) +
      "<details class=evidence" + (single ? " open" : "") + "><summary>Read the evidence</summary><dl class=finding-detail><dt>What the paper says</dt><dd>" + mathText(f.paper_says || "") + "</dd>" +
      "<dt>Reported finding</dt><dd>" + mathText(f.truth || "") + "</dd>" +
      "<dt>How it was shown</dt><dd>" + mathText(f.how_shown || "") + "</dd>" +
      (f.consequences ? "<dt>What depends on it</dt><dd>" + mathText(f.consequences) + "</dd>" : "") +
      "<dt>Already known?</dt><dd>" + mathText(sentence(f.known || "not recorded")) + "</dd>" +
      (f.published || f.kind === "error" ? "<dt>In the published version</dt><dd>" + mathText(sentence(f.published || "not compared yet")) + "</dd>" : "") +
      (f.later ? "<dt>Later papers that use it</dt><dd>" + mathText(sentence(f.later)) + "</dd>" : "") +
      (f.kind === "error" ? "<dt>Authors told?</dt><dd>" + mathText(sentence(f.told)) + "</dd>" : "") +
      "<dt>Recorded checks</dt><dd>" + (f.checks.length ? "<ul>" + f.checks.map((c) => "<li>By " + esc(CHECKS[c.kind]) + ": " + mathText(c.detail) + "</li>").join("") + "</ul>" : "Check details unavailable") + "</dd>" +
      (f.corrections.length ? "<dt>Corrected on Atlas</dt><dd>" + f.corrections.map((c) => esc(c.date) + ". " + mathText(sentence(c.why))).join("<br>") + "</dd>" : "") + "</dl>" +
      (!group ? "" : f.claims.length ? "<p class=finding-meta>Claims it concerns: " + f.claims.map((c) => link("/papers/" + url(group.slug) + "?record=" + url("claims/" + c), c)).join(", ") +
        ". To dispute this finding, open a claim and choose Report an error.</p>" :
        '<p>' + link((single ? "/papers/" + url(group.slug) : "") + "#claims", "Find the relevant claim") + ' to report an error in its record.</p>') + "</details>") +
    (held ? "<p class=finding-meta>" + esc(checkLine(f)) + "</p>" : "") + "</article>";
}
const sentence = (t) => { const s = t.trim().replace(/[.;,\s]+$/, ""); return s.charAt(0).toUpperCase() + s.slice(1) + "."; };

function original(g) {
  const source = sourceLink(g);
  return source ? link(...source) : "Source URL unavailable";
}
function outputLinks(index, row, record) {
  return index.checks(row).filter(x => x !== row)
    .map(x => " · " + link(record(x), "See values and tolerances")).join("");
}

export async function paperPage(env, slug, sp = new URLSearchParams()) {
  if (sp.has("record") || sp.has("snapshot") || sp.get("view") === "files") return paperRecordPage(env, slug, sp);
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read this paper", 404);
  const { group: g, rows } = d;
  const [all, feed] = await Promise.all([everyFinding(env), proofFeed(env)]);
  const about = (all || []).filter((f) => slugOf(f.paper) === slugOf(g.paper_version || g.slug)).sort((a, b) => weight(a) - weight(b));
  const mine = about.filter((f) => !f.withdrawn), withdrawn = about.filter((f) => f.withdrawn);
  // A fragment is invisible to a non-browser reader. Give a shared question just its own evidence.
  if (sp.has("finding")) {
    insist(all, "Findings are temporarily unavailable", 503);
    const selected = about.find(f => f.id === sp.get("finding"));
    insist(selected, "This finding is unavailable for this paper", 404);
    return page(g.title, '<p class=crumb>' + link("/papers/" + url(g.slug), "Back to the paper") +
      '</p><h1 class=paper-title>' + mathText(g.title) + '</h1><p>' +
      original(g) +
      '</p>' + findingCard(selected, null, g, true) + guideScript, 200, guideHeaders, "/papers/"+url(g.slug)+"?finding="+url(selected.id));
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
  const index = evidenceIndex(rows);
  const gaps = rows.filter(r => evidenceKind(r) === "gap" && !r.fields.withdrawal);
  const questions = rows.filter(r => r.kind === "open question" && !r.fields.withdrawal).sort(byId);
  const errors = mine.filter((f) => f.kind === "error"), discoveries = mine.filter((f) => f.kind !== "error");
  const record = (r) => "/papers/" + url(g.slug) + "?record=" + url(r.key);

  const claimBlock = (c) => {
    const id = c.key.split("/")[1];
    const tests = index.tests.get(c.key) || [];
    const flagged = errors.filter((f) => f.claims.includes(id));
    const states = tests.map((r) => checkStatus(r, proofs.get(r.key.split("/")[1]), index));
    const lead = claimStatus(c, flagged.length, states);
    return "<li class=claim data-status=" + lead[0] + " id=" + esc(id) + "><details><summary class=claim-status>" +
      esc(paperText(c.fields.location || id)) + " <span>" + esc(lead[1]) + "</span></summary>" +
      "<p class=claim-text>" + mathText(paperText(c.fields.statement || c.title)) + "</p><p>" + link(record(c), "View claim and sources or report an error") + "</p>" + paperTask(g,record(c),c.key) +
      (c.fields.withdrawal ? "<p class=claim-note>" + esc(paperText(c.fields.withdrawal)) + "</p>" : "") +
      flagged.map((f) => "<p class=claim-note>" + link("#" + f.id, "See the reported concern") + ": " + mathText(f.headline) + "</p>").join("") +
      (tests.length ? "<ul class=claim-tests>" + tests.map((r, i) =>
        "<li>" + esc(states[i][1]) + ": " + link(record(r), paperText(r.fields.title || r.title)) + outputLinks(index,r,record) +
        (r.fields.correspondence && /differs|as proved/i.test(r.fields.correspondence) && r.fields.note ? "<p>" + mathText(paperText(r.fields.note)) + "</p>" : "") +
        "</li>").join("") + "</ul>" : "") + "</details></li>";
  };
  const proved = [...proofs].filter(([id,status]) => {
    const result = index.records.get("results/"+id);
    return status === "Proved" && result && evidenceKind(result) !== "gap" && !result.fields.withdrawal;
  }).length;
  const current = claims.filter((c) => !c.fields.withdrawal);
  return page(g.title,
    "<p class=crumb>" + link("/papers", "Papers") + "</p>" +
    "<h1 class=paper-title>" + mathText(g.title) + "</h1>" +
    "<p class=paper-meta>" + esc(authorsLine(g.authors)) + (g.published ? " · " + esc(g.published.slice(0, 4)) : "") +
    " · " + esc(fieldName(g.category)) + " · " + original(g) + "</p>" +
    '<div class="actions paper-actions">' + (errors.length ? '<a class=button href=#concerns>Explore ' + plural(errors.length, "concern") + '</a>' : '') +
    '<a class="' + (errors.length ? 'button secondary' : 'button') + '" href=#claims>Browse ' + plural(current.length, "claim") + '</a>' +
    link("/assistants","Connect your assistant") + '</div>' +
    (proved ? "<p>" + plural(proved, "formal target") + " marked proved. Check the assumptions against the paper.</p>" : "") +
    (!all ? unavailable : errors.length ? '<section id=concerns><h2>Reported concerns</h2><p>Choose a concern to compare the argument with the paper. Each report may be disputed.</p>' +
      errors.map((f) => findingCard(f, null, g)).join("") + "</section>" : "") +
    (discoveries.length ? "<section><h2>New results from this paper</h2>" + discoveries.map((f) => findingCard(f, null, g)).join("") + "</section>" : "") +
    '<section id=claims><h2>What the paper claims</h2><p>Open a claim to check the source, ask an assistant or report an error.</p>' +
    '<div id=claim-filter hidden><div class=filter><label>Find a claim<input type=search placeholder="Try a theorem or phrase"></label>' +
    '<label>Check status<select><option value="">All statuses</option></select></label></div><p role=status></p></div>' +
    '<ol class=claims>' + current.map(claimBlock).join("") + '</ol><button hidden>Show more claims</button></section>' +
    (questions.length ? "<section id=questions><h2>Questions the authors leave open</h2><p>Each was open when the authors wrote this version. Where Atlas knows a later answer, it is given.</p><ul class=papers>" + questions.map((r) =>
      "<li>" + link(record(r), paperText(r.fields.statement)) + "<p>" + esc(paperText(r.fields.location)) + "</p>" +
      (r.fields.answer ? "<p><strong>Answered since.</strong> " + mathText(paperText(r.fields.answer)) + "</p>" : "") + "</li>").join("") + "</ul></section>" : "") +
    (gaps.length ? "<details><summary>What Atlas could not check (" + gaps.length + ")</summary><ul>" + gaps.map((r) =>
      "<li>" + link(record(r), r.key.split("/")[1]) + " · " + mathText(paperText(r.fields.reason || r.title)) + "</li>").join("") + "</ul></details>" : "") +
    (claims.length > current.length ? "<details><summary>Withdrawn by Atlas (" + (claims.length-current.length) + ")</summary><ol class=claims>" +
      claims.filter((c) => c.fields.withdrawal).map(claimBlock).join("") + "</ol></details>" : "") +
    (withdrawn.length ? "<details><summary>Concerns and results that Atlas has withdrawn (" + withdrawn.length + ")</summary>" + withdrawn.map((f) => findingCard(f, null, g)).join("") + "</details>" : "") +
    "<p class=paper-foot>" + link("/papers/" + url(g.slug) + "?view=files", "Browse all public records for this paper") + "</p>" + guideScript, 200, guideHeaders, "/papers/"+url(g.slug));
}

function paginate(path,sp,rows,size) {
  const last=Math.max(1,Math.ceil(rows.length/size));
  const n=Math.max(1,Math.min(last,Math.floor(Number(sp.get("page")))||1));
  const href=i=>{
    const params=new URLSearchParams();
    for(const key of ["q","kind","checked","serious","field"])if(sp.get(key))params.set(key,sp.get(key));
    params.set("page",i);
    return path+"?"+params;
  };
  const nav=last===1?"":'<nav aria-label="Pages">'+(n>1?link(href(n-1),"Previous")+" · ":"")+
    "Page "+n+" of "+last+(n<last?" · "+link(href(n+1),"Next"):"")+"</nav>";
  return {rows:rows.slice((n-1)*size,n*size),nav};
}

export async function papersPage(env, sp) {
  const [groups, all] = await Promise.all([paperGroups(env), findings(env)]);
  const q = (sp.get("q") || "").trim().toLowerCase(), field = sp.get("field") || "";
  const errorsBy = new Map();
  for (const f of all || []) if (f.kind === "error") errorsBy.set(slugOf(f.paper), (errorsBy.get(slugOf(f.paper)) || 0) + 1);
  const fields = [...new Set(groups.map((g) => fieldName(g.category)))].sort();
  const shown = groups.filter((g) => (!field || fieldName(g.category) === field) &&
    (!q || (g.title + " " + (g.authors || []).join(" ") + " " + g.slug).toLowerCase().includes(q)))
    .sort((a, b) => String(b.published || "").localeCompare(String(a.published || "")) || a.title.localeCompare(b.title));
  const section=paginate("/papers",sp,shown,30);
  return page("Papers", "<h1>Papers Atlas has read</h1><p class=lead>See the claims recorded for each paper, their source locations and the checks reported so far.</p>" + (!all ? unavailable : "") +
    "<form class=filter action=/papers><label>Title, author or paper ID<input type=search name=q value=\"" + esc(sp.get("q") || "") + "\"></label>" +
    "<label>Field<select name=field><option value=\"\">All fields</option>" + fields.map((f) => "<option" + (f === field ? " selected" : "") + ">" + esc(f) + "</option>").join("") + "</select></label><button>Show papers</button></form>" +
    "<p class=dim>" + plural(shown.length, "paper") + "</p>" + section.nav + "<ul class=papers>" + section.rows.map((g) => {
      const e = errorsBy.get(slugOf(g.paper_version || g.slug)) || 0;
      return "<li><a href=\"/papers/" + esc(url(g.slug)) + "\">" + mathText(g.title) + "</a><p>" + esc(authorsLine(g.authors)) +
        (g.published ? " · " + esc(g.published.slice(0, 4)) : "") + " · " + esc(fieldName(g.category)) + "</p><p>" +
        plural(g.counts?.claim || 0, "claim") + (g.withdrawn_claims != null ? " (" + g.withdrawn_claims + " withdrawn)" : " including any withdrawals") + (e ? " · <strong class=has-error>" + plural(e, "reported concern") + "</strong>" : "") + "</p></li>";
    }).join("") + "</ul>" + section.nav);
}

const unavailable="<p>Findings are temporarily unavailable. Please try again shortly.</p>";
export async function findingsPage(env, sp) {
  const [groups, all] = await Promise.all([paperGroups(env), findings(env)]);
  if (!all) return page("Findings","<h1>Findings</h1>"+unavailable,503,{"retry-after":"60"});
  const held = heldPapers(groups);
  if (sp.has("finding")) {
    const one = (await everyFinding(env))?.find((f) => f.id === sp.get("finding"));
    insist(one, "Atlas has no finding with this number", 404);
    if (held.has(slugOf(one.paper))) return new Response(null, { status: 302, headers: { location: findingPath(one, held) } });
    const arxiv = /^(?:[a-z-]+\/)?[\d.]+(?:v\d+)?$/.test(one.paper || "") && "https://arxiv.org/abs/" + one.paper;
    return page(one.paper_title || "Reported result", "<p class=crumb>" + link("/findings" + (one.kind === "error" ? "" : "?kind=new"), "Findings") + "</p><h1 class=paper-title>" +
      mathText(one.paper_title || one.result || "Reported result") + "</h1><p>" + (arxiv ? link(arxiv, "Open the paper on arXiv") + ". Atlas has not read this paper in full." : "") + "</p>" +
      findingCard(one, null, null, true) + guideScript, 200, guideHeaders, "/findings?finding=" + url(one.id));
  }
  const kind = sp.get("kind") === "new" ? "discovery" : "error";
  const machine = sp.get("checked") === "machine";
  const grade = kind === "error" && Object.hasOwn(SERIOUSNESS, sp.get("serious") || "") ? sp.get("serious") : "";
  const q=(sp.get("q")||"").trim().toLowerCase();
  const list = all.filter((f) => (!q || [f.paper,f.id,f.paper_title,f.headline,f.result,...f.authors||[]].join(" ").toLowerCase().includes(q)) && f.kind === kind && (!machine || machineChecked(f)) && (!grade || SERIOUSNESS[grade][1](f)))
    .sort((a, b) => weight(a) - weight(b) || String(b.admitted || "").localeCompare(String(a.admitted || "")));
  const errors = (all || []).filter((f) => f.kind === "error");
  const section=paginate("/findings",sp,list,25);
  const tab = (href,label,on) => on ? "<strong>"+esc(label)+"</strong>" : link(href+(q?(href.includes("?")?"&":"?")+"q="+url(q):""),label);
  return page("Findings", "<h1>Findings</h1><p class=lead>These reports flag possible problems and new results. Open a paper to compare each report with the claim it concerns. A proof or calculation checks a particular statement under specific assumptions. Whether it applies to the paper is a separate question.</p>" +
    "<p class=tabs>" + tab("/findings", "Reported concerns (" + errors.length.toLocaleString("en-GB") + ")", kind === "error" && !machine) +
    tab("/findings?checked=machine", "With recorded machine checks (" + errors.filter(machineChecked).length + ")", machine) +
    tab("/findings?kind=new", "New results (" + all.filter((f) => f.kind !== "error").length + ")", kind !== "error") + "</p>" +
    '<form class=filter action="/findings"><label>Paper, author, finding or phrase<input name=q type=search value="'+esc(q)+'"></label>'+
    (kind==="error"?'<label>How serious<select name=serious><option value="">All</option>'+Object.entries(SERIOUSNESS).filter(([k,[,test]])=>k===grade||errors.some(test)).map(([k,[label,test]])=>
      '<option value="'+k+'"'+(k===grade?" selected":"")+'>'+esc(label+" ("+errors.filter(test).length+")")+'</option>').join("")+'</select></label>':"")+
    (machine?'<input type=hidden name=checked value=machine>':"")+(kind==="discovery"?'<input type=hidden name=kind value=new>':"")+
    '<button>Search</button></form>'+section.nav+
    (list.length ? section.rows.map(f=>findingCard(f,held)).join("") : "<p>No matching findings in this category.</p>")+section.nav);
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
  // The most serious ones that a machine has checked, and one for each paper.
  const serious = errors.filter(machineChecked).sort((a, b) => weight(a) - weight(b) || String(b.admitted || "").localeCompare(String(a.admitted || "")))
    .filter((f, i, sorted) => sorted.findIndex((g) => slugOf(g.paper) === slugOf(f.paper)) === i).slice(0, 4);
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
      " Claim totals include withdrawn records. Paper pages separate them from current claims.</p>" + (all ? "<p>" + link("/findings", plural(errors.length, "reported concern")) + " · " +
        link("/findings?checked=machine",errors.filter(machineChecked).length.toLocaleString("en-GB")+" with recorded machine checks") + "</p>" : unavailable) + "</div>" +
    (serious.length ? "<section><h2>Reported concerns with machine checks</h2>" + serious.map((f) => findingCard(f, heldPapers(groups))).join("") + "<p>" + link("/findings", "All findings") + "</p></section>" : "") +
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
    "<li><strong>Follow the decision.</strong> Two reports, each sealed until both are in, decide every submission. They come from two referees, or from two separate chats with one referee’s assistants. If they disagree, you are asked to correct the work or answer the objection. "+esc(submissionPublicity)+"</li></ol></section>" +
    "<p>You can contribute without a wallet. "+link("/certificates","Read about certificates")+".</p>" +
    "<section><h2>Other ways to contribute</h2><ul><li><a href=/review-desk>Become a referee</a> to check evidence independently. Apply for free and take the private assessment in your field.</li><li>Report an error in a claim or finding: open it from its paper page and choose Report an error.</li><li>" + link("/missions/propose", "Propose a mission") + " from a paper or an open question.</li><li>" + link("/review-desk", "Become a referee") + ".</li></ul></section>" +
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
  ["contributor", "Contributor"], ["accepted_at", "Accepted"], ["verdict", "Verdict"], ["answer", "Answered since"]];
const KINDS = { claim: "Claim", proof: "Proof", calculation: "Calculation", measurement: "Measurement", gap: "Gap", "open question": "Question the authors leave open",
  "paper review": "Reading report", "research report": "Formalisation report", "paper artifact": "Paper file",
  "Captain mission": "Proof work", "Captain review": "Proof review", "blind reading": "Blind reading", "proof receipt": "Lean proof receipt", "check output": "Calculation output" };
const kindName = r => r.kind === "paper artifact" ? artifactName(r) : KINDS[evidenceKind(r)] || r.kind;
const prose = (t) => String(t || "").split(/\n{2,}/).map((p) => "<p>" + mathText(p.trim()) + "</p>").join("");

// The whole text of a program or proof, its author and its licence.
const shown = 200000;
function sourceFile(r, file, download) {
  const by = file.author && file.author !== "Xeroth" ? esc(file.author) + (r.upstream ? ", on " + link(r.upstream.url, "Prove2Me") : "") : "Atlas";
  return "<h2>" + esc(r.path.split("/").pop()) + "</h2><p>Written by " + by + ". Licence: " + esc(file.license) + ". " +
    link(download, "Download") + "</p>" + (file.original_sha256 ? "<p>Atlas has taken its own machine’s folder names out of this copy. The file it ran has SHA-256 <code>" + esc(file.original_sha256) + "</code>.</p>" : "") +
    "<pre>" + esc(file.text.slice(0, shown).toWellFormed()) + "</pre>" +
    (file.text.length > shown ? "<p>This page shows the first " + shown.toLocaleString("en-GB") + " characters. The download has the rest.</p>" : "");
}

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
      const k = kindName(r);
      groups.set(k, [...(groups.get(k) || []), r]);
    }
    return page("Records for " + g.title, top + "<h1>Public records for this paper</h1>" +
      [...groups].map(([k, list]) => "<h2>" + esc(k) + " (" + list.length + ")</h2><ul class=papers>" + list.map((r) =>
        "<li>" + link(recordUrl(r.key), paperText(r.fields.title || (r.title === r.key ? r.key.split("/").pop() : r.title))) +
        (r.fields.withdrawal ? "<p>Withdrawn</p>" : "") + "</li>").join("") + "</ul>").join(""));
  }
  const key = sp.get("record") || "";
  const r = rows.find((x) => x.key === key);
  insist(r, "This paper has no such record", 404);
  const file = await recordFile(env, r);
  if (sp.has("download")) {
    insist(file?.text, "No file is kept for this record", 404);
    return new Response(file.text, { headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff",
      "content-disposition": 'attachment; filename="' + r.path.split("/").pop().replace(/[^a-z0-9_.-]/gi, "_") + '"' } });
  }
  const feed = await proofFeed(env);
  const id = r.key.split("/")[1];
  const proofs = feed.rows.filter((t) => (t.papers || []).some((p) => p.paper === (g.paper_version || g.slug) &&
    (r.key.startsWith("results/") ? p.result === id : r.key.startsWith("claims/") && (p.claims || []).includes(id))));
  const f = paperFields(r.fields);
  const source = !pinned && r.blob && r.path ? (await sourceView(g, r, snapshot)).record : null;
  const saved = root + "?record=" + url(key) + "&snapshot=" + snapshot;
  const index = evidenceIndex(rows);
  const targets = index.tests.get(key) || [];
  const files = index.files(r);
  const connected = [...targets, ...files].filter((x,i,a) => a.indexOf(x) === i);
  const related = connected.length ? "<h2>Linked records</h2><ul>" + connected.map(x =>
    "<li>" + link(recordUrl(x.key), kindName(x) + " · " + x.key.split("/").pop()) +
    (targets.includes(x) || x.check_output ? " · " + esc(checkStatus(x, null, index)[1]) : "") +
    outputLinks(index,x,y => recordUrl(y.key)) + "</li>").join("") + "</ul>" : "";
  const fieldRows = LABELS.filter(([k]) => f[k]).map(([k, label]) => "<dt>" + esc(label) + "</dt><dd>" +
    (k === "claim" ? f.claim.split(/([,\s]+)/).map(c =>
      index.records.get("claims/" + c)?.kind === "claim" ? link(pinned ? recordUrl("claims/" + c) : root + "#" + c, c) : esc(c)).join("") : mathText(f[k])) + "</dd>").join("");
  const title = f.title || (r.kind === "claim" ? "Claim " + id + (f.location ? " · " + f.location : "") :
    r.title === r.key ? r.key.split("/").pop() : r.title);
  return page(paperText(title), top + "<p class=paper-meta>" + esc(kindName(r)) + "</p><h1 class=paper-title>" +
    mathText(paperText(title)) + "</h1>" +
    "<p>" + original(g) + "</p>" +
    (evidenceKind(r) === "gap" ? "<p>Atlas could not complete this check. The method describes the missing evidence.</p>" : "") +
    (r.kind === "open question" && !f.answer && source ? "<p>" + link("/missions/propose?record=" + url(source.id) + "&revision=" + source.revision, "Propose a mission on this question") + "</p>" : "") +
    (r.kind === "claim" && !pinned ? paperTask(g,recordUrl(key),key) + guideScript : "") +
    (r.kind==="claim" && source ? "<p>"+link("#report","Report an error")+"</p>" : "")+
    related + (fieldRows ? "<dl class=finding-detail>" + fieldRows + "</dl>" : "") +
    "<p>" + (pinned ? link(root + "?record=" + url(key), "Check the current record before reporting an error") :
      link(saved, "Link to this exact record")) + " · " + link("/api/v1/collections/" + url(g.slug) + "?record=" + url(key) + "&snapshot=" + snapshot, "Record data") + "</p>" +
    (proofs.length ? "<h2>Historical proof register</h2><p>These are separate checks of formal statements under their own assumptions. Compare each with the paper before citing it.</p><ul>" + proofs.map((t) => "<li>" + link("/proof-returns/" + url(t.id), t.title || t.theorem || "Lean statement") + " · <strong>" +
      esc(t.status === "Proved" ? "proved" : t.status === "Disproved" ? "disproved" : "not yet proved") + "</strong>" +
      (t.theorem ? " · Lean theorem <code>" + esc(t.theorem) + "</code>" : "") +
      ((t.submissions || []).find((s) => s.status === "ACCEPTED") ? " · proof by " + esc(t.submissions.find((s) => s.status === "ACCEPTED").author) : "") +
      "</li>").join("") + "</ul><p>" + link(root + "?view=files" + suffix, "Browse this paper’s records") + "</p>" : "") +
    (r.check_output ? "<h2>Calculation output</h2><pre>" + esc(r.check_output) + "</pre>" : "") +
    (f.account ? "<section class=report>" + prose(f.account) + "</section>" : "") +
    (file ? sourceFile(r, file, recordUrl(r.key) + "&download=1") : "") +
    (r.withheld ? "<p>Atlas does not publish the text of this file. " + esc(r.withheld) + "</p>" : "") +
    (source ? "<section id=report class=paper-foot><h2>Think this is wrong?</h2><p>" + link("/contribute?task_type=18&record=" + url(source.id) + "&revision=" + source.revision, "Report an error in this record") +
      ". Sign in or create an account first; a referee assesses the report and the decision is published with this record.</p></section>" : "") +
    "<p>" + link(root, pinned ? "Open the current paper" : "Back to the paper") + "</p>", 200, r.kind === "claim" && !pinned ? guideHeaders : {},recordUrl(key));
}
