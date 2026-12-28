// The one rule for "this milestone is complete": a completion of this exact mission revision, in the public
// archive, that the referees accepted (a review decision with referee_round.verdict = accept), and in which nobody has since
// confirmed an error.
import {brokenRevisions} from "./accepted-work.mjs";

// The mission page, next_milestone, get_task and the desk's submission check all use it.
// A proof that was divided into lemmas also completes the step it was divided from. A direct proof of that step completes the
// last step of every division of it.
// Follow only prerequisites used to certify this result. Ordinary references have their own
// survival reviews. UNION deduplicates diamonds and terminates even on cyclic records.
const impaired=`WITH RECURSIVE impaired(id,revision) AS (
      ${brokenRevisions}
      UNION
      SELECT dep.id,dep.revision FROM relations dep JOIN impaired b ON dep.target=b.id AND dep.consumed=b.revision
      WHERE dep.type='requires' AND dep.role GLOB 'accepted completion of prerequisite ?*'
    )`;
// An accepted result no longer counts once an error is confirmed in it or in an earlier step that certifies it.
export const fallen=(id,revision)=>`EXISTS(${impaired} SELECT 1 FROM impaired b WHERE b.id=${id} AND b.revision=${revision})`;
// A later version of the same record that referees accepted for the same step takes the place of this one. An error confirmed in the
// later version leaves the step open: the earlier version does not come back.
const accepted=(r,ruling)=>`JOIN publications ${r}_shown ON ${r}_shown.seq=${r}.seq AND ${r}_shown.archived=1
      JOIN revisions ${ruling} ON ${ruling}.seq=${r}.seq AND ${ruling}.kind='review_decision' AND json_extract(${ruling}.body,'$.content.target.id')=${r}.id
        AND json_extract(${ruling}.body,'$.content.target.revision')=${r}.revision AND json_extract(${ruling}.body,'$.content.referee_round.verdict')='accept'`;
const replaced=`replaced(id,revision) AS (
      SELECT DISTINCT earlier.id,earlier.revision FROM revisions later ${accepted("later","ruling")}
      JOIN revisions earlier ON earlier.id=later.id AND earlier.seq<later.seq
      JOIN relations a ON a.id=earlier.id AND a.revision=earlier.revision AND a.role='revision investigated'
      JOIN relations b ON b.id=later.id AND b.revision=later.revision AND b.role=a.role AND b.target=a.target AND b.consumed=a.consumed
      WHERE later.kind='investigation' AND json_type(later.body,'$.content.gap') IS NULL
        AND json_extract(later.body,'$.content.milestone.id') IS json_extract(earlier.body,'$.content.milestone.id')
    )`;
// A result that such a version has replaced holds its step no longer.
export const outdated=(id,revision)=>`EXISTS(WITH ${replaced} SELECT 1 FROM replaced x WHERE x.id=${id} AND x.revision=${revision})`;
const supported=`NOT EXISTS(SELECT 1 FROM impaired b WHERE b.id=r.id AND b.revision=r.revision)`;
const plan="$.content.completed_proof_plan",divided=(target,milestone,also="")=>`SELECT json_extract(c.body,'${plan}.${target}.id'),json_extract(c.body,'${plan}.${target}.revision'),r.id,r.revision,c.seq,${milestone}
      FROM revisions c JOIN publications p ON p.seq=c.seq AND p.archived=1
      JOIN revisions q ON q.id=json_extract(c.body,'${plan}.plan.id') AND q.revision=json_extract(c.body,'${plan}.plan.revision')
      JOIN revisions r ON r.id=json_extract(c.body,'${plan}.root.id') AND r.revision=json_extract(c.body,'${plan}.root.revision')
      WHERE c.kind='investigation' AND json_type(c.body,'${plan}')='object' ${also} AND ${supported}`;
const completions = current => `${impaired}${current?","+replaced:""} SELECT e.target,e.consumed,r.id,r.revision,r.seq,
        json_extract(r.body,'$.content.milestone.id') AS milestone
      FROM relations e
      JOIN revisions r ON r.id=e.id AND r.revision=e.revision AND r.kind='investigation'
      JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision'
      WHERE e.type IN ('explores','answers') AND e.role='revision investigated'
        AND json_type(r.body,'$.content.gap') IS NULL
        AND json_extract(v.body,'$.content.target.id')=r.id AND json_extract(v.body,'$.content.target.revision')=r.revision
        AND json_extract(v.body,'$.content.referee_round.verdict')='accept' AND ${supported} ${current ? "AND NOT EXISTS(SELECT 1 FROM replaced x WHERE x.id=r.id AND x.revision=r.revision)" : ""}
      UNION ALL ${divided("target","json_extract(q.body,'$.content.mission.proof_plan.target_milestone')")}
      UNION ALL ${divided("plan",`json_extract(c.body,'${plan}.root_milestone')`,`AND json_extract(c.body,'${plan}.basis')='original_target'`)}`;
export const completionsSQL = completions(true);
// Work that was signed while an earlier version stood may still rest on that version, as long as no error is confirmed in it.
export const everyCompletionSQL = completions(false);
