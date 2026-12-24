// The whole record of one claim, in the order of the white paper's table. The page, an assistant and the data
// address build it from the same published rows.
import { checkStatus, evidenceIndex, evidenceKind, sourceLink } from "./evidence.mjs";
import { paperFields, paperText } from "./atlas-copy.mjs";
import { CHECKS, SEVERITY } from "./findings.mjs";
import { esc, link, mathText, richText, url } from "./views.mjs";

const TIE = {
  read: "A reader matched this error to this claim.",
  named: "The report’s own evidence names this claim.",
  number: "Atlas matched the two by the number of the result. No reader has yet confirmed that the error concerns this claim.",
};
const NAMES = { proof: "Proof", local_proof: "Proof", operator: "Calculation", measurement: "Measurement", gap: "Could not check",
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
export function claimParts(g, rows, key, { address, proofs = new Map(), missions = [] }) {
  const index = evidenceIndex(rows);
  const r = index.records.get(key);
  const f = paperFields(r.fields);
  const own = (k) => address(k, g.slug);
  const reference = (l) => ({ paper: l.paper, key: l.key, url: address(l.key, l.paper), ...(l.title ? { title: paperText(l.title) } : {}),
    ...(l.location ? { location: l.location } : {}), ...(l.replaces ? { replaces: l.replaces } : {}), ...(l.missing ? { missing: true } : {}) });
  const errors = (r.errors || []).map((l) => [index.records.get(l.key), l.basis]).filter(([e]) => e);
  const worked = errors.map(([e]) => e.detail).filter(Boolean);
  const detail = (name) => worked.map((d) => d[name]).filter(Boolean).join("\n\n") || undefined;
  const named = [...new Set((detail("corrected_by") || "").match(/\b(?:claims|results)\/[a-z]\d+\b/g) || [])];
  const parts = {
    source: { title: g.title, authors: g.authors, version: g.paper_version, location: f.location, url: sourceLink(g)?.[0],
      licence: r.words?.licence || undefined, newer_version: newerVersion(g) ? { ...newerVersion(g), same_passage: kept(g, key) } : undefined },
    says: f.statement, own_words: r.words, comment: f.comment,
    conditions: { premises: f.premises, applies_in: f.regime, quantity: f.quantity, definition: f.definition, units: f.units },
    values: r.cells?.map((k) => {
      const c = index.records.get(k), tests = index.tests.get(k) || [];
      return { key: k, url: own(k), says: paperText(c.fields.statement), conditions: paperText(c.fields.regime),
        checks: tests.filter((t) => !t.fields.withdrawal).map((t) => ({ key: t.key, status: checkStatus(t, proofs.get(t.key.split("/")[1]), index)[1] })) };
    }),
    part_of: r.part_of && { key: r.part_of, url: own(r.part_of) },
    rests_on: (r.rests_on || []).map(reference),
    found: {
      errors: errors.map(([e, basis]) => ({ id: e.key.split("/")[1], url: "/papers/" + url(g.slug) + "?finding=" + url(e.key.split("/")[1]),
        result: e.fields.result, severity: SEVERITY[e.fields.severity], headline: e.fields.headline, finding: e.fields.truth, how_shown: e.fields.how_shown,
        checked_by: (e.fields.checks || []).map((c) => CHECKS[c.kind] + ": " + c.detail), already_known: e.fields.known, authors_told: e.fields.told, tie: TIE[basis] })),
      checks: (index.tests.get(key) || []).map((t) => ({ key: t.key, url: own(t.key), kind: NAMES[evidenceKind(t)] || t.kind,
        title: paperText(t.fields.title || t.fields.reason || t.fields.quantity || t.title), status: checkStatus(t, proofs.get(t.key.split("/")[1]), index)[1] })),
      missions,
    },
    fails_at: detail("fails_at"),
    corrected: detail("corrected_statement") || named.length ? { statement: detail("corrected_statement"), checked: detail("correction_check"),
      records: named.map((k) => ({ key: k, url: own(k), title: paperText(index.records.get(k)?.title) })) } : undefined,
    correction_quality: detail("correction_quality"),
    relied_on_by: { account: detail("relied_on"), claims: (r.relied_on_by || []).map(reference),
      reported: errors.filter(([e]) => !e.detail?.relied_on && e.fields.consequences).map(([e]) => e.fields.consequences) },
    history: (r.history || []).map((h) => ({ ...h, ...(h.key ? { url: h.key.startsWith("errors/") ? "/papers/" + url(g.slug) + "?finding=" + url(h.key.split("/")[1]) : own(h.key) } : {}) })),
    withdrawn: f.withdrawal,
  };
  return JSON.parse(JSON.stringify(parts));
}

const names = (a) => !a?.length ? "" : a.length === 1 ? a[0] : a.length === 2 ? a.join(" and ") : a[0] + " and others";
const list = (items) => "<ul>" + items.map((i) => "<li>" + i + "</li>").join("") + "</ul>";
const paragraphs = (t) => t.split(/\n{2,}/).map((p) => "<p>" + richText(p) + "</p>").join("");
const claimLink = (c) => link(c.url, (c.location ? c.location.replace(/,? PDF p.*$/, "") : c.key.split("/")[1])) +
  (c.title ? ": " + mathText(c.title) : "") + (c.replaces ? " <span class=dim>(recorded first as " + esc(c.replaces.split("/")[1]) + ")</span>" : "") +
  (c.missing ? " <span class=dim>(this record is missing)</span>" : "");
const EVENT = {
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

// The claim as a page: ten parts, in one order. A part that Atlas does not hold says so.
export function claimHtml(p, { root }) {
  const part = (label, body) => "<dt>" + label + "</dt><dd>" + body + "</dd>";
  const c = p.conditions, conditions = [c.premises && mathText(c.premises), c.applies_in && "Where it applies: " + mathText(c.applies_in),
    c.definition && "Definitions: " + mathText(c.definition), c.quantity && "Quantity: " + mathText(c.quantity) + (c.units && !/^(dimensionless|inapplicable)$/i.test(c.units) ? " (" + mathText(c.units) + ")" : "")].filter(Boolean);
  const errors = p.found.errors.map((e) => "<strong>" + esc(e.severity || "Error reported") + ".</strong> " + mathText(e.headline || "") + " " + link(e.url, "Read the evidence") +
    "<ul class=dim>" + e.checked_by.map((x) => "<li>Checked by " + mathText(x) + "</li>").join("") + (e.already_known ? "<li>Already known? " + mathText(e.already_known) + "</li>" : "") +
    (e.authors_told ? "<li>Authors told? " + mathText(e.authors_told) + "</li>" : "") + "<li>" + esc(e.tie) + "</li></ul>");
  const checks = p.found.checks.map((t) => esc(t.kind) + ": " + link(t.url, t.title || t.key.split("/")[1]) + " · " + esc(t.status));
  const missions = p.found.missions.map((m) => (m.kind === "mission" ? "Mission: " : "Published result: ") + link(m.url, m.title) + (m.kind === "mission" ? " · " + esc(m.state) : ""));
  const found = [...errors, ...checks, ...missions];
  return "<dl class=finding-detail id=record>" +
    part("Source", (p.source.authors ? esc(names(p.source.authors)) + ", " : "") + "<em>" + mathText(p.source.title) + "</em>" + (p.source.url ? ", " + link(p.source.url, "arXiv " + p.source.version) : "") +
      (p.source.location ? ", " + mathText(p.source.location) : "")) +
    part("What it says", "<p>" + mathText(p.says || "") + "</p>" + ownWords(p.own_words) + (p.part_of ? "<p>One value of " + link(p.part_of.url, "the paper’s " + p.part_of.key.split("/")[1].replace("-", " ")) + ".</p>" : "") + (p.values ? valuesTable(p.values) : "")) +
    (p.comment ? part("Atlas’s comment", mathText(p.comment)) : "") +
    part("Conditions", conditions.length ? conditions.map((t) => "<p>" + t + "</p>").join("") : "Atlas has recorded none.") +
    part("What it rests on", p.rests_on.length ? list(p.rests_on.map(claimLink)) : "Atlas has recorded nothing that this claim rests on.") +
    part("What was found", found.length ? list(found) : "Nobody has checked this claim yet.") +
    part("Where the proof fails", p.fails_at ? paragraphs(p.fails_at) : p.found.errors.length ? "Atlas has not yet written this part. The evidence of each error is linked above." : "No failure is recorded.") +
    part("Corrected statement", p.corrected ? (p.corrected.statement ? paragraphs(p.corrected.statement) : "") + (p.corrected.checked ? "<p>" + richText(p.corrected.checked) + "</p>" : "") +
      list(p.corrected.records.map((x) => link(x.url, x.key.split("/")[1]) + (x.title ? ": " + mathText(x.title) : ""))) : "None is recorded.") +
    part("How good the correction is", p.correction_quality ? paragraphs(p.correction_quality) : p.corrected ? "Atlas has not yet looked at this." : "There is no correction to judge.") +
    part("What relied on it", (p.relied_on_by.account ? paragraphs(p.relied_on_by.account) : "") + (p.relied_on_by.reported || []).map((t) => "<p>" + mathText(t) + "</p>").join("") +
      (p.relied_on_by.claims.length ? list(p.relied_on_by.claims.map(claimLink)) : p.relied_on_by.account || p.relied_on_by.reported?.length ? "" : "Atlas has recorded nothing that rests on this claim.")) +
    part("History", (p.withdrawn ? "<p>" + mathText(p.withdrawn) + "</p>" : "") + (p.history.length ? history(p.history) : "No earlier entry.")) + "</dl>" +
    "<p>" + link(root + "&data=1", "This record as data") + "</p>";
}
