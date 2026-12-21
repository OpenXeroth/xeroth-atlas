import { first, demand } from "./record.mjs";
import { milestonesOf } from "./missions.mjs";

// The one rule for "this milestone is complete": a completion of this exact mission revision, in the public
// archive, that the referees accepted (a review decision with referee_round.verdict = accept).
// The mission page, next_milestone, get_task and the desk's submission check all use it.
export const completionsSQL = `SELECT e.target,e.consumed,r.id,r.revision,r.seq,
        json_extract(r.body,'$.content.milestone.id') AS milestone
      FROM relations e
      JOIN revisions r ON r.id=e.id AND r.revision=e.revision AND r.kind='investigation'
      JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision'
      WHERE e.type IN ('explores','answers') AND e.role='revision investigated'
        AND json_type(r.body,'$.content.gap') IS NULL
        AND json_extract(v.body,'$.content.target.id')=r.id AND json_extract(v.body,'$.content.target.revision')=r.revision
        AND json_extract(v.body,'$.content.referee_round.verdict')='accept'`;

export async function milestoneCompletion(env,mission,id) {
  return first(env,`SELECT id,revision FROM (${completionsSQL})
      WHERE target=? AND consumed=? AND milestone=?
      ORDER BY seq,id LIMIT 1`,mission.id,mission.revision,id);
}

// Resolve each declared prerequisite against the public-format archive, including
// older completions that predate per-milestone packs and contributor certificates.
export async function milestoneDependencies(env,mission,milestone) {
  const fixed=milestonesOf(mission).find(m=>m.id===milestone);
  demand(fixed,"milestone_unknown","milestone",null,409);
  const result=[];
  for(const id of fixed.depends_on || []) {
    const completion=await milestoneCompletion(env,mission,id);
    demand(completion,"prerequisite_unmet","depends_on",id,409);
    result.push({milestone:id,...completion});
  }
  return result;
}
