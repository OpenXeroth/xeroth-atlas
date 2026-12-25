// A small copy of the published collections for the tests.
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";

export const sha = (b) => createHash("sha256").update(b).digest("hex");
export const row = (key, kind, fields, more = {}) => ({ key, suffix: sha(key).slice(0, 8), kind, title: fields.statement || fields.headline || key, fields, ...more });
// A paper with a false theorem, its correction, a table of two values and a claim that rests on the theorem. A second
// paper uses that claim, and its own corollary rests on the result that does.
// error changes the second reported error, as a review would.
export function published(change = {}, error = {}, more = () => ({}), others = []) {
  const objects = new Map(), put = (o) => { const b = gzipSync(JSON.stringify(o)), h = sha(b); objects.set("collections/aether/" + h + ".gz", b); return h; };
  const rows = [
    row("claims/c075", "claim", { statement: "Regret is at most B.", comment: "The proof drops a term.", location: "§4.1, Theorem 4.1, PDF p. 5", premises: "One step.", paper: "2606.27014v2" }, {
      words: { text: "Then $\\risk \\le B$.", source: "tex/a.tex", whole: false, licence: null }, errors: [{ key: "errors/M-1", basis: "read" }],
      history: [{ event: "recorded", date: "2026-12-24" }, { event: "recorded first as", key: "claims/c004", date: "2026-11-02" }, { event: "error reported", key: "errors/M-1", date: "2026-12-16" }] }),
    row("claims/c072", "claim", { statement: "Regret is at most B + D." }),
    row("claims/c076", "claim", { statement: "Regret over T steps.", location: "§4.1, Theorem 4.2" }, { result: "Theorem 4.2", errors: [{ key: "errors/M-2", basis: "number" }] }),
    row("claims/c050", "claim", { statement: "Goal probability.", rests_on_unrecorded: "The covering lemma" }),
    row("claims/q001", "open question", { type: "open question", statement: "Does the bound hold for a horizon without end?", location: "Section 6, PDF p. 9", paper: "2606.27014v2" }, { words: { text: "Whether $r \\le B$ holds for an infinite horizon is open.", source: "tex/a.tex", whole: true, licence: null } }),
    row("claims/table-1", "claim", { statement: "Table 1 reports 2 values of accuracy.", location: "Table 1" }, { cells: ["claims/c010", "claims/c011"], words: { text: "Accuracy.", source: "table caption" } }),
    row("claims/c010", "claim", { statement: "Accuracy is 0.91.", regime: "Set A", location: "Table 1", quantity: "Accuracy" }, { part_of: "claims/table-1", misses: [{ name: "b", computed: "0.92", printed: "0.91", program: "results/o001" }] }),
    row("claims/c011", "claim", { statement: "Accuracy is 0.87.", regime: "Set B" }, { part_of: "claims/table-1" }),
    row("results/o001", "operator", { claim: "c010", title: "Accuracy on set A" }, { check_output: "a: NOT REPRODUCED computed 0.914 printed 0.91 difference 0.004 tolerance 0.005\nb: NOT REPRODUCED computed 0.92 printed 0.91 difference 0.01 tolerance 0.005" }),
    row("results/p003", "proof", { claim: "c072", title: "Corrected bound" }),
    row("results/g001", "gap", { claim: "c011", type: "calculation", reason: "The scores of set B are not published." }, { why: "missing_material" }),
    row("results/g002", "gap", { claim: "c050", type: "proof", reason: "The probability is not defined." }, { why: "missing_premise" }),
    row("errors/M-1", "error", { result: "Theorem 4.1", severity: "main result", outcome: "fails", note: "The horizon is random.", headline: "The bound fails.", truth: "Regret 0.4 against 0.003.", known: "not searched", told: "No", checks: [{ kind: "two_ai_sessions", detail: "Both found 0.4." }] },
      { claims: [{ key: "claims/c075", basis: "read" }], detail: { fails_at: "Equation (41).", corrected_by: "claims/c072 results/p003", corrected_statement: "Add the dropped term.", correction_quality: "Neither part can be smaller.", relied_on: "Theorem 4.2 (claims/c076)." } }),
    row("errors/M-2", "error", { result: "Theorem 4.2", severity: "misprint", headline: "A wrong index.", checks: [] }, { claims: [{ key: "claims/c076", basis: "number" }] }),
    ...others,
  ].sort((a, b) => (a.suffix < b.suffix ? -1 : 1));
  const group = { slug: "2606.27014", family: "Papers", shorthands: { "\\risk": "\\E[R]", "\\E": "\\mathbb{E}", "\\loss": "L" }, title: "A theory of planning", authors: ["Ann Author", "Bo Author", "Cy Author"], paper_version: "2606.27014v2", latest: "2606.27014v3", latest_date: "2026-12-20", compared: "2606.27014v3", unchanged: ["c075"],
    identity: "a".repeat(24), counts: { claim: 7, error: 2, operator: 1, proof: 1, "open question": 1 }, values: 2, withdrawn_claims: 0, count: rows.length, parts: [[rows.at(-1).suffix, put(rows), rows.length]], ...change };
  const other = [row("claims/c001", "claim", { statement: "The planner is safe.", location: "Theorem 7" }), row("claims/c002", "claim", { statement: "The planner is fast.", location: "Corollary 8" })].sort((a, b) => (a.suffix < b.suffix ? -1 : 1));
  const own = [
    { state: "recorded", kind: "requires", from: ["2606.27014", ["claims/c075"]], to: ["2606.27014", ["claims/c050"]], replaces: { "claims/c050": "claims/c002" } },
    { state: "recorded", kind: "requires", from: ["2606.27014", ["claims/c076"]], to: ["2606.27014", ["claims/c075"]] },
    { state: "found", in: "proof", from: ["2606.27014", ["claims/c076"]], to: ["2606.27014", ["claims/c075"]], words: "By Theorem 4.1 each step is bounded." },
    { state: "found", in: "statement", from: ["2606.27014", ["claims/c072"]], to: ["2606.27014", ["claims/c075"]], words: "Unlike Theorem 4.1, this holds." },
  ], across = [
    { id: "x0001", state: "read", kind: "requires", from: ["2701.00001", ["claims/c001"]], to: ["2606.27014", ["claims/c076"]], place: "Theorem 4.2", how: "Safety follows from the bound on each step.", words: "Apply Theorem 4.2 of Author et al. [2606.27014] to $\\loss$." },
    { state: "found", in: "text", from: ["2701.00001", []], to: ["2606.27014", []], words: "Planning was studied by Author et al. [2606.27014]." },
  ];
  group.links = put([...own, ...across]);
  group.needs = put([{ place: "Table 1", why: "missing_material", results: 1, says: "The scores of set B are not published.", gaps: ["results/g001"] }, { place: "The paper", why: "missing_premise", results: 1, says: "The probability is not defined.", gaps: ["results/g002"] }]);
  const second = { ...group, family: "Papers", shorthands: { "\\loss": "\\mathcal{L}" }, slug: "2701.00001", title: "Safe planning", paper_version: "2701.00001v1", authors: ["Di Other"], latest: undefined, compared: undefined, unchanged: undefined, identity: "b".repeat(24), needs: undefined, read_under: undefined, counts: { claim: 2 }, values: 0, count: 2,
    parts: [[other.at(-1).suffix, put(other), 2]], links: put([...across, { state: "recorded", kind: "requires", from: ["2701.00001", ["claims/c002"]], to: ["2701.00001", ["claims/c001"]] }]) };
  const graph = put({ kinds: ["requires", "definition", "proves", "contradicts", "corrects", "cites"], papers: ["2606.27014", "2701.00001"],
    nodes: [[0, "claims/c050", "", "Goal probability."], [0, "claims/c072", "", "Regret is at most B + D."], [0, "claims/c075", "Theorem 4.1", "Regret is at most B."], [0, "claims/c076", "Theorem 4.2", "Regret over T steps."], [1, "claims/c001", "Theorem 7", "The planner is safe."], [1, "claims/c002", "Corollary 8", "The planner is fast."]],
    edges: [[2, 0, 0], [1, 2, "statement"], [3, 2, 0], [4, 3, 0], [5, 4, 0]], errors: { 2: [["M-1", "read"]], 3: [["M-2", "number"]] } });
  const entries = rows.filter((r) => r.key !== "results/p003").map((r) => [0, r.key, r.kind, r.fields.location || r.fields.result || "", r.title]);
  const shards = {};
  entries.forEach((e, n) => { for (const w of new Set((e[4] + " " + e[3]).toLowerCase().match(/\d+(?:\.\d+)+|[a-z0-9]{2,40}/g))) ((shards[sha(w).slice(0, 2)] ??= {})[w] ??= []).push(n); });
  for (const s of Object.values(shards)) for (const w in s) s[w] = s[w].map((n, i, a) => (i ? n - a[i - 1] : n));
  const find = put({ count: entries.length, size: 400, blocks: [put(entries)], shards: Object.fromEntries(Object.entries(shards).map(([k, v]) => [k, put(v)])) });
  const errors = put([{ id: "M-1", kind: "error", paper: "2606.27014v2", result: "Theorem 4.1", severity: "main result", outcome: "fails", note: "The horizon is random.", headline: "The bound fails.", checks: [] },
    { id: "M-2", kind: "error", paper: "2606.27014v2", result: "Theorem 4.2", severity: "misprint", headline: "A wrong index.", paper_says: "The sum starts at one.", truth: "It starts at zero.", how_shown: "The first term was compared.", checks: [], ...error }]);
  // Open work: how the second paper uses the first, two arguments, a result that rests on a faulty one and a false theorem without a correction.
  const jobs = put({ connection: [["2701.00001v1", "2606.27014v2", 3]], argument: [["2606.27014v2", "Theorem 4.2", 2], ["2701.00001v1", "Theorem 7", 1]], still: [["2701.00001v1", "Theorem 7", "M-2", 1]], repair: [["2606.27014v2", "Theorem 4.2", 2]],
    missing: [["2606.27014v2", 2]], number: [["2606.27014v2", "c010", 1, 0, "b in Table 1"]],
    // The questions that these faults and conditions raise.
    questions: { open: [{ paper: "2606.27014v2", record: "q001", asks: "Does the bound hold for a horizon without end?", place: "Section 6, PDF p. 9", weight: 0, confirmed: 0 }],
      stands: [{ error: "M-1", paper: "2606.27014v2", result: "Theorem 4.1", rests: [["2606.27014v2", "Theorem 4.2"], ["2701.00001v1", "Theorem 7"]], weight: 2, confirmed: 0 }],
      software: [{ error: "M-2", paper: "2606.27014v2", result: "Theorem 4.2", weight: 0, confirmed: 0 }],
      departure: [{ condition: "exact", paper: "2606.27014v2", needed: [["Theorem 4.1", 3, ["One step."]]], of: 1, weight: 3, confirmed: 0 }],
      strongest: [{ paper: "2606.27014v2", result: "Theorem 4.1", errors: ["M-1"], weight: 3, confirmed: 0 }] },
    reading: [["2501.01234", "cs.LG", 4, "A queued paper on radar"]], reach: error.review ? [["M-2", "2606.27014v2", "Theorem 4.2", 2]] : [], error: [["M-2", 0]], link: [["2701.00001v1", "x0001", 1001]] });
  const snapshot = put({ version: 1, commit: "c".repeat(40), groups: [group, second], counts: {}, index: {}, errors, graph, find, jobs, ...more(put) });
  const file = (b) => b && { body: new Response(b).body, json: async () => JSON.parse(b.toString()) };
  return { ARCHIVE: { head: async (k) => (k.endsWith("current.json") ? { customMetadata: { snapshot } } : null), get: async (k) => file(objects.get(k)) }, STAGING: { get: async () => null }, objects, put, group, second, find, errors, graph };
}
