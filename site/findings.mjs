// The errors and results that Atlas has reported in published papers. The private ledger holds the reader's working
// notes. Only the fields that describe the science leave it, and the published collections carry them from there.
import { atlasText } from "./atlas-copy.mjs";
import { catalogue, object } from "./aether.mjs";
import { insist } from "./record.mjs";
import { url } from "./views.mjs";
import { SERIOUSNESS, broken, label, note, standing, weight } from "./outcomes.mjs";

const LEDGER = "admin/feed/gcs/aether-xeroth-atlas-merlin/merlin/current.json";
export const MACHINE = ["lean_kernel", "rerun_calculation", "mission_checker"];
export const CHECKS = {
  lean_kernel: "a proof checked by the Lean proof assistant",
  rerun_calculation: "a calculation",
  mission_checker: "Atlas's milestone checker",
  two_ai_sessions: "two AI readings",
  one_ai_session: "one AI reading",
  moderator: "a moderator",
  two_reviewers: "two reviewers who did not see each other’s report",
  own_assistants: "its author’s own assistants",
};
// How an error was tied to the claim it concerns.
export const TIE = {
  reviewed: "Two reviewers judged the error against this claim.",
  read: "A reader matched this error to this claim.",
  named: "The report’s own evidence names this claim.",
  number: "Atlas matched the two by the number of the result. No reader has yet confirmed that the error concerns this claim.",
};
// Whether reviewers have judged a reported error. One that they refuted is withdrawn.
export const REVIEWED = {
  confirmed: "Two reviewers who did not see each other’s report confirmed it.",
  own: "Both reports on it came from its author’s own assistants. Nobody else has reviewed it.",
  disputed: "Two reviewers disagree about it. Two others will read it.",
  none: "No reviewer has judged this report yet.",
};
const settled = (f) => ["confirmed", "own"].includes(f.review);
// Whether reviewers confirmed an error that a result does not survive, and nobody has recorded a corrected statement.
export const unsupported = (f, detail) => settled(f) && broken(f) && !detail?.corrected_statement;
// What a list says of a claim with a reported error.
export const errorStatus = (f, detail) => unsupported(f, detail) ? "Not supported as printed · the error is confirmed and no corrected statement is recorded" :
  settled(f) && detail?.corrected_statement ? "Error confirmed · a corrected statement is recorded" : f.review === "disputed" ? "Error reported · reviewers disagree" :
  standing(f, settled(f) ? "Error confirmed" : "Error reported");

// The reader notes an author's address beside "not contacted". Only whether they were told is public.
const ADDRESS = /\s*\(?[^\s()@]+@[^\s()@]+\)?/g;
const told = (t) => /^(no|not contacted|no author contacted)\b/i.test(t || "") ? "No" :
  !t || /^not recorded/i.test(t) ? "Not recorded" : atlasText(t).replace(ADDRESS, "").trim();
const cache = new WeakMap();
// The public fields of the ledger, for the job that publishes the collections.
export async function ledger(env) {
  const cached = cache.get(env.STAGING);
  if (cached && Date.now() - cached.at < 60000) return cached.list;
  let entries, changed;
  try {
    const o = await env.STAGING?.get(LEDGER);
    ({ ledger: entries, changed } = (await o?.json()) || {});
  } catch {
    console.error("Findings unavailable");
  }
  if (!Array.isArray(entries)) return null;
  const list = entries.map((e) => ({
    id: e.id, kind: e.kind, paper: e.paper, paper_title: e.paper_title, authors: e.authors, result: atlasText(e.result),
    severity: e.severity, outcome: e.outcome || "", note: atlasText(e.outcome_note || ""), headline: atlasText(e.headline), paper_says: e.paper_says, truth: atlasText(e.truth), how_shown: atlasText(e.how_shown),
    consequences: atlasText(e.consequences), admitted: e.admitted,
    known: atlasText(e.known_already || "").replace(ADDRESS, "").trim(), told: told(e.authors_told), published: atlasText(e.published || ""), later: atlasText(e.later || ""),
    ...(e.withdrawal ? { withdrawal: atlasText(e.withdrawal) } : {}),
    // Later versions of the paper and publishers' notices that this finding has not been compared with, and what Atlas has corrected in it.
    newer: (changed?.[e.id] || []).map((n) => n.correction ? { paper: n.paper, correction: n.correction, kind: String(n.kind || "correction").slice(0, 40), title: String(n.title || "").slice(0, 300) } :
      { paper: n.paper, version: n.version, date: n.date, comment: String(n.comment || "").slice(0, 300) }),
    corrections: (e.corrections || []).map((c) => ({ date: c.date, why: atlasText(c.why) })),
    records: [...new Set((e.sources || []).map((s) => /\/((?:claims|results)\/[a-z]\d+)\.txt$/.exec(String(s))?.[1]).filter(Boolean))],
    checks: (Array.isArray(e.checks) ? e.checks : []).filter((c) => typeof c?.kind === "string" && Object.hasOwn(CHECKS, c.kind)).map((c) => ({ kind: c.kind, detail: atlasText(c.detail || "") })),
  }));
  cache.set(env.STAGING, { at: Date.now(), list });
  return list;
}
// Every reported finding as the collections publish it. One that Atlas withdrew, or that reviewers found wrong, says why.
// Collections published before they carried the list fall back to the ledger.
export async function everyFinding(env) {
  const c = await catalogue(env).catch(() => null), list = c?.m.findings || c?.m.errors;
  return list ? object(env, list, true) : ledger(env);
}
// The findings that stand. A withdrawn one is in no list and no count. It keeps its own page, and its paper names it.
export const findings = async (env) => (await everyFinding(env))?.filter((f) => !f.withdrawal) ?? null;
// The same findings as data, newest first. `since` keeps those admitted, corrected or withdrawn on or after a date, and `paper` those of one paper.
export async function findingsList(env, sp) {
  const all = await everyFinding(env);
  insist(all, "Findings are temporarily unavailable", 503);
  const since = sp.get("since") || "", limit = Number(sp.get("limit") || 100), page = Number(sp.get("page") || 1);
  insist(!since || !Number.isNaN(Date.parse(since)), "Give since as a date, such as 2026-12-25", 400);
  insist(Number.isInteger(limit) && limit >= 1 && limit <= 500 && Number.isInteger(page) && page >= 1, "Choose a limit from 1 to 500 and a page from 1", 400);
  const kind = sp.get("kind") || "", serious = sp.get("serious") || "", paper = slugOf((sp.get("paper") || "").trim().replace(/^arXiv:/i, ""));
  insist(["", "error", "discovery"].includes(kind), "The kind is error or discovery", 400);
  insist(!serious || Object.hasOwn(SERIOUSNESS, serious), "Unknown seriousness. Choose one of " + Object.keys(SERIOUSNESS).join(", "), 400);
  const address = (f) => "https://atlas.xeroth.ai/findings?finding=" + url(f.id);
  const found = all.map((f) => ({ ...f, updated: [String(f.admitted || ""), f.day || "", ...(f.corrections || []).map((c) => c.date)].sort().at(-1) }))
    .filter((f) => (!since || f.updated.slice(0, since.length) >= since) && (!kind || f.kind === kind) && (!paper || slugOf(f.paper) === paper))
    .sort((a, b) => b.updated.localeCompare(a.updated) || weight(a) - weight(b) || a.id.localeCompare(b.id));
  const rows = found.filter((f) => !f.withdrawal && (!serious || f.kind === "error" && SERIOUSNESS[serious][1](f)));
  return { total: rows.length, page, results: rows.slice((page - 1) * limit, page * limit).map((f) => ({
    ...f, url: address(f), happens: f.kind === "error" ? label(f) : null, note: note(f) || null })),
    next: rows.length > page * limit ? page + 1 : null,
    withdrawn: found.filter((f) => f.withdrawal).map((f) => ({ id: f.id, kind: f.kind, paper: f.paper, headline: f.headline, withdrawn: f.withdrawal, updated: f.updated, url: address(f) })) };
}
export const machineChecked = (f) => (f.checks || []).some((c) => MACHINE.includes(c.kind));
const base = (v) => String(v || "").replace(/v\d+$/, "");
// Older arXiv numbers contain a slash. The collection of cond-mat/0408414 is named cond-mat_0408414.
export const slugOf = (paper) => base(paper).replaceAll("/", "_");

// The errors reported in one paper, as rows of its collection, most serious first.
export async function reportedErrors(env, g, rows) {
  const own = rows.filter((r) => r.kind === "error");
  const list = own.length || g.values !== undefined ? own.filter((r) => !r.fields.withdrawal) :
    ((await findings(env)) || []).filter((f) => f.kind === "error" && slugOf(f.paper) === slugOf(g.paper_version || g.slug)).map((f) => ({
      key: "errors/" + f.id, kind: "error", title: f.headline, fields: f,
      claims: (f.records || []).filter((k) => k.startsWith("claims/")).map((key) => ({ key, basis: "named" })) }));
  return list.sort((a, b) => weight(a.fields) - weight(b.fields) || a.key.localeCompare(b.key));
}
