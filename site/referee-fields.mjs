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
  "Metric geometry and reinforcement learning theory": "Machine learning theory",

  "Signals, optics and imaging": "Signals, optics and imaging",
  "Astronomical instrumentation and high-contrast imaging": "Signals, optics and imaging",
  "Astronomical interferometry": "Signals, optics and imaging",
  "Mathematical optics": "Signals, optics and imaging",
  "Polarization optics": "Signals, optics and imaging",
  "Wave scattering and radiative transfer": "Signals, optics and imaging",
  "Integral equations for electromagnetic scattering": "Signals, optics and imaging",
  "Dispersion relations and dielectric response of heterogeneous media": "Signals, optics and imaging",
  "Mathematical signal processing": "Signals, optics and imaging",
  "Signal processing": "Signals, optics and imaging",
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
export const broadSQL = expression =>
  `(SELECT CASE lower(trim(substr(x,1,instr(x||':',':')-1))) ${cases} ELSE x END FROM (SELECT trim(${expression}) AS x))`;

// What a proposer needs to know to name the field. `covered` lists the fields in which somebody can review now.
export const fieldAdvice = covered => (covered.length ? "Referees cover " + covered.join("; ") : "A referee can qualify in " + broadFields.join("; ")) +
  ". Add detail after a colon, for example Statistics: multiple testing. Work in a field without a referee waits until it has one.";

// Three missions came in on 29 November 2026 with the name of a collection, "Papers", in place of a subject, so no
// referee was ever drawn for the work on them.
// Their records keep that label. Atlas reads the subject from here.
const subjects = {
  "urn:xeroth-atlas:question:6c2e1e44-828f-882b-abab-6b520a5c4119": "Machine learning theory",
  "urn:xeroth-atlas:question:e40f55b5-002c-8ebd-a26d-248a74069666": "Statistics",
  "urn:xeroth-atlas:question:f4fae21a-966d-83fc-aa7d-4cc45bfa14f1": "Machine learning theory",
};
// A result about a clock model came in with "Source references". Other work on the same source states its own subject, which stands.
const sources = {"urn:xeroth-atlas:source:4a2dd91a-e03e-5870-05c8-3b978a6789b9": "Physics"};
export const fieldOf = (id, label) => subjects[id] ?? (sources[id] && !subject(label) ? sources[id] : label);

// The broad field of a submission in a query over drafts d: its own label, or that of the record it is about.
export const draftField = broadSQL(`CASE json_extract(d.proposal,'$.target.id') ${Object.entries(subjects).map(([id, field]) =>
  "WHEN " + quote(id) + " THEN " + quote(field)).join(" ")} ELSE coalesce(CASE WHEN lower(coalesce(json_extract(d.proposal,'$.field'),'')) IN ('','papers','source references')
    THEN CASE json_extract(d.proposal,'$.target.id') ${Object.entries(sources).map(([id, field]) => "WHEN " + quote(id) + " THEN " + quote(field)).join(" ")} END END,
  nullif(json_extract(d.proposal,'$.field'),''),
  (SELECT json_extract(v.body,'$.content.field') FROM revisions v WHERE v.id=json_extract(d.proposal,'$.target.id')
    AND v.revision=json_extract(d.proposal,'$.target.revision'))) END`);

// Claims imported from papers carry the label of their collection, and a source that a result cited first carries that of all
// such sources. Neither names a subject, so no referee can be drawn for it. Work on such a record states its own field.
export const subject = label => typeof label === "string" && ["papers", "source references"].includes(label.trim().toLowerCase()) ? "" : label;
export const subjectField = (name, label, old) =>
  '<label>' + esc(label) + '<input name="' + name + '" list="' + name + '-choices" value="' + esc(subject(old) || "") + '"></label><datalist id="' + name + '-choices">' +
  broadFields.map(f => '<option value="' + esc(f) + '"></option>').join("") + '</datalist>';

// A referee is an account appointed in a broad field. The account keeps its own role, so a
// researcher who qualifies can still do everything a contributor can. The account loader
// sets `referee` for an appointed contributor.
export const isReferee = account => account?.role === "reviewer" || account?.referee === true;
