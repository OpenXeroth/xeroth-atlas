import {first,insist} from "./record.mjs";
import {milestonesOf} from "./missions.mjs";

// Resolve each declared prerequisite against the public-format archive, including
// older completions that predate per-milestone packs and contributor certificates.
export async function milestoneDependencies(env,mission,milestone) {
  const fixed=milestonesOf(mission).find(m=>m.id===milestone);
  insist(fixed,"Unknown milestone in the pinned mission",409);
  const result=[];
  for(const id of fixed.depends_on || []) {
    const completion=await first(env,`SELECT r.id,r.revision FROM relations e
      JOIN revisions r ON r.id=e.id AND r.revision=e.revision AND r.kind='investigation'
      JOIN publications p ON p.seq=r.seq AND p.archived=1
      JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision'
      WHERE e.target=? AND e.consumed=? AND e.type IN ('explores','answers') AND e.role='revision investigated'
        AND json_extract(r.body,'$.content.milestone.id')=? AND json_type(r.body,'$.content.gap') IS NULL
        AND json_extract(v.body,'$.content.target.id')=r.id AND json_extract(v.body,'$.content.target.revision')=r.revision
        AND json_extract(v.body,'$.content.referee_round.verdict')='accept'
      ORDER BY r.seq,r.id LIMIT 1`,mission.id,mission.revision,id);
    insist(completion,"Milestone "+milestone+" requires an archived accepted completion of "+id+" on this mission revision",409);
    result.push({milestone:id,...completion});
  }
  return result;
}
