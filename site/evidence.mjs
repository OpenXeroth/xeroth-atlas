// Interpret published paper rows without modifying the source, its hash or its identity.
// In the record format, type on a gap describes the check that is missing.
export function evidenceKind(r) {
  return /^results\/g[0-9a-z]+$/.test(r.key) ? "gap" : r.kind;
}

// What a check leaves open, from the table in section 3.1 of the white paper.
const LEAVES = { proof: "whether the formal statement says what the paper means", calculation: "whether the program computes what the paper describes",
  measurement: "whether the same holds under other conditions" };
const CHECK_OF = { proof: "proof", local_proof: "proof", lean_proof: "proof", operator: "calculation", recomputed: "calculation", calculation: "calculation",
  measurement: "measurement", research_run: "measurement", instrument: "measurement", experiment: "measurement" };
export const leavesOpen = (kind) => LEAVES[CHECK_OF[kind]];
// One sentence for each kind of check in a list.
export const openAfter = (kinds) => [...new Set(kinds.map((k) => CHECK_OF[k]).filter(Boolean))].map((k) => (k === "proof" ? "A proof" : k === "calculation" ? "A calculation" : "A measurement") + " leaves open " + LEAVES[k] + ".").join(" ");

export function sourceLink(g, pdf = false) {
  const z = /^zenodo-(\d+)$/.exec(g.slug);
  if (z) return ["https://zenodo.org/records/" + z[1], "Zenodo " + z[1]];
  const paper = g.paper_version || g.slug.replace("_", "/");
  if (!/^(?:\d{4}\.\d{4,5}|[a-z.-]+\/\d{7})(?:v\d+)?$/i.test(paper)) return null;
  return ["https://arxiv.org/" + (pdf ? "pdf/" : "abs/") + paper, "arXiv " + paper];
}

export function artifactName(r) {
  const path = r.path || r.key;
  if (path.endsWith(".check")) return "Check output";
  if (path.endsWith(".py")) return "Python source";
  if (path.endsWith(".lean")) return "Lean source";
  return "Paper file";
}
const KINDS = { "open question": "Question the authors leave open", argument: "Printed argument, checked step by step", survival: "Check after an error", recomputed: "Recomputed number", claim: "Claim", error: "Reported error", proof: "Proof", calculation: "Calculation", measurement: "Measurement", gap: "Gap",
  "paper review": "Reading report", "research report": "Formalisation report", "paper artifact": "Paper file",
  "Captain mission": "Proof work", "Captain review": "Proof review", "blind reading": "Blind reading", "proof receipt": "Lean proof receipt", "proof checkers": "Result of two proof checkers", "check output": "Calculation output" };
// What a reader calls one record of a paper.
export const kindName = (r) => (r.kind === "paper artifact" ? artifactName(r) : KINDS[evidenceKind(r)] || KINDS[CHECK_OF[r.kind]] || r.kind);

// How the recalculated numbers of one check compare with the printed ones. The checker accepts half a unit in the last
// printed digit. A number within one whole unit differs by rounding, which is not a failure to reproduce it. A whole number
// is not rounded: a count that is one too high or too low is a wrong count.
export function outcome(text) {
  let reproduced = 0, rounding = 0, failed = 0;
  for (const [, not, rest] of (text || "").matchAll(/^[\w.() -]+: (NOT[ _])?REPRODUCED\b(.*)$/gm)) {
    const shown = /computed (\S+) printed (\S+) .*?tolerance (\S+)/.exec(rest)?.slice(1).map((x) => x.replaceAll(",", ""));
    // The tolerance is half a unit of the last printed digit. One whole unit means little when only one digit is printed.
    const allowed = shown && (shown[1].replace(/e.*$/i, "").replace(/\D/g, "").replace(/^0+/, "").length > 1 ? 2 : 1) * Number(shown[2]) * (1 + 1e-6);
    if (!not) reproduced++;
    else if (shown && !shown.slice(0, 2).every((x) => Number.isInteger(Number(x))) && Math.abs(Number(shown[0]) - Number(shown[1])) <= allowed) rounding++;
    else failed++;
  }
  return reproduced + rounding + failed ? {reproduced, last_digit: rounding, not_reproduced: failed} : null;
}

export function evidenceIndex(rows) {
  const records = new Map(rows.map(r => [r.key, r]));
  const tests = new Map();
  const related = new Map();
  const connect = (a, b) => {
    if (!records.has(b) || a === b) return;
    if (!related.has(a)) related.set(a, new Set());
    related.get(a).add(b);
  };
  for (const r of rows) {
    for (const k of [...(r.evidence || []).map(e => e.key), ...(r.results || [])]) {
      connect(r.key, k);
      if (records.has(k)) connect(k, r.key);
    }
    if (!/^(?:results|checks)\//.test(r.key) || !r.fields.claim) continue;
    for (const id of new Set(r.fields.claim.split(/[,\s]+/))) {
      const claim = "claims/" + id;
      if (records.get(claim)?.kind !== "claim") continue;
      if (!tests.has(claim)) tests.set(claim, []);
      tests.get(claim).push(r);
    }
  }
  const byId = (a,b) => a.key.localeCompare(b.key,"en",{numeric:true});
  for (const list of tests.values()) list.sort(byId);
  const files = r => [...(related.get(r.key) || [])].map(k => records.get(k)).sort(byId);
  const checks = r => [r, ...files(r)].filter(x => x.check_output && !x.fields.withdrawal);
  return {records, tests, files, checks};
}

// Why Atlas could not check a claim. The first five are the accepted reasons. The others are not reasons, so the claim is
// still to be checked by other means.
const REASONS = {
  missing_material: ["gap", "Could not check · the paper does not print the data that the check needs"],
  figure_only: ["gap", "Could not check · the value stands only in a figure"],
  missing_premise: ["gap", "Could not check · a step, definition or condition is missing"],
  ambiguous_source: ["gap", "Could not check · the passage can be read in two ways"],
  missing_library: ["gap", "Could not check · Lean’s library lacks what it needs"],
  resource_limit: ["gap", "Could not check · the run reached its limit"],
  wrong: ["gap", "Not stated in Lean · false as printed"],
  nothing_printed: ["none", "No printed number or measurement to test"],
  open: ["none", "Not yet checked"],
};
export const couldNot = (r) => r.found ? ["none", "Not yet checked · what was missing has been found"] :
  r.searched ? ["gap", r.searched === "not public" ? "Could not check · two reviewers confirmed that the data or code is not public" : "Could not check · two reviewers confirmed that the paper and its sources do not give it"] : REASONS[r.why] || ["gap", "Could not check"];

export function checkStatus(r, proof, index) {
  if (r.fields.withdrawal) return ["withdrawn", "Withdrawn"];
  // An answer that reviewers accepted says what it found.
  if (r.status) return r.status;
  if (evidenceKind(r) === "gap") return couldNot(r);
  const outputs = index.checks(r).map(x => outcome(x.check_output));
  if (outputs.some(o => o?.not_reproduced)) return ["error", outputs.some(o => o?.reproduced || o?.last_digit)
    ? "Mixed results · some values not reproduced" : "Values not reproduced"];
  if (outputs.some(o => o?.last_digit)) return ["calc", outputs.some(o => o?.reproduced)
    ? "Recorded values reproduced · some differ in the last digit" : "Differs only in the last printed digit"];
  if (outputs.some(o => o?.reproduced)) return ["calc", "Recorded values reproduced"];
  const t = r.fields.type || r.kind;
  if (t === "proof") {
    if (r.checked_by?.kernels.length > 1 && !["Mixed", "Disproved"].includes(proof)) return ["proved", "Proved in Lean · accepted by two checkers, " + r.checked_by.kernels.join(" and ")];
    if (proof === "Mixed") return ["open", "Formal targets have different statuses"];
    if (proof === "Proved") return ["proved", "Formal target marked proved"];
    if (proof === "Disproved") return ["error", "Formal target marked disproved"];
    return ["open", "No conclusive proof status recorded"];
  }
  if (r.check_output || t === "calculation") return ["calc", "Calculation recorded"];
  if (t === "measurement" || t === "comparison") return ["calc", "Measurement comparison recorded"];
  return ["open", "Recorded"];
}

// A withdrawn check remains in the history. Only the claim's own withdrawal
// removes it from the current list.
export function claimStatus(claim, flagged, states) {
  if (claim.fields.withdrawal) return ["withdrawn", "Withdrawn by Atlas"];
  if (claim.misread) return ["open", "Atlas recorded this claim wrongly"];
  if (flagged) return ["error", typeof flagged === "string" ? flagged : "Error reported"];
  const current = states.filter(([kind]) => kind !== "withdrawn" && kind !== "none");
  if (!current.length) return ["none", states.length && states.every(([kind]) => kind === "withdrawn") ? "No current check · prior checks withdrawn" : "Not yet checked"];
  return current.find(([kind]) => kind === "error") ||
    (new Set(current.map(([,label]) => label)).size > 1 ? ["open", "See the separate checks below"] : current[0]);
}
