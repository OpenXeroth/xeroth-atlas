import {
  canonical,
  edge,
  first,
  insist,
  make,
  now,
  pin,
  sha,
  words,
} from "./record.mjs";

export const selectionStates = [
  "available",
  "being_investigated",
  "parked",
  "withdrawn",
];
export const outcomeStates = [
  "answered",
  "already_known",
  "narrowed",
  "available",
  "parked",
];

// A disposition belongs to the exact wording that was reviewed. A later
// editorial decision can change the work board without changing that wording.
export const reviewJoin = ` LEFT JOIN revisions qr ON r.kind='question' AND qr.rowid=(
  SELECT d.rowid FROM relations e JOIN revisions d ON d.id=e.id AND d.revision=e.revision
  WHERE e.target=r.id AND e.consumed=r.revision AND e.type='interprets'
  AND d.kind='review_decision' AND json_extract(d.body,'$.content.target.id')=r.id
  AND json_extract(d.status,'$.question_disposition') IS NOT NULL AND d.seq<=?
  ORDER BY d.seq DESC LIMIT 1) `;
export const dispositionSQL =
  "coalesce(json_extract(qr.status,'$.question_disposition'),json_extract(r.status,'$.question_disposition'))";
export const statusSQL = `CASE WHEN qr.id IS NULL THEN r.status ELSE json_set(r.status,'$.question_disposition',${dispositionSQL},'$.novelty',CASE WHEN json_extract(qr.status,'$.question_disposition')='already_known' THEN 'known_result' ELSE json_extract(r.status,'$.novelty') END) END`;

export async function questionReview(
  env,
  question,
  actor,
  fields,
  result = null,
  round = null,
) {
  insist(question.kind === "question", "Choose a research question");
  const choices = result ? outcomeStates : selectionStates;
  insist(
    choices.includes(fields.disposition),
    "Unsupported question disposition",
  );
  const reason = words(fields.reason, "reason for the question disposition");
  const inspected = fields.inspected ? words(fields.inspected, "evidence inspected") : null;
  const h = await sha("question-review:" + question.revision);
  const id =
    "urn:xeroth-atlas:review_decision:" +
    [
      h.slice(0, 8),
      h.slice(8, 12),
      "8" + h.slice(13, 16),
      "a" + h.slice(17, 20),
      h.slice(20, 32),
    ].join("-");
  const prev = await first(env, "SELECT revision FROM heads WHERE id=?", id);
  const base = prev?.revision || null;
  insist(
    fields.previous !== undefined && (fields.previous || null) === base,
    "Question review changed; reopen the question",
    409,
  );
  const key = await sha(
    canonical([
      question.revision,
      actor.id,
      fields.disposition,
      base,
      reason,
      inspected,
      result?.revision || null,
    ]),
  );
  const r = await make("review_decision", id, {
    created_at: now(),
    title: "Question review: " + question.content.title,
    body: reason,
    authors: [{ name: actor.credit, role: "editor" }],
    contributors: (fields.reviewers || []).map(name => ({ name, role: "assessment" })),
    field: question.content.field,
    sources: result?.content.sources || question.content.sources,
    relations: [
      edge(question, "interprets", "question disposition"),
      ...(result
        ? [
            edge(
              result,
              "requires",
              "accepted finding supporting this decision",
            ),
          ]
        : []),
    ],
    artifacts: [],
    supersedes: base ? [{ id, revision: base, reason }] : [],
    licensing: "CC-BY-4.0",
    provenance: {
      origin: "native_atlas",
      locator: "Atlas editorial review",
      snapshot: key,
      tool_version: "xeroth-atlas/0.1",
      assistance: fields.disclosure
        ? words(fields.disclosure, "review disclosure", 1500)
        : "Editorial decision recorded through the Atlas review desk.",
    },
    target: pin(question),
    ...(round ? {referee_round: round} : {}),
    reviewer: { name: actor.credit, role: "editor" },
    basis: fields.basis || "operator",
    inspected: inspected ? [inspected] : [],
    conclusion: fields.disposition,
    reasons: reason,
  });
  return {
    r,
    base,
    status: {
      origin: "native_atlas",
      publication: "published_contribution",
      atlas_proof_check: "not_requested",
      source_correspondence: "not_reviewed",
      review: round?.founding_review ? "self_reviewed" : "editorially_reviewed",
      novelty:
        fields.disposition === "already_known"
          ? "known_result"
          : "not_assessed",
      question_disposition: fields.disposition,
    },
  };
}
