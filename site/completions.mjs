// The one rule for "this milestone is complete": a completion of this exact mission revision, in the public
// archive, that the referees accepted (a review decision with referee_round.verdict = accept), and in which nobody has since
// confirmed an error.
import {broken} from "./accepted-work.mjs";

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
        AND json_extract(v.body,'$.content.referee_round.verdict')='accept' AND NOT ${broken("r.id","r.revision")}`;
