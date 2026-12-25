// The whole record of one claim, in the order of the white paper's table. The page, an assistant and the data
// address build it from the same published rows.
import { checkStatus, evidenceIndex, evidenceKind, leavesOpen, openAfter, sourceLink } from "./evidence.mjs";
import { paperFields, paperText } from "./atlas-copy.mjs";
import { KINDS, STATES, errorsBelow, linksOf, nodeOf, reach, recordAddress } from "./connections.mjs";
import { CHECKS, REVIEWED, TIE, unsupported } from "./findings.mjs";
import { commandsIn, inWordsOf } from "./formulas.mjs";
import { broken, fault, incomplete, label, note, notice } from "./outcomes.mjs";
import { esc, link, mathText, richText, url } from "./views.mjs";

const NAMES = { argument: "Printed argument", survival: "After an error", recomputed: "Recomputed number", proof: "Proof", local_proof: "Proof", operator: "Calculation", measurement: "Measurement", gap: "Could not check",
  research_run: "Experiment", instrument: "Experiment", result: "Result", claim: "Claim", error: "Error" };
const day = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
export const versionOf = (v) => /v(\d+)$/.exec(v || "")?.[1];
// A newer version on arXiv than the one Atlas read.
export function newerVersion(g) {
  const read = versionOf(g.paper_version), latest = versionOf(g.latest);
  return read && latest && Number(latest) > Number(read) ? { version: g.latest, date: g.latest_date } : null;
}
// Whether the passage behind a claim stands unchanged in the newer version. Undefined when Atlas has not compared them.
const kept = (g, key) => g.compared === g.latest && g.unchanged && /^claims\/c\d+$/.test(key) ? g.unchanged.includes(key.split("/")[1]) : undefined;
export const newerNotice = (g, key) => {
  const n = newerVersion(g), same = n && key ? kept(g, key) : undefined;
  return n ? "<p class=notice>Atlas read version " + versionOf(g.paper_version) + ". The authors published " +
    link("https://arxiv.org/abs/" + n.version, "version " + versionOf(n.version)) + (n.date ? " on " + esc(day(n.date)) : "") + ". " +
    (same === true ? "The passage behind this claim stands there word for word." : same === false ? "The passage behind this claim has changed there or is gone." :
      !key && g.compared === g.latest && g.unchanged ? "Word for word, " + g.unchanged.length + " of the recorded passages stand there too. Each claim says whether its own does." :
      "What this page says may not hold for it.") + "</p>" : "";
};

// Everything the record holds about one claim. address(key, paper) gives the address of another record.
export function claimParts(g, rows, key, { address, proofs = new Map(), missions = [], links = [], map = null, reported = [] }) {
  const index = evidenceIndex(rows);
  const r = index.records.get(key);
  const f = paperFields(r.fields);
  const own = (k) => address(k, g.slug);
  // Withdrawn claims have no links: every link leads to the current record.
  // A passage is in the words of the paper that uses the other's result, and a title in those of its own paper.
  const reference = (side) => ({ uses, passages, ...l }) => ({ ...l, url: l.key ? address(l.key, l.paper) : "/papers/" + url(l.paper), passage: passages[0],
    ...(l.paper === g.slug ? {} : { paper_title: paperText(map?.titles.get(l.paper)?.title), paper_authors: map?.titles.get(l.paper)?.authors,
      shorthands: commandsIn([l.title, side === "in" && passages[0]].join(" "), map?.titles.get(l.paper)?.shorthands) }) });
  const outward = linksOf(links, map, g.slug, [key], "out").map(reference("out")), inward = linksOf(links, map, g.slug, [key], "in").map(reference("in"));
  const node = map?.at.get(g.slug + "/" + key), report = new Map(reported.map((e) => [e.id, e]));
  const further = node === undefined ? [] : reach(map, [node], "in").filter((f) => f.depth > 1);
  const errors = (r.errors || []).map((l) => [index.records.get(l.key), l.basis]).filter(([e]) => e);
  const worked = errors.map(([e]) => e.detail).filter(Boolean);
  // What an accepted answer says is left of this claim after one of those errors.
  const survived = (id) => { const s = (r.survives || []).find((x) => x.error === id); return s && { verdict: s.verdict, what_stands: s.left, url: own(s.key), by: s.own ? "Reviewed by its author’s own assistants" : "Confirmed by two reviewers" }; };
  // One correction can answer several reported errors.
  const detail = (name) => [...new Set(worked.map((d) => d[name]).filter(Boolean))].join("\n\n") || undefined;
  const named = [...new Set((detail("corrected_by") || "").match(/\b(?:claims|results)\/[a-z]\d+\b/g) || [])];
  const parts = {
    paper: g.slug, key,
    source: { title: g.title, authors: g.authors, version: g.paper_version, location: f.location, result: r.result, url: sourceLink(g)?.[0],
      licence: r.words?.licence || undefined, newer_version: newerVersion(g) ? { ...newerVersion(g), same_passage: kept(g, key) } : undefined },
    says: f.statement, own_words: r.words, comment: f.comment,
    conditions: { premises: f.premises, applies_in: f.regime, quantity: f.quantity, definition: f.definition, units: f.units },
    values: r.cells?.map((k) => {
      const c = index.records.get(k), tests = index.tests.get(k) || [];
      return { key: k, url: own(k), says: paperText(c.fields.statement), conditions: paperText(c.fields.regime),
        checks: tests.filter((t) => !t.fields.withdrawal).map((t) => ({ key: t.key, status: checkStatus(t, proofs.get(t.key.split("/")[1]), index)[1] })) };
    }),
    part_of: r.part_of && { key: r.part_of, url: own(r.part_of) },
    errors_in_what_it_rests_on: node === undefined ? undefined : errorsBelow(map, [node]).map(({ errors, through, ...e }) => ({ ...e, url: address(e.key, e.paper),
      ...(through ? { through: { ...through, url: address(through.key, through.paper) } } : {}),
      errors: errors.map(({ id, tie }) => ({ id, url: "/papers/" + url(e.paper) + "?finding=" + url(id), ...(report.has(id) ? { severity: label(report.get(id)) || undefined, note: note(report.get(id)) || undefined, happens: fault(report.get(id)) } : {}), headline: report.get(id)?.headline, tie, checked_since: survived(id) })) })),
    rests_on: outward.filter((l) => l.rests),
    also_names: outward.filter((l) => !l.rests),
    // What the reader of the paper named, and no claim of the paper is called by.
    rests_on_unrecorded: f.rests_on_unrecorded,
    found: {
      errors: errors.map(([e, basis]) => ({ id: e.key.split("/")[1], url: "/papers/" + url(g.slug) + "?finding=" + url(e.key.split("/")[1]),
        result: e.fields.result, severity: label(e.fields) || undefined, note: note(e.fields) || undefined, headline: e.fields.headline, finding: e.fields.truth, how_shown: e.fields.how_shown,
        checked_by: (e.fields.checks || []).map((c) => CHECKS[c.kind] + (c.detail ? ": " + c.detail : "")), already_known: e.fields.known, in_the_published_version: e.fields.published, later_papers_that_use_it: e.fields.later, paper_changed_since: e.fields.newer?.length ? e.fields.newer : undefined, corrected_on_atlas: e.fields.corrections?.length ? e.fields.corrections : undefined, authors_told: e.fields.told, authors_reply: e.fields.authors_reply, tie: TIE[basis], reviewed: REVIEWED[e.fields.review] })),
      checks: (index.tests.get(key) || []).map((t) => ({ key: t.key, url: own(t.key), kind: NAMES[evidenceKind(t)] || t.kind,
        title: paperText(t.fields.title || t.fields.reason || t.fields.quantity || t.title), status: checkStatus(t, proofs.get(t.key.split("/")[1]), index)[1],
        type: evidenceKind(t), leaves_open: t.fields.withdrawal ? undefined : leavesOpen(evidenceKind(t)) })),
      missions,
    },
    fails_at: detail("fails_at"),
    corrected: detail("corrected_statement") || named.length ? { statement: detail("corrected_statement"), checked: detail("correction_check"), accepted_in: worked.map((d) => d.corrected_in).filter(Boolean).map(recordAddress)[0],
      records: named.map((k) => ({ key: k, url: own(k), title: paperText(index.records.get(k)?.title) })) } : undefined,
    correction_quality: detail("correction_quality"),
    // The conditions and corrections that the printed statement lacks, unless another error leaves nothing of it to complete.
    what_is_missing: errors.some(([e]) => broken(e.fields)) ? [] : errors.filter(([e]) => incomplete(e.fields)).map(([e]) => note(e.fields)),
    relied_on_by: { account: detail("relied_on"), claims: inward.filter((l) => l.rests), further: further.length || undefined, papers: new Set(further.map((f) => nodeOf(map, f.node).paper)).size || undefined,
      reported: errors.filter(([e]) => !e.detail?.relied_on && e.fields.consequences).map(([e]) => e.fields.consequences),
      outside: errors.filter(([e]) => e.detail?.reach).map(([e]) => ({ works: e.detail.reach, url: recordAddress(e.detail.reach_in), day: e.detail.reach_on })) },
    also_named_by: inward.filter((l) => !l.rests),
    history: (r.history || []).map((h) => ({ ...h, ...(h.record ? { url: recordAddress(h.record) } : h.key ? { url: h.key.startsWith("errors/") ? "/papers/" + url(g.slug) + "?finding=" + url(h.key.split("/")[1]) : own(h.key) } : {}) })),
    withdrawn: f.withdrawal,
    // What reviewers made of the record itself, as opposed to the claim.
    record_reviewed: r.misread ? { outcome: "wrong", reasons: r.misread.reasons, by: r.misread.own ? "Xeroth’s own assistants" : "Two reviewers", url: recordAddress(r.misread.record), day: r.misread.day } :
      r.examined ? { outcome: "right", by: r.examined.own ? "Xeroth’s own assistants" : "Two reviewers", url: recordAddress(r.examined.record), day: r.examined.day } : undefined,
    not_supported: errors.some(([e]) => unsupported(e.fields, e.detail)) || undefined,
  };
  // What the paper's own commands mean, such as \E for \mathbb{E}, for those that stand in this record.
  const words = [], record = JSON.stringify(parts, (k, v) => (typeof v === "string" && words.push(v), v)), shorthands = commandsIn(words.join("\n"), g.shorthands);
  return { ...JSON.parse(record), ...(shorthands ? { shorthands } : {}) };
}

const names = (a) => !a?.length ? "" : a.length === 1 ? a[0] : a.length === 2 ? a.join(" and ") : a[0] + " and others";
const list = (items) => "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>";
const paragraphs = (t) => t.split(/\n{2,}/).map((p) => "<p>" + richText(p) + "</p>").join("");
const where = (l) => l.result || (l.key ? l.key.split("/")[1] : "");
// One link, as a sentence: the result, how it is used, and who says so.
function linkItem(l, side) {
  const other = l.paper_title ? (l.paper_authors ? esc(names(l.paper_authors.map((a) => a.split(" ").pop()))) + ", " : "") + "<em>" + mathText(l.paper_title) + "</em>" : "";
  const named = link(l.url, [where(l), !l.key && l.place].filter(Boolean).join(" ") || "The paper");
  const theirs = (t) => l.paper_title ? inWordsOf(l.shorthands, () => mathText(t)) : mathText(t);
  return "<strong>" + named + "</strong>" + (other ? " of " + other : "") + (l.title ? ": " + theirs(l.title) : "") + (l.replaces ? " <span class=dim>(recorded first as " + esc(l.replaces.split("/")[1]) + ")</span>" : "") +
    (l.missing ? " <span class=dim>(this record is missing)</span>" : "") +
    (l.state === "read" || l.state === "reviewed" ? "<br><span class=dim>" + (side === "out" ? "This claim " + KINDS[l.kind].out : "That result " + KINDS[l.kind].in) + ".</span>" + (l.how ? " " + mathText(l.how) : "") +
      (l.mismatch ? "<br><strong>It goes beyond what the other result says.</strong> " + mathText(l.mismatch) : "") + (l.record ? "<br>" + link(recordAddress(l.record), l.own ? "Reviewed by its author’s own assistants" : "Confirmed by two reviewers") : "") : l.state === "recorded" ? "" : "<br><span class=dim>" + esc(STATES[l.state]) + "</span>") +
    (l.passage ? "<details><summary>The passage</summary><blockquote class=own-words>" + (side === "in" ? theirs : mathText)(l.passage) + "</blockquote></details>" : "");
}
const linkList = (items, side) => items.length > 12 ? list(items.slice(0, 12).map((l) => linkItem(l, side))) + "<details><summary>" + (items.length - 12) + " more</summary>" + list(items.slice(12).map((l) => linkItem(l, side))) + "</details>" :
  list(items.map((l) => linkItem(l, side)));
const aside = (items, side, label) => items.length ? "<details><summary>" + label + " (" + items.length + ")</summary>" + linkList(items, side) + "</details>" : "";
const unreviewed = (links) => links.every((l) => l.state === "reviewed") ? "" : "<p class=dim>" + (links.some((l) => l.state === "reviewed") ? "No reviewer has judged the other links yet. They do" : "No reviewer has judged these links yet. They do") + " not change what Atlas says of this claim.</p>";
// What rests on the claim above it, and what it rests on below. The lists beside the picture say the same in words.
export function picture(p, own) {
  const width = 340, w = 160, h = 42, gap = 20, shown = 4;
  const rows = (n) => Math.ceil(Math.min(n, shown) / 2), up = p.relied_on_by.claims, down = p.rests_on;
  if (!up.length && !down.length) return "";
  const top = rows(up.length) * (h + 10) + (up.length > shown ? 18 : 0), middle = top + (up.length ? 26 : 0), bottom = middle + h + (down.length ? 26 : 0);
  const height = bottom + rows(down.length) * (h + 10) + (down.length > shown ? 18 : 0);
  const cut = (t, n) => t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
  const box = (x, y, first, second, href, kind) => (href ? '<a href="' + esc(href) + '">' : "") + '<rect class="' + kind + '" x=' + x + " y=" + y + " width=" + w + " height=" + h + ' rx=6></rect><text x=' + (x + w / 2) + " y=" + (y + 18) + ">" + esc(cut(first, 24)) +
    "</text><text class=small x=" + (x + w / 2) + " y=" + (y + 33) + ">" + esc(cut(second, 28)) + "</text>" + (href ? "</a>" : "");
  const place = (list, y) => list.slice(0, shown).map((l, i) => ({ l, x: Math.min(list.length, shown) === 1 || (i === 2 && Math.min(list.length, shown) === 3) ? (width - w) / 2 : i % 2 ? w + gap : 0, y: y + Math.floor(i / 2) * (h + 10) }));
  const side = (l) => l.paper_title ? (l.paper_authors?.length ? l.paper_authors[0].split(" ").pop() + ", " : "") + l.paper.replace("_", "/") : "this paper";
  const line = (x1, y1, x2, y2, l) => "<line" + (["reviewed", "read", "recorded"].includes(l.state) ? "" : " class=unread") + " x1=" + x1 + " y1=" + y1 + " x2=" + x2 + " y2=" + y2 + ' marker-end="url(#rests)"></line>';
  const above = place(up, up.length > shown ? 18 : 0), below = place(down, bottom), centre = width / 2;
  return "<figure class=links><svg viewBox=\"0 0 " + width + " " + height + '" role=img aria-label="' + esc((up.length ? up.length + " result" + (up.length === 1 ? " rests" : "s rest") + " on this claim. " : "") + (down.length ? "It rests on " + down.length + ". " : "") + "The lists below name them.") + '">' +
    '<defs><marker id=rests viewBox="0 0 8 8" refX=7 refY=4 markerWidth=7 markerHeight=7 orient=auto><path d="M0 0L8 4L0 8z"></path></marker></defs>' +
    above.map(({ l, x, y }) => line(x + w / 2, y + h, centre + (x + w / 2 - centre) * 0.4, middle, l)).join("") + below.map(({ l, x, y }) => line(centre + (x + w / 2 - centre) * 0.4, middle + h, x + w / 2, y, l)).join("") +
    (up.length > shown ? "<text class=small x=" + centre + " y=11>and " + (up.length - shown) + " more</text>" : "") + above.map(({ l, x, y }) => box(x, y, where(l) || l.place || "A claim", side(l), l.url, "")).join("") +
    box((width - w) / 2, middle, own, "this claim", null, "own") + below.map(({ l, x, y }) => box(x, y, where(l) || l.place || "The paper", side(l), l.url, (p.errors_in_what_it_rests_on || []).some((e) => e.depth === 1 && e.paper === l.paper && e.key === l.key) ? "faulty" : "")).join("") +
    (down.length > shown ? "<text class=small x=" + centre + " y=" + (height - 4) + ">and " + (down.length - shown) + " more</text>" : "") +
    "</svg><figcaption class=dim>Each arrow points to what a result rests on." + ([...up, ...down].some((l) => l.state === "proof") ? " A dashed arrow is a reference that nobody has read." : "") + "</figcaption></figure>";
}
// Works that Atlas does not hold and that use a result found wrong.
const AFFECTED = { yes: "It needs the part that is wrong.", no: "It does not need the part that is wrong.", "not known": "Whether it needs the part that is wrong is not known." };
export const outsideWorks = ({ works, url: address, day: on }) => (works.length ? "<p><strong>Outside Atlas</strong></p>" + list(works.map((w) => link(w.source, w.title) + ", " + esc(w.place) + ", " + esc(w.uses) + ". " + AFFECTED[w.affected] + " " + mathText(w.why))) :
  "<p>A search on " + esc(day(on)) + " found no work outside Atlas that uses it.</p>") + "<p>" + link(address, "Read the accepted search") + "</p>";
const AFTER = { stands: "This claim still stands.", "not used": "This claim does not use it.", "stands in part": "This claim stands only in part.", falls: "This claim does not stand as printed." };
const EVENT = {
  "report refuted": (h) => link(h.url, "The reported error was refuted"),
  "report withdrawn": (h) => link(h.url, "Atlas withdrew the report"),
  "corrected statement accepted": (h) => link(h.url, "Corrected statement accepted"),
  "recorded": () => "Recorded",
  "recorded first as": (h) => "First recorded as " + link(h.url, h.key.split("/")[1]),
  "replaced by": (h) => "Replaced by " + link(h.url, h.key.split("/")[1]),
  "checked": (h) => "Check added: " + link(h.url, h.key.split("/")[1]),
  "error reported": (h) => link(h.url, "Error reported"),
  "corrected statement recorded": (h) => "Corrected statement recorded: " + link(h.url, h.key.split("/")[1]),
  "a claim it rests on was replaced": (h) => "A claim it rests on, " + link(h.url, h.key.split("/")[1]) + ", was replaced by " + esc(h.by.split("/")[1]),
};
const history = (events) => list(events.map((h) => (EVENT[h.event] ? EVENT[h.event](h) : esc(h.event)) + (h.date ? " · " + esc(day(h.date)) : "")));
export function ownWords(w) {
  if (!w) return "";
  return "<blockquote class=own-words>" + w.text.split("\n").map((l) => mathText(l)).join("<br>") + "</blockquote><p class=dim>" +
    (w.whole ? "The paper’s own words, printed under its " + esc(w.licence) + " licence." : w.source === "table caption" ? "The table’s caption." :
      "One sentence of the paper’s own words" + (w.licence ? "." : ". Its licence does not allow more.")) + "</p>";
}
function valuesTable(values) {
  const rows = values.map((v) => "<tr><td>" + mathText(v.conditions || "") + "</td><td>" + link(v.url, v.key.split("/")[1]) + " " + mathText(v.says) + "</td><td>" +
    esc(v.checks.length ? [...new Set(v.checks.map((c) => c.status))].join(", ") : "Not yet checked") + "</td></tr>");
  return "<details" + (values.length > 40 ? "" : " open") + "><summary>" + values.length + " values</summary><div class=table-scroll><table><thead><tr><th>Conditions</th><th>Value as printed</th><th>Checks</th></tr></thead><tbody>" +
    rows.join("") + "</tbody></table></div></details>";
}

// A later version of the paper, or a correction that its publisher registered, with which nobody has compared the finding yet.
export const changedSince = (n) => (n.correction ? "The publisher has registered " + esc(notice(n.kind)) + " for this paper: " + link("https://doi.org/" + n.correction, n.title || n.correction) :
  "The paper has changed since Atlas judged it. " + link("https://arxiv.org/abs/" + n.paper + "v" + n.version, "Version " + n.version) +
  " is dated " + esc(n.date) + (n.comment ? ", with the authors’ note “" + esc(n.comment) + "”" : "")) + ". Atlas has not compared this finding with it yet.";

// The claim as a page: ten parts, in one order. A part that Atlas does not hold says so.
export function claimHtml(p, { root }) {
  const part = (label, body) => "<dt>" + label + "</dt><dd>" + body + "</dd>";
  const c = p.conditions, conditions = [c.premises && mathText(c.premises), c.applies_in && "Where it applies: " + mathText(c.applies_in),
    c.definition && "Definitions: " + mathText(c.definition), c.quantity && "Quantity: " + mathText(c.quantity) + (c.units && !/^(dimensionless|inapplicable)$/i.test(c.units) ? " (" + mathText(c.units) + ")" : "")].filter(Boolean);
  const errors = p.found.errors.map((e) => "<strong>" + esc(e.severity || "Error reported") + ".</strong> " + (e.note ? mathText(e.note) + " " : "") + mathText(e.headline || "") + " " + link(e.url, "Read the evidence") +
    (e.paper_changed_since || []).map((n) => "<br>" + changedSince(n)).join("") +
    "<ul class=dim>" + e.checked_by.map((x) => "<li>Checked by " + mathText(x) + "</li>").join("") + (e.already_known ? "<li>Already known? " + mathText(e.already_known) + "</li>" : "") +
    (e.in_the_published_version ? "<li>In the published version: " + mathText(e.in_the_published_version) + "</li>" : "") + (e.later_papers_that_use_it ? "<li>Later papers that use it: " + mathText(e.later_papers_that_use_it) + "</li>" : "") +
    (e.authors_told ? "<li>Authors told? " + mathText(e.authors_told) + "</li>" : "") + (e.authors_reply ? "<li>The authors’ reply: " + mathText(e.authors_reply) + "</li>" : "") + "<li>" + esc(e.reviewed || REVIEWED.none) + "</li><li>" + esc(e.tie) + "</li></ul>");
  const checks = p.found.checks.map((t) => esc(t.kind) + ": " + link(t.url, t.title || t.key.split("/")[1]) + " · " + esc(t.status));
  const missions = p.found.missions.map((m) => (m.kind === "mission" ? "Mission: " : "Published result: ") + link(m.url, m.title) + (m.kind === "mission" ? " · " + esc(m.state) : ""));
  const found = [...errors, ...checks, ...missions], left = openAfter(p.found.checks.filter((t) => t.leaves_open).map((t) => t.type));
  // An error whose effect on this claim has been followed is no longer a warning.
  const reached = p.errors_in_what_it_rests_on || [], open = reached.map((e) => ({ ...e, errors: e.errors.filter((x) => !x.checked_since) })).filter((e) => e.errors.length);
  const followed = reached.flatMap((e) => e.errors.filter((x) => x.checked_since).map((x) => link(e.url, e.result || e.key.split("/")[1]) + (e.paper === p.paper ? "" : " of " + esc(e.paper.replace("_", "/"))) + " " + x.happens + ". " +
    AFTER[x.checked_since.verdict] + (x.checked_since.what_stands ? " " + mathText(x.checked_since.what_stands) : "") + " " + link(x.checked_since.url, x.checked_since.by) + "."));
  const below = open.slice(0, 6).map((e) => (e.how === "proof" ? "Its proof refers to " : "It rests on ") + link(e.url, e.result || e.key.split("/")[1]) + (e.paper === p.paper ? "" : " of " + esc(e.paper.replace("_", "/"))) +
    (e.through ? " through " + link(e.through.url, e.through.result || e.through.key.split("/")[1]) : "") + ". " + e.errors.slice(0, 1).map((x) => esc(x.severity || "Error reported") + ". " + (x.headline ? mathText(x.headline) + " " : "") + link(x.url, "Read the evidence") + (x.tie === TIE.number ? ". " + esc(TIE.number) : "")).join("") +
      (e.errors.length > 1 ? " " + (e.errors.length - 1) + " more " + (e.errors.length === 2 ? "is" : "are") + " reported there." : ""));
  const more = open.length - below.length;
  // A record that is no longer current says so before anything else.
  const next = p.withdrawn && p.history.find((h) => h.event === "replaced by" && h.url);
  const old = !p.withdrawn ? "" : "<div class=notice role=note><p><strong>" + (next ? "Atlas has replaced this record.</strong> Read " + link(next.url, next.key.split("/")[1]) + " instead." : "Atlas has withdrawn this record.</strong> " + mathText(p.withdrawn)) + "</p></div>";
  return old + (below.length ? "<div class=notice role=note><p><strong>An error is reported in something this claim rests on.</strong></p>" + list(below) + (more ? "<p>" + more + " more are in this record’s data.</p>" : "") + "</div>" : "") + (followed.length ? list(followed) : "") +
    "<dl class=finding-detail id=record>" +
    part("Source", (p.source.authors ? esc(names(p.source.authors)) + ", " : "") + "<em>" + mathText(p.source.title) + "</em>" + (p.source.url ? ", " + link(p.source.url, "arXiv " + p.source.version) : "") +
      (p.source.location ? ", " + mathText(p.source.location) : "")) +
    part("What it says", "<p>" + mathText(p.says || "") + "</p>" + (p.record_reviewed ? "<p>" + (p.record_reviewed.outcome === "right" ? p.record_reviewed.by + " compared this record with the paper and found it right." :
      "<strong>" + p.record_reviewed.by + " found that this record does not say what the paper says.</strong> " + mathText(p.record_reviewed.reasons[0])) + " " + link(p.record_reviewed.url, "Read the review") + "</p>" : "") + ownWords(p.own_words) + (p.part_of ? "<p>One value of " + link(p.part_of.url, "the paper’s " + p.part_of.key.split("/")[1].replace("-", " ")) + ".</p>" : "") + (p.values ? valuesTable(p.values) : "")) +
    (p.comment ? part("Atlas’s comment", mathText(p.comment)) : "") +
    part("Conditions", conditions.length ? conditions.map((t) => "<p>" + t + "</p>").join("") : "Atlas has recorded none.") +
    part("What it rests on", picture(p, p.source.result || (p.source.location || "This claim").split(/[,;]/)[0]) +
      (p.rests_on.length ? linkList(p.rests_on, "out") : p.rests_on_unrecorded ? "" : "<p>Atlas has recorded nothing that this claim rests on.</p>") +
      (p.rests_on_unrecorded ? "<p>The reading of the paper names " + mathText(p.rests_on_unrecorded) + ". Atlas has no claim of the paper by that name.</p>" : "") + aside(p.also_names, "out", "Other results it names") + unreviewed([...p.rests_on, ...p.also_names])) +
    part("What was found", found.length ? list(found) + (left ? "<p class=dim>" + left + "</p>" : "") : "Nobody has checked this claim yet.") +
    part("Where the proof fails", p.fails_at ? paragraphs(p.fails_at) : p.found.errors.length ? "Atlas has not yet written this part. The evidence of each error is linked above." : "No failure is recorded.") +
    part("Corrected statement", p.corrected ? (p.corrected.statement ? paragraphs(p.corrected.statement) : "") + (p.corrected.checked ? paragraphs(p.corrected.checked) : "") + (p.corrected.accepted_in ? "<p>" + link(p.corrected.accepted_in, "The accepted correction") + "</p>" : "") +
      list(p.corrected.records.map((x) => link(x.url, x.key.split("/")[1]) + (x.title ? ": " + mathText(x.title) : ""))) : p.what_is_missing.length ? "<p>" + p.what_is_missing.map(mathText).join("</p><p>") + "</p><p class=dim>Nobody has written out the corrected statement yet.</p>" : "None is recorded." +
      (p.not_supported ? " Reviewers confirmed the error, so this claim is not supported as printed. " + link("/tasks?kind=repair&paper=" + url(p.paper), "Its repair is open work") + "." : "")) +
    part("How good the correction is", p.correction_quality ? paragraphs(p.correction_quality) : p.corrected || p.what_is_missing.length ? "Atlas has not yet looked at this." : "There is no correction to judge.") +
    part("What relied on it", (p.relied_on_by.account ? paragraphs(p.relied_on_by.account) : "") + (p.relied_on_by.reported || []).map((t) => "<p>" + mathText(t) + "</p>").join("") +
      (p.relied_on_by.claims.length ? linkList(p.relied_on_by.claims, "in") : p.relied_on_by.account || p.relied_on_by.reported?.length ? "" : "<p>Atlas has recorded nothing that rests on this claim.</p>") +
      (p.relied_on_by.further ? "<p>" + p.relied_on_by.further + " more " + (p.relied_on_by.further === 1 ? "claim rests" : "claims rest") + " on those" + (p.relied_on_by.papers > 1 ? ", in " + p.relied_on_by.papers + " papers" : "") + ".</p>" : "") + p.relied_on_by.outside.map(outsideWorks).join("") +
      aside(p.also_named_by, "in", "Other results that name it")) +
    part("History", p.history.length ? history(p.history) : "No earlier entry.") + "</dl>" +
    "<p>" + link(root + "&data=1", "This record as data") + "</p>";
}
