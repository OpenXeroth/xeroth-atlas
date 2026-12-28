import {
  all,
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
import { completionsSQL } from "./completions.mjs";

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
const recorded = "coalesce(json_extract(qr.status,'$.question_disposition'),json_extract(r.status,'$.question_disposition'))";
const outcome = `${recorded} IN ('answered','narrowed','already_known')`;
// An answer stands once referees accept the decision itself, or the finding it rests on. Until then it is a proposal,
// whoever recorded it. An author's own assistants cannot settle a question. The stored decision is never changed.
const independent = (decision) => `coalesce(json_extract(${decision}.body,'$.content.referee_round.founding_review.author_pair'),0)=0`;
const refereed = `coalesce(json_extract(qr.body,'$.content.referee_round.verdict')='accept' AND ${independent("qr")},0) OR EXISTS(
  SELECT 1 FROM json_each(qr.body,'$.content.relations') x JOIN (${completionsSQL}) done ON done.id=json_extract(x.value,'$.id')
    JOIN revisions ruling ON ruling.seq=done.seq AND ruling.kind='review_decision' AND json_extract(ruling.body,'$.content.target.id')=done.id
      AND ${independent("ruling")}
  WHERE json_extract(x.value,'$.type')='requires' AND done.target=r.id AND done.consumed=r.revision)`;
// A mission whose every step has accepted evidence has an answer, although nobody has recorded one. It is read from the steps
// each time, so it ends by itself when a step stops counting. What an editor has set aside stays as it is. The list is worked out
// first and written into the query, because the site's database refuses a query that nests all of this.
export async function finishedMissions(env) {
  const steps = new Map();
  for (const x of await all(env, `SELECT DISTINCT target,consumed,milestone FROM (${completionsSQL}) WHERE milestone IS NOT NULL`)) {
    const key = x.target + " " + x.consumed;
    steps.set(key, (steps.get(key) || new Set()).add(x.milestone));
  }
  if (!steps.size) return [];
  // Missions from before there were lists of steps have two.
  const rows = await all(env, `SELECT r.id||' '||r.revision AS key,json_extract(r.body,'$.content.mission.milestones') AS list FROM json_each(?) x
    JOIN revisions r ON r.id=json_extract(x.value,'$[0]') AND r.revision=json_extract(x.value,'$[1]') AND r.kind='question'`,
    JSON.stringify([...steps.keys()].map(key => key.split(" "))));
  return rows.filter(r => (r.list ? JSON.parse(r.list).map(m => m.id) : ["m1", "m2"]).every(id => steps.get(r.key).has(id))).map(r => r.key);
}
const complete = (finished) => finished.length ? `(r.id||' '||r.revision IN (${finished.map(key => "'" + key.replaceAll("'", "''") + "'").join(",")})
  AND coalesce(${recorded},'candidate') IN ('available','being_investigated','candidate'))` : "0";
export const dispositionSQL = (finished) => `CASE WHEN ${complete(finished)} OR ${outcome} AND NOT (${refereed}) THEN 'answer_proposed' ELSE ${recorded} END`;
export const statusSQL = (finished) => `CASE WHEN ${complete(finished)} THEN json_set(r.status,'$.question_disposition','answer_proposed','$.proposed_disposition','answered','$.proposed_from','accepted_steps')
  WHEN qr.id IS NULL AND coalesce(${outcome},0)=0 THEN r.status ELSE json_patch(json_set(r.status,'$.question_disposition',${dispositionSQL([])},
  '$.novelty',CASE WHEN json_extract(qr.status,'$.question_disposition')='already_known' THEN 'known_result' ELSE json_extract(r.status,'$.novelty') END),
  CASE WHEN ${dispositionSQL([])}='answer_proposed' THEN json_object('proposed_disposition',${recorded}) ELSE '{}' END) END`;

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
    authors: [{ name: actor.credit, role: actor.role || "editor" }],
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
    reviewer: { name: actor.credit, role: actor.role || "editor" },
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
