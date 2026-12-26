import { artifactName, evidenceKind, sourceLink, evidenceIndex, checkStatus, claimStatus, couldNot } from "./evidence.mjs";
import { dispositionText, paperText, paperFields } from "./atlas-copy.mjs";
import { changedSince, claimHtml, claimParts, newerNotice, outsideWorks, ownWords } from "./claim-record.mjs";
import { inWordsOf } from "./formulas.mjs";
import { KINDS as USES, STATES, account, linkedPapers, paperLinks, recordAddress as exact, wholeMap } from "./connections.mjs";
import { CHECKS, REVIEWED, errorStatus, everyFinding, findings, machineChecked, reportedErrors, slugOf } from "./findings.mjs";
import { label, note, weight, SERIOUSNESS } from "./outcomes.mjs";
import { copyText, guideHeaders, guideScript } from "./assistants.mjs";
import { readUnder } from "./instructions.mjs";
import { fieldName } from "./fields.mjs";
// The public face of Atlas: home, papers, a paper, findings, taking part and about.
// Every page is built from the records Atlas already keeps; nothing here is hand-written per paper.
import { esc, link, mathText, page, richText, url } from "./views.mjs";
import { corpus, object, paperGroups, paperRows, recordFile, recordNow } from "./aether.mjs";
import { proofFeed } from "./proof-returns.mjs";
import { query } from "./api.mjs";
import { missionList } from "./missions.mjs";
import { all as sqlAll, insist } from "./record.mjs";
import { submissionPublicity } from "./information.mjs";
import { plainNumber } from "./search.mjs";

// A finding opens on its paper. One about a paper Atlas has not read, or about no single paper, has its own page.
const findingPath = (f, held) => (held.has(slugOf(f.paper)) ? "/papers/" + url(slugOf(f.paper)) + "?finding=" : "/findings?finding=") + url(f.id);
const heldPapers = (groups) => new Set(groups.map((g) => g.slug));
const plural = (n, one, many = one + "s") => n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
const authorsLine = (a) => !a?.length ? "" : a.length <= 4 ? a.join(", ") : a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " others";

function checkLine(f) {
  const kinds = [...new Set((f.checks || []).map((c) => c.kind))];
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

// A published error row as a finding. Its claims carry how each one was matched.
const flat = (r, g) => ({ ...r.fields, record: r.record, id: r.key.split("/")[1], kind: "error", paper: g.paper_version || g.slug, claims: r.claims || [], detail: r.detail || {} });

function findingCard(f, held, group, single = false, names = new Map()) {
  const own = group ? "/papers/" + url(group.slug) + "?finding=" + url(f.id) : "/findings?finding=" + url(f.id);
  const detail = f.detail || {}, claims = Array.isArray(f.claims) ? f.claims.filter((c) => c?.key) : [];
  const part = (label, body) => body ? "<dt>" + label + "</dt><dd>" + body + "</dd>" : "";
  const claimed = !group ? "" : claims.length ? "<p class=finding-meta>" + (claims[0].basis === "number" ? "Claims from the same numbered result: " : "Claims it concerns: ") +
      claims.map((c, i) => { const name = names.get(c.key), id = c.key.split("/")[1], same = name && claims.some((x, j) => j !== i && names.get(x.key) === name);
        return link("/papers/" + url(group.slug) + "?record=" + url(c.key), !name ? id : same ? name + " (" + id + ")" : name); }).join(", ") +
      (claims[0].basis === "number" ? ". No reader has yet confirmed which of them it concerns" : "") + ". To dispute this finding, open a claim and choose Report an error.</p>" :
    "<p class=finding-meta>Atlas has not recorded the passage it concerns as a claim.</p>";
  return '<article class=finding id="' + esc(f.id) + '"><p class=finding-kind data-kind="' + esc(f.kind) + '">'  +
    (f.kind === "error" ? "Reported error" : "Reported result") + (f.result ? " in " + esc(f.result) : "") +
    (f.withdrawal ? f.review === "refuted" ? ", found wrong by two reviewers" : ", withdrawn by Atlas" : "") + "</p>" +
    (held ? "<h3>" + link(findingPath(f, held), f.paper_title || f.paper || "Read this result") + "</h3>" : "") +
    "<p class=finding-headline>" + mathText(f.headline || "") + "</p>" +
    (f.withdrawal ? "<p class=finding-meta><strong>Atlas was wrong here.</strong> " + mathText(sentence(f.withdrawal)) + (f.review === "refuted" && f.record ? " " + link(exact(f.record), "Read the reviewers’ reasons") : "") + "</p>" :
      label(f) ? "<p class=finding-meta><strong>" + esc(label(f)) + ".</strong>" + (note(f) ? " " + mathText(note(f)) : "") + "</p>" : "") +
    (f.newer || []).map((n) => "<p class=finding-meta>" + changedSince(n) + "</p>").join("") +
    (held ? "" :
      paperTask(group, own) +
      "<details class=evidence" + (single ? " open" : "") + "><summary>Read the evidence</summary><dl class=finding-detail>" + part("What the paper says", mathText(f.paper_says || "")) +
      part("Reported finding", mathText(f.truth || "")) + part("How it was shown", mathText(f.how_shown || "")) +
      part("Where the proof fails", richText(detail.fails_at || "")) + part("Corrected statement", richText([detail.corrected_statement, detail.correction_check].filter(Boolean).join("\n\n")) + (detail.corrected_in ? "<p>" + link(exact(detail.corrected_in), "The accepted correction") + "</p>" : "")) +
      part("How good the correction is", richText(detail.correction_quality || "")) +
      part("What depends on it", (detail.relied_on ? richText(detail.relied_on) : mathText(f.consequences || "")) + (detail.reach ? outsideWorks({ works: detail.reach, url: exact(detail.reach_in), day: detail.reach_on }) : "")) +
      part("Already known?", mathText(sentence(f.known || "not recorded"))) + (f.published || f.kind === "error" ? part("In the published version", mathText(sentence(f.published || "not compared yet"))) : "") + part("Later papers that use it", f.later ? mathText(sentence(f.later)) : "") +
      (f.kind === "error" ? part("Authors told?", mathText(sentence(f.told || "not recorded"))) + part("The authors’ reply", richText(f.authors_reply || "")) : "") +
      "<dt>Recorded checks</dt><dd>" + (f.checks?.length ? "<ul>" + f.checks.map((c) => "<li>By " + esc(CHECKS[c.kind]) + (c.detail ? ": " + mathText(c.detail) : "") + "</li>").join("") + "</ul>" : "Check details unavailable") + "</dd>" + (f.kind === "error" ? part("Reviewed?", esc(REVIEWED[f.review] || REVIEWED.none) + (f.record ? " " + link(exact(f.record), "Read the accepted work") : "")) : "") +
      part("Corrected on Atlas", (f.corrections || []).map((c) => esc(c.date) + ". " + mathText(sentence(c.why))).join("<br>")) + "</dl>" +
      claimed + "</details>") +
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

// Missions and accepted results whose record names this paper. text lets a claim find the ones that name its result.
export async function paperWork(env, g) {
  const paper = slugOf(g.paper_version || g.slug).replace("_", "/");
  const ask = (kind) => query(env, kind, new URLSearchParams({ paper, limit: "50" }));
  try {
    const [questions, investigations] = await Promise.all([ask("questions"), ask("investigations")]);
    const missions = await missionList(env, questions.results);
    const body = new Map((await sqlAll(env, "SELECT v.id,v.body FROM json_each(?) i JOIN revisions v ON v.id=json_extract(i.value,'$[0]') AND v.revision=json_extract(i.value,'$[1]')",
      JSON.stringify([...questions.results, ...investigations.results].map((r) => [r.id, r.revision])))).map((r) => [r.id, r.body]));
    return [...missions.map((m) => ({ kind: "mission", id: m.id, title: m.title, url: m.url, state: dispositionText(m.disposition) })),
      ...investigations.results.map((r) => ({ kind: "result", id: r.id, title: paperText(r.title), url: "/records/" + url(r.id), state: "published result" }))]
      .map((w) => ({ ...w, text: body.get(w.id) || "" }));
  } catch {
    console.error("paper: missions unreadable");
    return [];
  }
}
const NUMBERED = /\b(?:Theorem|Lemma|Proposition|Corollary|Equation|Table|Definition|Algorithm|Conjecture)\s*\(?[A-Z]?\.?\d+(?:\.\d+)*\)?/g;
// A mission belongs to a claim when it names the claim's own record or its numbered result.
const namesClaim = (r) => {
  const names = [...(r.fields.location || "").matchAll(NUMBERED)].map((m) => m[0]);
  const ids = [r.key, ...(r.history || []).filter((h) => h.event === "recorded first as").map((h) => h.key)];
  return (text) => ids.some((k) => text.includes(k + "\"") || text.includes(k + ".") || text.includes(encodeURIComponent(k))) ||
    names.some((n) => new RegExp(n.replace(/[.()]/g, "\\$&") + "(?![\\d.]*\\d)").test(text));
};

// The proof register's status for each of this paper's proof records.
function proofStates(feed, g) {
  const proofs = new Map();
  for (const t of feed.rows)
    for (const p of t.papers || [])
      if (p.paper === (g.paper_version || g.slug) && p.result) {
        const prior = proofs.get(p.result);
        proofs.set(p.result, prior && prior !== t.status ? "Mixed" : t.status);
      }
  return proofs;
}
const recordAddress = (snapshot) => (key, paper) => "/papers/" + url(paper) + "?record=" + url(key) + (snapshot ? "&snapshot=" + snapshot : "");
// Everything Atlas holds about one claim, for its page, an assistant and the data address.
async function claimRecord(env, d, key, pin, feed) {
  const r = d.rows.find((x) => x.key === key);
  const [all, links, map, reported] = await Promise.all([pin ? [] : paperWork(env, d.group), paperLinks(env, d.group), wholeMap(env, pin), findings(env)]);
  const work = all.filter((w) => namesClaim(r)(w.text));
  return claimParts(d.group, d.rows, key, { address: recordAddress(pin), links, map, reported: reported || [], proofs: proofStates(feed || await proofFeed(env), d.group),
    missions: work.map(({ text, ...w }) => w) });
}
// A collection as the site's data address and an assistant read it. A claim carries its whole record.
export async function collection(env, params, slug) {
  const value = await corpus(env, params, slug);
  if (value.record?.kind !== "claim" || value.group.family !== "Papers") return value;
  const pin = params.get("snapshot");
  value.record.claim = await claimRecord(env, await paperRows(env, slug, pin), params.get("record"), pin);
  return value;
}

export async function paperPage(env, slug, sp = new URLSearchParams()) {
  if (sp.has("record") || sp.has("snapshot") || sp.get("view") === "files") return paperRecordPage(env, slug, sp);
  if (sp.get("view") === "connections") return paperConnectionsPage(env, slug, sp);
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read this paper", 404);
  const { group: g, rows } = d;
  const [every, feed, reported, work, links, held, needs, under] = await Promise.all([everyFinding(env), proofFeed(env), reportedErrors(env, g, rows), paperWork(env, g), paperLinks(env, g), paperGroups(env), g.needs ? object(env, g.needs) : [], readUnder(env, g)]);
  const about = (every || []).filter((f) => slugOf(f.paper) === slugOf(g.paper_version || g.slug)), all = every?.filter((f) => !f.withdrawal) ?? null;
  const errors = reported.map((r) => flat(r, g)), discoveries = about.filter((f) => f.kind !== "error" && !f.withdrawal);
  // What Atlas reported and then took back, with the reason.
  const taken = [...rows.filter((r) => r.kind === "error" && r.fields.withdrawal).map((r) => flat(r, g)), ...about.filter((f) => f.withdrawal && !rows.some((r) => r.key === "errors/" + f.id))];
  const names = new Map(rows.filter((r) => r.kind === "claim").map((r) => [r.key, (r.fields.location || "").replace(/,? PDF p.*$/, "").slice(0, 60) || r.key.split("/")[1]]));
  // A fragment is invisible to a non-browser reader. Give a shared question just its own evidence.
  if (sp.has("finding")) {
    insist(all, "Findings are temporarily unavailable", 503);
    const selected = [...errors, ...discoveries, ...taken].find(f => f.id === sp.get("finding"));
    insist(selected, "This finding is unavailable for this paper", 404);
    return inWordsOf(g.shorthands, () => page(g.title, '<p class=crumb>' + link("/papers/" + url(g.slug), "Back to the paper") +
      '</p><h1 class=paper-title>' + mathText(g.title) + '</h1><p>' +
      original(g) +
      '</p>' + newerNotice(g, selected.claims?.[0]?.key) + findingCard(selected, null, g, true, names) + guideScript, 200, guideHeaders, "/papers/"+url(g.slug)+"?finding="+url(selected.id)));
  }
  const proofs = proofStates(feed, g);
  const byId = (a, b) => a.key.localeCompare(b.key, "en", { numeric: true });
  const claims = rows.filter((r) => r.kind === "claim").sort(byId);
  const index = evidenceIndex(rows);
  const gaps = rows.filter(r => evidenceKind(r) === "gap" && !r.fields.withdrawal);
  const questions = rows.filter(r => r.kind === "open question" && !r.fields.withdrawal).sort(byId);
  const record = (r) => "/papers/" + url(g.slug) + "?record=" + url(r.key);

  const claimBlock = (c) => {
    const id = c.key.split("/")[1];
    const tests = index.tests.get(c.key) || [];
    const flagged = errors.filter((f) => f.claims.some((k) => k.key === c.key));
    const states = tests.map((r) => checkStatus(r, proofs.get(r.key.split("/")[1]), index));
    const lead = c.cells ? tableStatus(c) : claimStatus(c, flagged.length && errorStatus(flagged[0], flagged[0].detail), states);
    return "<li class=claim data-status=" + lead[0] + " id=" + esc(id) + "><details><summary class=claim-status>" +
      esc(paperText(c.fields.location || id)) + " <span>" + esc(lead[1]) + "</span></summary>" +
      "<p class=claim-text>" + mathText(paperText(c.fields.statement || c.title)) + "</p>" + (c.words && c.cells ? ownWords(c.words) : "") +
      "<p>" + link(record(c), c.cells ? "See the values and their checks" : "See the whole record or report an error") + "</p>" + (c.cells ? "" : paperTask(g,record(c),c.key)) +
      (c.fields.withdrawal ? "<p class=claim-note>" + esc(paperText(c.fields.withdrawal)) + "</p>" : "") +
      flagged.map((f) => "<p class=claim-note>" + link("#" + f.id, "See the reported error") + ": " + mathText(f.headline || "") + "</p>").join("") +
      (tests.length ? "<ul class=claim-tests>" + tests.map((r, i) =>
        "<li>" + esc(states[i][1]) + ": " + link(record(r), paperText(r.fields.title || r.title)) + outputLinks(index,r,record) +
        (r.fields.correspondence && /differs|as proved/i.test(r.fields.correspondence) && r.fields.note ? "<p>" + mathText(paperText(r.fields.note)) + "</p>" : "") +
        "</li>").join("") + "</ul>" : "") + "</details></li>";
  };
  const tableStatus = (c) => {
    const states = c.cells.map((k) => (index.tests.get(k) || []).map((t) => checkStatus(t, null, index)[0]).filter((x) => x === "calc" || x === "error"));
    const checked = states.filter((x) => x.length).length, failed = states.filter((x) => x.includes("error")).length;
    return [failed ? "error" : checked ? "calc" : "none", plural(c.cells.length, "value") + (checked ? " · " + checked + " checked" : " · not yet checked") + (failed ? " · " + failed + " not reproduced" : "")];
  };
  const proved = [...proofs].filter(([id,status]) => {
    const result = index.records.get("results/"+id);
    return status === "Proved" && result && evidenceKind(result) !== "gap" && !result.fields.withdrawal;
  }).length;
  const current = claims.filter((c) => !c.fields.withdrawal && !c.part_of);
  const withdrawn = claims.filter((c) => c.fields.withdrawal);
  return inWordsOf(g.shorthands, () => page(g.title,
    "<p class=crumb>" + link("/papers", "Papers") + "</p>" +
    "<h1 class=paper-title>" + mathText(g.title) + "</h1>" +
    "<p class=paper-meta>" + esc(authorsLine(g.authors)) + (g.published ? " · " + esc(g.published.slice(0, 4)) : "") +
    " · " + esc(fieldName(g.category)) + " · " + original(g) + "</p>" + newerNotice(g) +
    '<div class="actions paper-actions">' + (errors.length ? '<a class=button href=#errors>Read ' + plural(errors.length, "reported error") + '</a>' : '') +
    '<a class="' + (errors.length ? 'button secondary' : 'button') + '" href=#claims>Browse ' + plural(current.length, "claim") + '</a>' +
    link("/assistants","Connect your assistant") + '</div>' +
    (proved ? "<p>" + plural(proved, "formal target") + " marked proved. Check the assumptions against the paper.</p>" : "") +
    (!all && !errors.length ? unavailable : errors.length ? '<section id=errors><h2>Reported errors</h2><p>Each error is a report. Compare it with the paper before relying on it. Anyone may dispute it.</p>' +
      errors.map((f) => findingCard(f, null, g, false, names)).join("") + "</section>" : "") +
    (discoveries.length ? "<section><h2>Results that follow from this paper</h2><p>Atlas reached these itself. It does not call them new until someone has searched for earlier work.</p>" + discoveries.map((f) => findingCard(f, null, g)).join("") + "</section>" : "") +
    (work.length ? "<section id=missions><h2>Missions and results about this paper</h2><ul class=papers>" + work.map((w) => "<li>" + link(w.url, w.title) + "<p>" +
      (w.kind === "mission" ? "Mission · " : "") + esc(w.state) + "</p></li>").join("") + "</ul></section>" : "") +
    linkedSection(g, links, new Map(held.map((h) => [h.slug, h]))) +
    '<section id=claims><h2>What the paper claims</h2><p>Open a claim to check the source, ask an assistant or report an error.</p>' +
    '<div id=claim-filter hidden><div class=filter><label>Find a claim<input type=search placeholder="Try a theorem or phrase"></label>' +
    '<label>Check status<select><option value="">All statuses</option></select></label></div><p role=status></p></div>' +
    '<ol class=claims>' + current.map(claimBlock).join("") + '</ol><button hidden>Show more claims</button></section>' +
    (questions.length ? "<section id=questions><h2>Questions the authors leave open</h2><p>Each was open when the authors wrote this version. Where Atlas knows a later answer, it is given.</p><ul class=papers>" + questions.map((r) =>
      "<li><a href=\"" + esc(record(r)) + "\">" + mathText(paperText(r.fields.statement)) + "</a><p>" + esc(paperText(r.fields.location)) + "</p>" +
      (r.fields.answer ? "<p><strong>Answered since.</strong> " + mathText(paperText(r.fields.answer)) + "</p>" : "") + "</li>").join("") + "</ul></section>" : "") +
    gapSection(gaps, needs, record) +
    "<p>" + link("/tasks?paper=" + url(g.slug), "Open work on this paper") + "</p>" +
    (withdrawn.length ? "<details><summary>Withdrawn by Atlas (" + withdrawn.length + ")</summary><ul>" + withdrawn.map((c) => "<li id=" + esc(c.key.split("/")[1]) + ">" +
      link(record(c), c.key.split("/")[1]) + " · " + esc(paperText(c.fields.location || "")) + " · " + esc(paperText(c.fields.withdrawal)) + "</li>").join("") + "</ul></details>" : "") +
    (taken.length ? "<details><summary>Errors and results that Atlas reported and has withdrawn (" + taken.length + ")</summary>" + taken.map((f) => findingCard(f, null, g, false, names)).join("") + "</details>" : "") +
    under.filter((u) => u.weak).map((u) => "<p><strong>The instructions behind this reading were later found weak.</strong> " + esc(u.weak.because) + " Claims of such papers go first when Atlas draws claims for review.</p>").join("") +
    (under.length ? "<details><summary>How Atlas read this paper</summary><ul>" + under.map((u) => "<li>" + link("/instructions/" + url(u.set), u.title) + ", version " + u.version + (u.model ? ", " + esc(u.model) : "") + "</li>").join("") + "</ul></details>" : "") +
    "<p class=paper-foot>" + link("/papers/" + url(g.slug) + "?view=files", "Browse all public records for this paper") + "</p>" + guideScript, 200, guideHeaders, "/papers/"+url(g.slug)));
}

// What stopped the checks. Results that lack the same thing in the same table or figure stand together.
const WANTS = { missing_material: "the paper does not print the data that a check needs", figure_only: "the values stand only in a figure", missing_premise: "a step, definition or condition is missing", ambiguous_source: "the passage can be read in two ways" };
function gapSection(gaps, needs, record) {
  const told = new Set(needs.flatMap((i) => i.gaps)), rest = gaps.filter((r) => !told.has(r.key) && couldNot(r)[0] === "gap");
  const total = needs.reduce((n, i) => n + i.results, 0) + rest.length;
  return total ? "<details><summary>What Atlas could not check (" + total.toLocaleString("en-GB") + ")</summary>" + (needs.length ? "<p>Your assistant can look for what is missing. Ask it for " + "<code>next_task</code> with kind missing.</p>" : "") + "<ul>" +
    needs.map((i) => "<li><strong>" + esc(i.place) + "</strong>, " + plural(i.results, "result") + ": " + WANTS[i.why] + ". " + mathText(paperText(i.says)) + " " + link(record({ key: i.gaps[0] }), i.results > 1 ? "The first of them" : "The record") + "</li>").join("") +
    rest.slice(0, 60).map((r) => "<li>" + link(record(r), r.key.split("/")[1]) + " · " + esc(couldNot(r)[1].replace(/^Could not check · /, "").replace(/^./, (c) => c.toUpperCase())) + ". " + mathText(paperText(r.fields.reason || r.title)) + "</li>").join("") + "</ul>" +
    (rest.length > 60 ? "<p>" + (rest.length - 60).toLocaleString("en-GB") + " more are among this paper’s records.</p>" : "") + "</details>" : "";
}
// How many uses a reader has named, by kind, and how many passages wait for a reader.
const useCount = (p) => [...Object.entries(p.read).sort((a, b) => Object.keys(USES).indexOf(a[0]) - Object.keys(USES).indexOf(b[0])).map(([k, n]) => (k === "cites" ? "only cites it" : USES[k].out) + (n > 1 ? " (" + n + ")" : "")),
  ...(p.unread ? [plural(p.unread, "passage") + " nobody has read"] : [])].join(" · ");
function linkedSection(g, links, held) {
  const uses = linkedPapers(links, g.slug, "out"), used = linkedPapers(links, g.slug, "in");
  if (!uses.length && !used.length) return "";
  const page = "/papers/" + url(g.slug) + "?view=connections";
  const block = (label, papers, side) => !papers.length ? "" : "<h3>" + label + " (" + papers.length + ")</h3><ul class=papers>" + papers.slice(0, 5).map((p) => "<li>" + link(page + "&with=" + url(p.paper), held.get(p.paper)?.title || p.paper) +
    "<p>" + (side === "in" ? "That paper: " : "This paper: ") + esc(useCount(p)) + "</p></li>").join("") + "</ul>" + (papers.length > 5 ? "<p>" + link(page, "See all " + papers.length) + "</p>" : "");
  return "<section id=connections><h2>Connections with other papers</h2>" + block("Papers in Atlas that use this one", used, "in") + block("Papers in Atlas that this one uses", uses, "out") + "</section>";
}
// Every passage that links a paper with others, with what a reader said of it.
async function paperConnectionsPage(env, slug, sp) {
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read this paper", 404);
  const { group: g } = d, root = "/papers/" + url(g.slug), only = sp.get("with");
  const [links, held, map] = await Promise.all([paperLinks(env, g), paperGroups(env), wholeMap(env)]);
  const groups = new Map(held.map((h) => [h.slug, h]));
  const result = (paper, key) => { const n = map?.at.get(paper + "/" + key); return link("/papers/" + url(paper) + "?record=" + url(key), (n !== undefined && map.nodes[n][2]) || key.split("/")[1]); };
  const end = ([paper, keys], place) => keys.length ? keys.slice(0, 4).map((k) => result(paper, k)).join(", ") + (keys.length > 4 ? " and " + (keys.length - 4) + " more" : "") : esc(place || "the paper");
  const items = (paper, dir) => links.filter((l) => l[dir === "out" ? "from" : "to"][0] === g.slug && l[dir === "out" ? "to" : "from"][0] === paper)
    .sort((a, b) => Object.keys(STATES).indexOf(account(a)) - Object.keys(STATES).indexOf(account(b)))
    .map((l) => ({ ...l, ends: l.from[1].length || l.to[1].length || l.at || l.place ? " " + end(l.from, l.at || "The paper") + " → " + end(l.to, l.place) : "",
      judged: l.state === "reviewed" ? " " + link(exact(l.record), l.own ? "Reviewed by its author’s own assistants" : "Confirmed by two reviewers") + "." : "" }))
    .map((l) => "<li><strong>" + (l.kind ? esc((l.kind === "cites" ? "Only cites it" : USES[l.kind].out.replace(/^./, (c) => c.toUpperCase()))) : "Not read yet") + ".</strong>" + l.ends + (l.how ? "<p>" + mathText(l.how) + l.judged + "</p>" : "") + (l.mismatch ? "<p><strong>It goes beyond what the other result says.</strong> " + mathText(l.mismatch) + "</p>" : "") +
      (l.words ? "<blockquote class=own-words>" + inWordsOf(groups.get(l.seen_in || l.from[0])?.shorthands, () => mathText(l.words)) + "</blockquote>" : "") + "</li>").join("");
  const section = (label, dir) => {
    const papers = linkedPapers(links, g.slug, dir).filter((p) => !only || p.paper === only);
    return papers.length ? "<h2>" + label + "</h2>" + papers.map((p, i) => "<details" + (only || i === 0 ? " open" : "") + "><summary>" + mathText(groups.get(p.paper)?.title || p.paper) + " <span class=dim>" + esc(useCount(p)) + "</span></summary><p>" + link("/papers/" + url(p.paper), "Open that paper") + "</p><ul>" + items(p.paper, dir) + "</ul></details>").join("") : "";
  };
  const body = section("Where that paper uses this one".replace("that paper uses", only ? "that paper uses" : "other papers use"), "in") + section(only ? "Where this paper uses that one" : "Where this paper uses others", "out");
  insist(body, "Atlas has recorded no link between these papers", 404);
  return page("Connections of " + g.title, "<p class=crumb>" + link("/papers", "Papers") + " / " + link(root, g.title) + "</p><h1 class=paper-title>Connections</h1><p>" + mathText(g.title) + "</p>" +
    "<p>A program found each passage in the papers’ own LaTeX. Where a reader has compared the two papers, the link says how one result uses the other. " + (links.some((l) => l.state === "reviewed") ? "A link that two reviewers confirmed says so. Nobody has judged the others." : "No reviewer has judged these links yet.") + "</p>" + body +
    (only ? "<p>" + link(root + "?view=connections", "See this paper’s other connections") + "</p>" : ""), 200, {}, root + "?view=connections" + (only ? "&with=" + url(only) : ""));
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
  const q = plainNumber(sp.get("q") || "").toLowerCase(), field = sp.get("field") || "";
  const errorsBy = new Map();
  for (const f of all || []) if (f.kind === "error") errorsBy.set(slugOf(f.paper), (errorsBy.get(slugOf(f.paper)) || 0) + 1);
  const fields = [...new Set(groups.map((g) => fieldName(g.category)))].sort();
  const shown = groups.filter((g) => (!field || fieldName(g.category) === field) &&
    (!q || (g.title + " " + (g.authors || []).join(" ") + " " + g.slug.replace("_", "/")).toLowerCase().includes(q)))
    .sort((a, b) => String(b.published || "").localeCompare(String(a.published || "")) || a.title.localeCompare(b.title));
  const section=paginate("/papers",sp,shown,30);
  return page("Papers", "<h1>Papers Atlas has read</h1><p class=lead>See the claims recorded for each paper, their source locations and the checks reported so far.</p>" + (!all ? unavailable : "") +
    "<form class=filter action=/papers><label>Title, author or paper ID<input type=search name=q value=\"" + esc(sp.get("q") || "") + "\"></label>" +
    "<label>Field<select name=field><option value=\"\">All fields</option>" + fields.map((f) => "<option" + (f === field ? " selected" : "") + ">" + esc(f) + "</option>").join("") + "</select></label><button>Show papers</button></form>" +
    "<p class=dim>" + plural(shown.length, "paper") + "</p>" + section.nav + "<ul class=papers>" + section.rows.map((g) => {
      const e = errorsBy.get(slugOf(g.paper_version || g.slug)) || 0;
      return "<li><a href=\"/papers/" + esc(url(g.slug)) + "\">" + mathText(g.title) + "</a><p>" + esc(authorsLine(g.authors)) +
        (g.published ? " · " + esc(g.published.slice(0, 4)) : "") + " · " + esc(fieldName(g.category)) + "</p><p>" +
        plural(Math.max(0, (g.counts?.claim || 0) - (g.withdrawn_claims || 0) - (g.values || 0)), "claim") + (g.withdrawn_claims == null ? " including any withdrawals" : "") + (e ? " · <strong class=has-error>" + plural(e, "reported error") + "</strong>" : "") + "</p></li>";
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
  return page("Findings", "<h1>Findings</h1><p class=lead>These reports flag possible problems, and results that follow from the papers. Open a paper to compare each report with the claim it concerns. A proof or calculation checks a particular statement under specific assumptions. Whether it applies to the paper is a separate question.</p>" +
    "<p class=tabs>" + tab("/findings", "Reported errors (" + errors.length.toLocaleString("en-GB") + ")", kind === "error" && !machine) +
    tab("/findings?checked=machine", "With recorded machine checks (" + errors.filter(machineChecked).length + ")", machine) +
    tab("/findings?kind=new", "Results that follow (" + all.filter((f) => f.kind !== "error").length + ")", kind !== "error") + "</p>" +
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
  const claims = groups.reduce((n, g) => n + (g.counts?.claim || 0) - (g.withdrawn_claims || 0) - (g.values || 0), 0);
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
      " A results table counts as one claim.</p>" + (all ? "<p>" + link("/findings", plural(errors.length, "reported error")) + " · " +
        link("/findings?checked=machine",errors.filter(machineChecked).length.toLocaleString("en-GB")+" with recorded machine checks") + "</p>" : unavailable) + "</div>" +
    (serious.length ? "<section><h2>Reported errors with machine checks</h2>" + serious.map((f) => findingCard(f, heldPapers(groups))).join("") + "<p>" + link("/findings", "All findings") + "</p></section>" : "") +
    "<section><h2>Open missions</h2>" +
    (missions === null ? "<p>Open missions are temporarily unavailable. Please try again shortly.</p>" :
    !open.length ? "<p>No missions are available right now. You can still explore papers and report a concern.</p>" :
    "<ul class=papers>" + open.map((m) => "<li>" + link(m.url, m.title) + "<p>" + esc(m.field || "") + " · " +
      plural(m.milestones || 0, "milestone") + " · " + (m.milestones_with_evidence || 0) + " with accepted evidence</p></li>").join("") + "</ul>") + "<p>" + link("/missions", "All missions") + "</p></section>" +
    "<section class=steps><h2>Take part</h2><p>Connect your assistant and say “start”. It takes one open task, does it in that chat and hands in the result for two reviews. The tasks come from missions and from the map of papers: a part of a paper to read, an argument to check, a wrong result to repair.</p><p>" +
    link("/tasks","Open work") + " · " + link("/take-part","How to contribute") + " · " + link("/assistants","Use an AI assistant") + "</p></section>");
}

export function takePartPage() {
  return page("Take part", "<h1>Take part in Atlas</h1><p class=lead>Start with a question. You can read the sources and try a calculation before creating an account.</p>" +
    "<section class=steps><h2>How it works</h2><ol>" +
    "<li><strong>Pick a task.</strong> "+link("/tasks","Open work")+" lists tasks on papers that fit one chat. "+link("/missions","Missions")+" ask larger questions, one milestone at a time.</li>" +
    "<li><strong>Gather evidence.</strong> Work independently or "+link("/assistants","try a task with your assistant")+". "+link("/instructions","The instructions")+" for each kind of work are public. Check the sources and record any limits.</li>" +
    "<li><strong>Submit for review.</strong> "+link("/account/email","Sign in or create an account")+". Preview the evidence, public credit and assistance on the milestone page before sending.</li>" +
    "<li><strong>Follow the decision.</strong> Two reports, each sealed until both are in, decide a submission. They come from two referees, or from two separate chats with one referee’s assistants. If they disagree, you are asked to correct the work or answer the objection. A Lean proof of a statement that was reviewed before needs no report: two proof checkers decide it. "+esc(submissionPublicity)+"</li></ol></section>" +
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
    "<li><strong>Reported errors.</strong> Check each report’s evidence. AI readings can share mistakes. A formal proof, calculation or milestone check has its own assumptions and scope.</li>" +
    "<li><strong>Judgement.</strong> No program can say whether a sentence means what a paper means, so readers decide that, people and AI models. " + link("/instructions", "The instructions they work under") + " are public, and so is " + link("/readers", "how often they are wrong") + ".</li>" +
    "<li><strong>Can't say.</strong> When a claim cannot be checked, Atlas says so and records why.</li></ul></section>" +
    "<section><h2>What to look for</h2><ul><li>Read each check separately. A calculation and a measurement can disagree.</li><li>Trace numbers back to the source, units and method.</li><li>\"Can't say\" is an answer.</li><li>Look for later corrections before citing a result.</li></ul></section>" +
    "<section><h2>Who runs it</h2><p>Atlas is maintained by Graham Wallington for Xeroth AI Limited, registered in England and Wales, company number 15994337. To dispute a claim or a finding, open it on its paper's page and choose Report an error; a referee assesses the report and the decision is published.</p><p>Atlas's software and proof tooling are released under the Apache 2.0 licence and its own research text under CC BY 4.0. Quoted papers keep their original terms. " +
    link("https://github.com/OpenXeroth/xeroth-atlas", "Source code") + "</p></section>");
}

const LABELS = [["statement", "Statement"], ["location", "Where in the paper"], ["premises", "Premises"], ["regime", "Where it applies"],
  ["claim", "Claim it tests"], ["correspondence", "How it matches the paper"], ["note", "Note"], ["theorem", "Lean theorem"],
  ["quantity", "Quantity"], ["units", "Units"], ["reported_value", "Value the paper reports"], ["computed", "Value Atlas computed"],
  ["outcome", "Outcome"], ["reason", "Reason"], ["finding", "Finding"], ["supersedes", "Replaces"], ["withdrawal", "Withdrawn"],
  ["contributor", "Contributor"], ["accepted_at", "Accepted"], ["verdict", "Verdict"], ["kernels", "Accepted by"], ["judge", "Run with"], ["checked_at", "Checked on"], ["answer", "Answered since"]];
const KINDS = { "open question": "Question the authors leave open", argument: "Printed argument, checked step by step", survival: "Check after an error", recomputed: "Recomputed number", claim: "Claim", proof: "Proof", calculation: "Calculation", measurement: "Measurement", gap: "Gap",
  "paper review": "Reading report", "research report": "Formalisation report", "paper artifact": "Paper file",
  "Captain mission": "Proof work", "Captain review": "Proof review", "blind reading": "Blind reading", "proof receipt": "Lean proof receipt", "proof checkers": "Result of two proof checkers", "check output": "Calculation output" };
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
  const [source, claim] = await Promise.all([
    !pinned && r.blob && (r.path || r.record) ? recordNow(env, g, r, snapshot).then((now) => now.record) : null,
    r.kind === "claim" ? claimRecord(env, d, key, pinned ? snapshot : null, feed) : null,
  ]);
  const saved = root + "?record=" + url(key) + "&snapshot=" + snapshot;
  const index = evidenceIndex(rows);
  const targets = index.tests.get(key) || [];
  const files = index.files(r);
  const connected = [...targets, ...files].filter((x,i,a) => a.indexOf(x) === i);
  const related = connected.length ? "<h2>Linked records</h2><ul>" + connected.map(x =>
    "<li>" + link(recordUrl(x.key), kindName(x) + " · " + x.key.split("/").pop()) +
    (targets.includes(x) || x.check_output ? " · " + esc(checkStatus(x, null, index)[1]) : "") +
    outputLinks(index,x,y => recordUrl(y.key)) + "</li>").join("") + "</ul>" : "";
  if (claim && sp.has("data")) return Response.json(claim, { headers: { "access-control-allow-origin": "*" } });
  const fieldRows = inWordsOf(g.shorthands, () => LABELS.filter(([k]) => f[k]).map(([k, label]) => "<dt>" + esc(label) + "</dt><dd>" +
    (k === "claim" ? f.claim.split(/([,\s]+)/).map(c =>
      index.records.get("claims/" + c)?.kind === "claim" ? link(pinned ? recordUrl("claims/" + c) : root + "#" + c, c) : esc(c)).join("") : r.key.startsWith("checks/") ? prose(f[k]) : mathText(f[k])) + "</dd>").join(""));
  const title = f.title || (r.kind === "claim" ? "Claim " + id + (f.location ? " · " + f.location : "") :
    r.title === r.key ? r.key.split("/").pop() : r.title);
  return inWordsOf(g.shorthands, () => page(paperText(title), top + "<p class=paper-meta>" + esc(kindName(r)) + "</p><h1 class=paper-title>" +
    mathText(paperText(title)) + "</h1>" +
    "<p>" + original(g) + "</p>" +
    (r.record ? "<p>" + link(exact(r.record), r.key.startsWith("checks/") ? "Read the whole check" : "Read the accepted reading that recorded this") + "</p>" : "") +
    (evidenceKind(r) === "gap" ? "<p><strong>" + esc(couldNot(r)[1]) + ".</strong></p>" + (r.found ? "<p>It stands at " + link(r.found.address, r.found.address) + ". " + mathText(r.found.holds) + "</p>" : "") : "") +
    (r.kind === "open question" && !f.answer && !f.withdrawal ? "<p>" + link("/missions/questions/" + url(["open", g.paper_version, key.split("/")[1]].join(":")), "What Atlas holds on this question, and how to propose a mission on it") + "</p>" : "") +
    (r.checked_by && !f.withdrawal ? "<p><strong>" + esc(checkStatus(r, null, index)[1]) + ".</strong></p>" : "") +
    (r.kind === "claim" && !pinned ? paperTask(g,recordUrl(key),key) + guideScript : "") +
    (r.kind==="claim" && source ? "<p>"+link("#report","Report an error")+"</p>" : "")+
    (claim ? newerNotice(g, key) + claimHtml(claim, { root: recordUrl(key) }) : related + (fieldRows ? "<dl class=finding-detail>" + fieldRows + "</dl>" : "") + (r.kind === "open question" ? ownWords(r.words) : "")) +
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
    "<p>" + link(root, pinned ? "Open the current paper" : "Back to the paper") + "</p>", 200, r.kind === "claim" && !pinned ? guideHeaders : {},recordUrl(key)));
}
