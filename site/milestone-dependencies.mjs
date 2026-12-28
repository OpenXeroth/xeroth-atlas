import { first, demand } from "./record.mjs";
import { milestonesOf } from "./missions.mjs";
import { completionsSQL } from "./completions.mjs";
export { completionsSQL };

// The first result that was accepted for the step, in its newest accepted version.
export async function milestoneCompletion(env,mission,id) {
  return first(env,`SELECT id,revision FROM (${completionsSQL})
      WHERE target=? AND consumed=? AND milestone=?
      ORDER BY MIN(seq) OVER (PARTITION BY id),id,seq DESC LIMIT 1`,mission.id,mission.revision,id);
}

// Resolve each declared prerequisite against the public-format archive, including
// older completions that predate per-milestone packs and contributor certificates.
// `signed` names the earlier steps in a signed answer. One signed before Atlas took a
// lock off still names the result it waited for, and that result is checked as well.
export async function milestoneDependencies(env,mission,milestone,signed=[]) {
  const fixed=milestonesOf(mission).find(m=>m.id===milestone);
  demand(fixed,"milestone_unknown","milestone",null,409);
  const held=fixed.depends_on || [];
  const printed=mission.content.mission?.milestones.find(m=>m.id===milestone)?.depends_on || held;
  const result=[];
  for(const id of printed.filter(id=>held.includes(id) || signed.includes(id))) {
    const completion=await milestoneCompletion(env,mission,id);
    demand(completion,"prerequisite_unmet","depends_on",id,409);
    result.push({milestone:id,...completion});
  }
  return result;
}
