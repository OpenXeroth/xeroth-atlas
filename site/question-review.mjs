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

const recorded = "coalesce(json_extract(qr.status,'$.question_disposition'),json_extract(r.status,'$.question_disposition'))";
const outcome = `${recorded} IN ('answered','narrowed','already_known')`;
// An answer stands once referees accept the decision itself, or the finding it rests on. Until then it is a proposal,
// whoever recorded it. An author's own assistants cannot settle a question. The stored decision is never changed.
const independent = (decision) => `coalesce(json_extract(${decision}.body,'$.content.referee_round.founding_review.author_pair'),0)=0`;
const answered = "d.kind='review_decision' AND json_extract(d.status,'$.question_disposition') IN ('answered','narrowed','already_known')";
// Every decision on one wording of a question is a revision of one record, so each is named with its revision.
const refereedDecisions = `SELECT d.id||' '||d.revision AS decision FROM revisions d WHERE ${answered}
    AND json_extract(d.body,'$.content.referee_round.verdict')='accept' AND ${independent("d")}
  UNION SELECT d.id||' '||d.revision FROM (${completionsSQL}) done
    JOIN revisions ruling ON ruling.seq=done.seq AND ruling.kind='review_decision' AND json_extract(ruling.body,'$.content.target.id')=done.id
      AND json_extract(ruling.body,'$.content.target.revision')=done.revision
      AND json_extract(ruling.body,'$.content.referee_round.verdict')='accept' AND ${independent("ruling")}
    JOIN relations e ON e.target=done.id AND e.consumed=done.revision AND e.type='requires'
    JOIN revisions d ON d.id=e.id AND d.revision=e.revision AND ${answered}
      AND json_extract(d.body,'$.content.target.id')=done.target AND json_extract(d.body,'$.content.target.revision')=done.consumed`;
// Apply the same cutoff inside the completion query, including replacements and confirmed errors.
const asOf = "WITH revisions AS NOT MATERIALIZED (SELECT * FROM main.revisions WHERE seq<=?) ";
// The missions whose every step has accepted evidence. Those from before there were lists of steps have two.
async function finishedMissions(env, snapshot) {
  const steps = new Map();
  for (const x of await all(env, asOf + `SELECT DISTINCT target,consumed,milestone FROM (${completionsSQL}) WHERE milestone IS NOT NULL`, snapshot)) {
    const key = JSON.stringify([x.target, x.consumed]);
    steps.set(key, (steps.get(key) || new Set()).add(x.milestone));
  }
  if (!steps.size) return [];
  const rows = await all(env, `SELECT x.value AS key,r.id||' '||r.revision AS name,json_extract(r.body,'$.content.mission.milestones') AS list FROM json_each(?) x
    JOIN revisions r ON r.id=json_extract(x.value,'$[0]') AND r.revision=json_extract(x.value,'$[1]') AND r.kind='question'`, JSON.stringify([...steps.keys()]));
  return rows.filter(r => (r.list ? JSON.parse(r.list).map(m => m.id) : ["m1", "m2"]).every(id => steps.get(r.key).has(id))).map(r => r.name);
}

// What is known of the answer to each question r, as the parts of a query. A disposition belongs to the exact wording that was
// reviewed. A later editorial decision can change the work board without changing that wording.
// A mission whose every step has accepted evidence has an answer, although nobody has recorded one. It is read from the steps
// each time, so it ends by itself when a step stops counting. What an editor has set aside stays as it is.
// Which decisions were refereed and which missions are finished is worked out first, because the site's database refuses a query
// that nests all of this. args are the values for the question marks in the join.
export async function answers(env, snapshot) {
  const [settled, finished] = await Promise.all([all(env, asOf + refereedDecisions, snapshot), finishedMissions(env, snapshot)]);
  const complete = `(finished.mission IS NOT NULL AND coalesce(${recorded},'candidate') IN ('available','being_investigated','candidate'))`;
  const unrefereed = `(${outcome} AND settled.decision IS NULL)`; // Somebody recorded an answer, and no referee has accepted it.
  const disposition = `CASE WHEN ${complete} OR ${unrefereed} THEN 'answer_proposed' ELSE ${recorded} END`;
  return {
    join: ` LEFT JOIN revisions qr ON r.kind='question' AND qr.rowid=(
  SELECT d.rowid FROM relations e JOIN revisions d ON d.id=e.id AND d.revision=e.revision
  WHERE e.target=r.id AND e.consumed=r.revision AND e.type='interprets'
  AND d.kind='review_decision' AND json_extract(d.body,'$.content.target.id')=r.id
  AND json_extract(d.status,'$.question_disposition') IS NOT NULL AND d.seq<=?
  ORDER BY d.seq DESC LIMIT 1)
  LEFT JOIN (SELECT value AS decision FROM json_each(?)) settled ON settled.decision=qr.id||' '||qr.revision
  LEFT JOIN (SELECT value AS mission FROM json_each(?)) finished ON r.kind='question' AND finished.mission=r.id||' '||r.revision `,
    args: [snapshot, JSON.stringify(settled.map(d => d.decision)), JSON.stringify(finished)],
    disposition,
    unrefereed,
    status: `CASE WHEN qr.id IS NULL AND coalesce(${outcome},0)=0 AND NOT ${complete} THEN r.status ELSE json_patch(json_set(r.status,'$.question_disposition',${disposition},
  '$.novelty',CASE WHEN json_extract(qr.status,'$.question_disposition')='already_known' THEN 'known_result' ELSE json_extract(r.status,'$.novelty') END),
  CASE WHEN ${disposition}='answer_proposed' THEN CASE WHEN ${outcome} THEN json_object('proposed_disposition',${recorded}) ELSE json_object('proposed_disposition','answered','proposed_from','accepted_steps') END ELSE '{}' END) END`,
  };
}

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
