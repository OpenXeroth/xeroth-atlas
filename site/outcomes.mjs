// What a reported error does to the result it concerns. The severity says which result, and the outcome says what
// happens to it. A result that only needs a condition or a corrected symbol is never called wrong, and is not said to
// hold either: another finding can concern the same result.
const SUBJECT = {
  "headline result": "The paper’s main result",
  "main result": "A main result",
  "result": "A result",
  "secondary result": "A supporting result",
};
const OUTCOME = {
  fails: (result) => result + " fails",
  proof: (result) => "The proof of " + lower(result) + " fails, and the result may still be true",
  condition: (result) => result + " leaves out a condition that it needs",
  slip: (result) => result + " contains a slip",
  empty: (result) => result + " says nothing as printed",
};
// Errors that concern a proof, a number or the print, and no result by name.
const OTHER = {
  "ambiguity / missing condition": "A condition is missing",
  "proof gap only": "The proof fails, and the result may still be true",
  "number": "A printed number does not follow from the paper’s own inputs",
  "misprint": "A misprint",
};
const LEAD = { condition: "Condition: ", slip: "Correction: " };
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

export const outcomeOf = (f) => Object.hasOwn(OUTCOME, f.outcome ?? "") ? f.outcome : "";
export function label(f) {
  const result = SUBJECT[f.severity];
  if (!result) return OTHER[f.severity] || "";
  return outcomeOf(f) ? OUTCOME[outcomeOf(f)](result) : "An error is reported in " + lower(result);
}
// The condition, the correction or what goes wrong, in the words of the record.
export const note = (f) => outcomeOf(f) && f.note ? (LEAD[f.outcome] || "") + f.note : "";
// What a publisher has registered about a paper, in its own word for it: a correction, an erratum, a retraction.
export const notice = (kind) => {
  const word = String(kind || "correction").replaceAll("_", " ").slice(0, 40);
  return (/^[aeiou]/i.test(word) ? "an " : "a ") + word;
};
// Whether the printed result is false and nothing on record restores it.
export const fails = (f) => outcomeOf(f) === "fails";
// Whether an error concerns a stated result itself, and is more than a missing condition, a slip or a failed proof.
export const broken = (f) => Object.hasOwn(SUBJECT, f.severity ?? "") && ["", "fails", "empty"].includes(outcomeOf(f));
// Whether the record says which condition the printed result leaves out, or what its slip should be.
export const incomplete = (f) => ["condition", "slip"].includes(outcomeOf(f)) && Boolean(f.note);
// The same as the end of a sentence about the result, such as "Theorem 4 fails".
const SAID = { fails: "fails", proof: "has lost its proof", condition: "leaves out a condition that it needs", slip: "contains a slip", empty: "says nothing as printed" };
export const fault = (f) => SAID[outcomeOf(f) || (f.severity === "proof gap only" ? "proof" : f.severity === "ambiguity / missing condition" ? "condition" : "")] || (["confirmed", "own"].includes(f.review) ? "has a confirmed error" : "has a reported error");
// What a list says of a claim: how far the reviews are, and what happens to the result.
export const standing = (f, reviewed) => reviewed + (Object.hasOwn(SUBJECT, f.severity ?? "") && !outcomeOf(f) ? " in " + lower(SUBJECT[f.severity]) : label(f) ? " · " + label(f) : "");

// Most serious first: results that fail, results not yet graded, results that say nothing, proofs that fail, missing
// conditions, slips, misprints.
const ORDER = ["fails", "", "empty", "proof", "condition", "slip"];
const RESULTS = Object.keys(SUBJECT);
export function weight(f) {
  const place = RESULTS.indexOf(f.severity);
  if (place >= 0) return ORDER.indexOf(outcomeOf(f)) * 10 + place;
  if (f.severity === "proof gap only") return ORDER.indexOf("proof") * 10 + RESULTS.length;
  if (f.severity === "ambiguity / missing condition") return ORDER.indexOf("condition") * 10 + RESULTS.length;
  return ORDER.length * 10 + Object.keys(OTHER).indexOf(f.severity) + (Object.hasOwn(OTHER, f.severity ?? "") ? 0 : 10);
}
const ranked = (outcome) => (f) => Math.floor(weight(f) / 10) === ORDER.indexOf(outcome);
export const SERIOUSNESS = {
  fails: ["Results that fail", ranked("fails")],
  open: ["Results not graded yet", ranked("")],
  empty: ["Results that say nothing as printed", ranked("empty")],
  proof: ["Proofs that fail", ranked("proof")],
  condition: ["Results that need a condition", ranked("condition")],
  slip: ["Results with a slip to correct", ranked("slip")],
  misprint: ["Misprints", (f) => f.severity === "misprint"],
};
