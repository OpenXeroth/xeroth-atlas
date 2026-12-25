// Reading views only. Originals, contributor credit, quoted evidence, pinned
// task packs, formal names and the content used to derive revisions stay intact.
const coverage = "The Prove2Me mission for this paper was written before Aether recorded the paper's claims. It chose its own set of results and this one was not among them.";
export const basisLabel = (b,decision) =>
  decision?.author_pair ? "Checked by the author’s own assistants. Not independently reviewed." :
  decision?.owner_ruling ? "The referee settled their own assistants’ split. Not independently adjudicated." :
  ({
    self: "self-review, see the decision for participants",
    operator: "checked by an operator",
    second_model: "checked by a second model",
    independent_person: "checked by an independent person",
    proof_checkers: "accepted by two proof checkers, Lean and Nanoda",
    unknown: "review basis unknown",
  })[b] || "review basis unknown";
export const dispositionText = d => d === "answer_proposed" ? "answer proposed, not yet refereed" : (d || "candidate").replaceAll("_", " ");
export function decisionLabel(disposition, decision) {
  const basis = basisLabel(decision.basis, decision);
  if (!["answered", "answer_proposed", "narrowed"].includes(disposition)) return basis;
  const verdict = decision.referee_verdict;
  const note = verdict === null ? "No referee verdict recorded for this decision."
    : verdict === "accept" || verdict === "reject" ? "Recorded referee verdict for this decision: " + verdict + "."
    : "";
  return note ? basis.replace(/\.$/, "") + ". " + note : basis;
}

export function atlasText(value) {
  if (typeof value !== "string" || !/aether/i.test(value)) return value;
  if (value === coverage) return "The earlier Prove2Me project did not cover this claim.";
  // Preserve technical identifiers, URLs and scientific terms such as
  // aether–scalar–tensor theory. Only historic product names change.
  return value.replace(/https?:\/\/[^\s<>"`]+|\bAether[12]?\b(?![/.][\w/]|[–-]scalar)|\baether(?= check\b|-correspondence\b)/g,
    word => word.startsWith("http") ? word : "Atlas");
}

export function paperText(value) {
  const text = atlasText(value);
  if (typeof text !== "string") return text;
  return text.replaceAll("https://atlas.xeroth.ai/aether/", "https://atlas.xeroth.ai/papers/")
    .replace(/`?python3 aether2?\/quotes\.py \.`?/g, "the quotation check")
    .replace(/`?python3 aether2\/map\.py`?/g, "the archive indexing script")
    .replace(/(?<![\w/])aether2?\/(records|queue)\b/g, "$1")
    .replace(/(?<![\w/])aether2?\/(?=[\w.-]+\.(?:md|py)\b)/g, "");
}

const editorial = new Set(["account","reason","title","location","interpretation","correspondence","withdrawal",
  "statement","premises","note","finding","outcome","verdict"]);
export function paperFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) =>
    [key, editorial.has(key) ? paperText(value) : value]));
}

// A readable locator in the guide, alongside the same revision URL.
export function sourceLabel(text) {
  if (typeof text !== "string") return text;
  const match = /^aether2?\/records\/([^/]+)\/(.+)$/.exec(text || "");
  return match ? "Paper " + match[1] + " · " + match[2] : paperText(text)?.replace(/^aether2?\//, "Atlas archive · ");
}
export function sourceLine(s) {
  return [s.url, sourceLabel(s.locator)].filter(Boolean).join(" — ");
}
// This archived page has an Atlas evidence record in examples/legacy-routes.json.
function evidenceLink(url) {
  return url === "https://aether.xeroth.ai/proofs/1904.10695/p001"
    ? "https://atlas.xeroth.ai/records/urn%3Axeroth-atlas%3Aevidence%3A885ead9e-43b0-5a03-8576-cb24f816912e"
    : url;
}
function prose(obj, keys) {
  const copy = {...obj};
  for (const key of keys) {
    if (!(key in obj)) continue;
    copy[key] = Array.isArray(obj[key]) ? obj[key].map(x =>
      /^[\w.-]+\.\w+ [0-9a-f]{64} /i.test(x) ? x : paperText(x)) : paperText(obj[key]);
  }
  return copy;
}
// Historical proposals sometimes cite files left in the author's workspace.
// Keep the description and filename, without presenting a local path as a download.
const localFile = /(?<![\w./-])(?:sandbox:\/|file:\/\/|\/mnt\/data\/)[^\s)]*/i;
export const localReference = value => typeof value === "string" && localFile.test(value);
function resourceText(value) {
  if (!localReference(value)) return value;
  return value.replace(/\[([^\]\n]+)\]\(((?:sandbox:\/|file:\/\/|\/mnt\/data\/)[^\s)]+)\)/gi,
    (_,label,path)=>label+" ("+path.split("/").at(-1)+" is unavailable in the published record)")
    .replace(new RegExp(localFile.source,"gi"),"[local file unavailable in the published record]");
}
export function missingProgram(text,files) {
  const reference=/^Attached script [\w.-]+, SHA-256 ([0-9a-f]{64})\b/i.exec(text);
  return Boolean(reference && !files.some(f=>f.sha256===reference[1].toLowerCase()));
}
export function opportunityCopy(o,files=[]) {
  if (!o) return o;
  const copy = prose(o, ["importance","known_results","limits","attempts","resources","review_criteria","prerequisites"]);
  if (copy.attempts) copy.attempts = copy.attempts.map(resourceText);
  if (copy.resources) {
    copy.resources = resourceText(copy.resources);
    if (missingProgram(copy.resources,files)) {
      copy.resources = copy.resources.replace(/^Attached script/i, "File unavailable in the published record. Expected script")
        .replace("Run python3", "The original command was python3");
      copy.known_results = (copy.known_results || []).map(x=>x.replace("The attached exact calculation prints","The proposer reports that the missing calculation prints"));
    }
  }
  const prior = o.prior_work_search;
  if (prior) {
    copy.prior_work_search = prose(prior, ["scope","conclusion","queries"]);
    if (prior.sources) copy.prior_work_search.sources = prior.sources.map(evidenceLink);
  }
  return copy;
}

export function recordCopy(c) {
  const copy = prose(c, ["title","method","limits","reasons","outcome","scope","next_inference","conclusion"]);
  if (c.opportunity) copy.opportunity = opportunityCopy(c.opportunity,c.artifacts);
  if (c.inspected) copy.inspected = Array.isArray(c.inspected) ? c.inspected.map(sourceLabel) : paperText(c.inspected);
  if (typeof c.body === "string") copy.body = c.body.split(/\n\n/).map(paragraph =>
    /^(?:quote|quotation|theorem|code): /.test(paragraph) ? paragraph : paperText(paragraph)).join("\n\n");
  if (c.provenance) {
    const p = copy.provenance = {...c.provenance};
    if (p.locator) p.locator = sourceLabel(p.locator);
    if (p.origin === "migrated_aether") p.origin = "Migrated historical record";
    if (p.assistance) p.assistance = paperText(p.assistance.replace("Recorded by Aether","Recorded in the original archive")).replace(/threshold in aether$/i, "threshold in the historical archive");
    if (p.tool_version === "aether-corpus/1") p.tool_version = "Historical corpus v1";
  }
  if (typeof c.licensing === "string") copy.licensing = c.licensing.replace("original Aether prose", "original archive prose");
  if (c.historical_replay?.state === "replayed_by_aether")
    copy.historical_replay = {...c.historical_replay, state:"Replayed in the original archive"};
  return copy;
}
