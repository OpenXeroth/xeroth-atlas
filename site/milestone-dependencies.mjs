import { first, demand } from "./record.mjs";
import { milestonesOf } from "./missions.mjs";
import { completionsSQL } from "./completions.mjs";
export { completionsSQL };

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
