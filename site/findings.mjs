// The errors and results that Atlas has reported in published papers. The private ledger holds the reader's working
// notes. Only the fields that describe the science leave it, and the published collections carry them from there.
import { atlasText } from "./atlas-copy.mjs";
import { catalogue, object } from "./aether.mjs";

const LEDGER = "admin/feed/gcs/aether-xeroth-atlas-merlin/merlin/current.json";
export const MACHINE = ["lean_kernel", "rerun_calculation", "mission_checker"];
export const CHECKS = {
  lean_kernel: "a proof checked by the Lean proof assistant",
  rerun_calculation: "a calculation rerun from its recorded code",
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
// How serious each reported error is, most serious first. The reader grades it against the paper.
export const SEVERITY = {
  "headline result": "The paper’s main result is wrong as printed",
  "main result": "A main result is wrong as printed",
  "result": "A result is wrong as printed",
  "secondary result": "A supporting result is wrong as printed",
  "ambiguity / missing condition": "A condition is missing",
  "proof gap only": "The proof fails, and the result may still be true",
  "number": "A printed number does not follow from the paper’s own inputs",
  "misprint": "A misprint",
};
const GRADES = Object.keys(SEVERITY);
export const weight = (f) => GRADES.includes(f.severity) ? GRADES.indexOf(f.severity) : GRADES.length;
// Whether reviewers confirmed an error that makes the result itself wrong, and nobody has recorded a corrected statement.
const settledWrong = (f) => ["confirmed", "own"].includes(f.review) && weight(f) <= GRADES.indexOf("ambiguity / missing condition");
export const unsupported = (f, detail) => settledWrong(f) && !detail?.corrected_statement;
// What a list says of a claim with a reported error.
export const errorStatus = (f, detail) => unsupported(f, detail) ? "Not supported as printed · the error is confirmed and no corrected statement is recorded" :
  settledWrong(f) ? "Wrong as printed · a corrected statement is recorded" : f.review === "disputed" ? "Error reported · reviewers disagree" :
  (["confirmed", "own"].includes(f.review) ? "Error confirmed" : "Error reported") + (SEVERITY[f.severity] ? " · " + SEVERITY[f.severity] : "");

// The reader notes an author's address beside "not contacted". Only whether they were told is public.
const ADDRESS = /\s*\(?[^\s()@]+@[^\s()@]+\)?/g;
const told = (t) => /^(no|not contacted|no author contacted)\b/i.test(t || "") ? "No" :
  !t || /^not recorded/i.test(t) ? "Not recorded" : atlasText(t).replace(ADDRESS, "").trim();
const cache = new WeakMap();
// The public fields of the ledger, for the job that publishes the collections.
export async function ledger(env) {
  const cached = cache.get(env.STAGING);
  if (cached && Date.now() - cached.at < 60000) return cached.list;
  let entries;
  try {
    const o = await env.STAGING?.get(LEDGER);
    entries = (await o?.json())?.ledger;
  } catch {
    console.error("Findings unavailable");
  }
  if (!Array.isArray(entries)) return null;
  const list = entries.map((e) => ({
    id: e.id, kind: e.kind, paper: e.paper, paper_title: e.paper_title, authors: e.authors, result: atlasText(e.result),
    severity: e.severity, headline: atlasText(e.headline), paper_says: e.paper_says, truth: atlasText(e.truth), how_shown: atlasText(e.how_shown),
    consequences: atlasText(e.consequences), admitted: e.admitted,
    known: atlasText(e.known_already || "").replace(ADDRESS, "").trim(), told: told(e.authors_told),
    records: [...new Set((e.sources || []).map((s) => /\/((?:claims|results)\/[a-z]\d+)\.txt$/.exec(String(s))?.[1]).filter(Boolean))],
    checks: (Array.isArray(e.checks) ? e.checks : []).filter((c) => typeof c?.kind === "string" && Object.hasOwn(CHECKS, c.kind)).map((c) => ({ kind: c.kind, detail: atlasText(c.detail || "") })),
  }));
  cache.set(env.STAGING, { at: Date.now(), list });
  return list;
}
// Every reported finding as the collections publish it, without the reports that reviewers found wrong. Collections
// published before they carried the list fall back to the ledger.
export async function findings(env) {
  const c = await catalogue(env).catch(() => null), list = c?.m.findings || c?.m.errors;
  if (list) return object(env, list, true);
  return ledger(env);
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
