import { first, demand } from "./record.mjs";
import { milestonesOf } from "./missions.mjs";
import { completionsSQL, everyCompletionSQL } from "./completions.mjs";
export { completionsSQL };

export async function milestoneCompletion(env,mission,id) {
  return first(env,`SELECT id,revision FROM (${completionsSQL})
      WHERE target=? AND consumed=? AND milestone=?
      ORDER BY seq,id LIMIT 1`,mission.id,mission.revision,id);
}

// Resolve each declared prerequisite against the public-format archive, including
// older completions that predate per-milestone packs and contributor certificates.
// `signed` holds the earlier results that a signed answer names. One signed before Atlas took a
// lock off still names the result it waited for, and that result is checked as well. An answer keeps the
// version it was signed with when a later version of that result is accepted during its own review.
export async function milestoneDependencies(env,mission,milestone,signed=[]) {
  const fixed=milestonesOf(mission).find(m=>m.id===milestone);
  demand(fixed,"milestone_unknown","milestone",null,409);
  const held=fixed.depends_on || [];
  const printed=mission.content.mission?.milestones.find(m=>m.id===milestone)?.depends_on || held;
  const result=[];
  for(const id of printed.filter(id=>held.includes(id) || signed.some(p=>p.milestone===id))) {
    const named=signed.find(p=>p.milestone===id);
    const completion=named && await first(env,`SELECT id,revision FROM (${everyCompletionSQL})
        WHERE target=? AND consumed=? AND milestone=? AND id=? AND revision=? LIMIT 1`,mission.id,mission.revision,id,named.id,named.revision)
      || await milestoneCompletion(env,mission,id);
    demand(completion,"prerequisite_unmet","depends_on",id,409);
    result.push({milestone:id,...completion});
  }
  return result;
}
