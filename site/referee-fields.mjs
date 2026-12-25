import {esc} from "./views.mjs";

// A referee is matched to a submission by broad field, chosen by what a referee can judge.
// Every mission field label in use maps to one of three broad fields. What follows a colon is detail:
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
};
const lookup = new Map(Object.entries(table).map(([label, broad]) => [label.toLowerCase(), broad]));

export const broadFields = [...new Set(Object.values(table))];
export const broadField = label => typeof label === "string" ? lookup.get(label.split(":")[0].trim().toLowerCase()) ?? label.trim() : label;

// The same lookup for a SQL expression that holds a field label.
const quote = text => "'" + text.replaceAll("'", "''") + "'";
const cases = [...lookup].map(([label, broad]) => "WHEN " + quote(label) + " THEN " + quote(broad)).join(" ");
export const broadSQL = expression =>
  `(SELECT CASE lower(trim(substr(x,1,instr(x||':',':')-1))) ${cases} ELSE x END FROM (SELECT trim(${expression}) AS x))`;

// What a proposer needs to know to name the field.
export const fieldAdvice = "Referees cover " + broadFields.join("; ") + ". Add detail after a colon, for example Statistics: multiple testing. Work in another field waits until it has a referee.";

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
