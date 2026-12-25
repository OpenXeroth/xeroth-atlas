import {esc} from "./views.mjs";

// A referee is matched to a submission by broad field, chosen by what a referee can judge.
// Every mission field label in use maps to one of these broad fields. What follows a colon is detail:
// "Statistics: betting tests for a bounded mean" is Statistics. A label not listed here stands for
// itself, and nobody can review the work until a referee is appointed in it. Mission records keep the
// label their proposer gave.
const table = {
  "Statistics": "Statistics",
  "Mathematical statistics": "Statistics",
  "Anytime-valid inference": "Statistics",
  "Multiple testing and false discovery rate control": "Statistics",
  "High-dimensional statistics": "Statistics",
  "Computational statistics": "Statistics",
  "Multivariate statistics": "Statistics",
  "Causal inference": "Statistics",
  "Optimal experimental design and active learning": "Statistics",
  "Metascience and computational reproducibility": "Statistics",

  "Machine learning theory": "Machine learning theory",
  "Machine learning — representation alignment": "Machine learning theory",
  "Information theory and representation learning": "Machine learning theory",
  "Representation learning theory": "Machine learning theory",
  "Reinforcement learning theory": "Machine learning theory",
  "Computer vision and open-set recognition": "Machine learning theory",

  "Signals, optics and imaging": "Signals, optics and imaging",
  "Astronomical instrumentation and high-contrast imaging": "Signals, optics and imaging",
  "Astronomical interferometry": "Signals, optics and imaging",
  "Mathematical optics": "Signals, optics and imaging",
  "Polarization optics": "Signals, optics and imaging",
  "Wave scattering and radiative transfer": "Signals, optics and imaging",
  "Integral equations for electromagnetic scattering": "Signals, optics and imaging",
  "Dispersion relations and dielectric response of heterogeneous media": "Signals, optics and imaging",
  "Mathematical signal processing": "Signals, optics and imaging",
  "Polarimetric radar remote sensing": "Signals, optics and imaging",
  "Seismic interferometry": "Signals, optics and imaging",
  "Ultrasonic scattering and inverse problems": "Signals, optics and imaging",

  "Mathematics": "Mathematics",
  "Physics": "Physics",
};
const lookup = new Map(Object.entries(table).map(([label, broad]) => [label.toLowerCase(), broad]));

export const broadField = label => typeof label === "string" ? lookup.get(label.split(":")[0].trim().toLowerCase()) ?? label.trim() : label;

// The subject in which work on a paper is reviewed, from its arXiv category.
const SUBJECTS = [
  [/^(?:cs\.(?:LG|AI|CL|CV|NE|RO|MA)|stat\.ML)$/, "Machine learning theory"],
  [/^(?:stat\.|math\.ST|econ\.EM|q-bio\.QM|q-fin\.)/, "Statistics"],
  [/^(?:eess\.|astro-ph|physics\.(?:optics|ins-det|med-ph|geo-ph|ao-ph|data-an)|cs\.(?:IT|SD)|math\.IT)/, "Signals, optics and imaging"],
  [/^(?:math\b|math-ph)/, "Mathematics"],
  [/^(?:physics|quant-ph|cond-mat|hep-|gr-qc|nucl-|nlin)/, "Physics"],
];
// Every subject in which a referee can qualify.
export const broadFields = [...new Set([...Object.values(table), ...SUBJECTS.map(([, name]) => name)])];
export const paperField = category => SUBJECTS.find(([codes]) => codes.test(category || ""))?.[1] || "Mathematics";

// The same lookup for a SQL expression that holds a field label.
const quote = text => "'" + text.replaceAll("'", "''") + "'";
const cases = [...lookup].map(([label, broad]) => "WHEN " + quote(label) + " THEN " + quote(broad)).join(" ");
const matched = (columns, more = "") =>
  `(SELECT CASE lower(trim(substr(x,1,instr(x||':',':')-1))) ${cases}${more} ELSE x END FROM (SELECT ${columns}))`;
export const broadSQL = expression => matched(`trim(${expression}) AS x`);

// Three missions of December 2026 carry the name of a collection where a subject belongs, so no referee could be drawn for their answers.
const NAMED = Object.entries({"6c2e1e44-828f-882b-abab-6b520a5c4119":"Machine learning theory","e40f55b5-002c-8ebd-a26d-248a74069666":"Statistics","f4fae21a-966d-83fc-aa7d-4cc45bfa14f1":"Machine learning theory"})
  .map(([id, name]) => ["urn:xeroth-atlas:question:" + id, name]);
export const subjectOf = (id, label) => subject(label) || NAMED.find(([k]) => k === id)?.[1] || label;
// The subject in which a submission is reviewed, for a row of drafts under the name `d`. SQLite lets an expression be 100 levels deep, and the longest question that holds this one comes close.
export const draftField = d => matched(`trim(coalesce(nullif(json_extract(${d}.proposal,'$.field'),''),(SELECT json_extract(v.body,'$.content.field') FROM revisions v
  WHERE v.id=json_extract(${d}.proposal,'$.target.id') AND v.revision=json_extract(${d}.proposal,'$.target.revision')))) AS x,json_extract(${d}.proposal,'$.target.id') AS t`,
  " WHEN 'papers' THEN CASE t " + NAMED.map(([id, name]) => "WHEN " + quote(id) + " THEN " + quote(name)).join(" ") + " ELSE x END");

// What a proposer needs to know to name the field. `covered` lists the fields in which somebody can review now.
export const fieldAdvice = covered => (covered.length ? "Referees cover " + covered.join("; ") : "A referee can qualify in " + broadFields.join("; ")) +
  ". Add detail after a colon, for example Statistics: multiple testing. Work in a field without a referee waits until it has one.";

// Claims imported from papers carry the label of their collection. It names no subject, so no
// referee can be drawn for it. Work on such a record states its own field.
export const subject = label => typeof label === "string" && label.trim().toLowerCase() === "papers" ? "" : label;
export const subjectField = (name, label, old) =>
  '<label>' + esc(label) + '<input name="' + name + '" list="' + name + '-choices" value="' + esc(subject(old) || "") + '"></label><datalist id="' + name + '-choices">' +
  broadFields.map(f => '<option value="' + esc(f) + '"></option>').join("") + '</datalist>';

// A referee is an account appointed in a broad field. The account keeps its own role, so a
// researcher who qualifies can still do everything a contributor can. The account loader
// sets `referee` for an appointed contributor.
export const isReferee = account => account?.role === "reviewer" || account?.referee === true;
