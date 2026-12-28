import {first, insist, sql} from "./record.mjs";
import {fallen,outdated} from "./completions.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {founder,preparePhase} from "./founding-review.mjs";

// Historical accepted submissions participate even when they predate certificate issuance.
const earlierItem = `SELECT 1 FROM drafts prior WHERE prior.status='accepted'
  AND json_extract(prior.proposal,'$.target.id')=json_extract(candidate.proposal,'$.target.id')
  AND json_extract(prior.proposal,'$.milestone.id')=json_extract(candidate.proposal,'$.milestone.id')
  AND prior.id<>candidate.id`;
// An accepted result holds its step while it counts, by the rule in completions.mjs: referees accepted it, and no error is
// confirmed in it or in an earlier step that certifies it. It gives way to a new version of its own record, and no longer holds the
// step once that version is accepted.
const counts=`EXISTS (SELECT 1 FROM publications done JOIN revisions result ON result.seq=done.seq AND result.kind='investigation'
    JOIN revisions decision ON decision.seq=done.seq AND decision.kind='review_decision'
  WHERE done.id=prior.publication AND json_extract(decision.body,'$.content.target.id')=result.id AND json_extract(decision.body,'$.content.target.revision')=result.revision
    AND json_extract(decision.body,'$.content.referee_round.verdict')='accept' AND NOT ${fallen("result.id","result.revision")} AND NOT ${outdated("result.id","result.revision")}
    AND result.id IS NOT json_extract(candidate.proposal,'$.republishes.id'))`;
const completed=earlierItem+" AND json_extract(prior.proposal,'$.gap') IS NULL AND "+counts;
const priorGap=earlierItem+" AND json_extract(prior.proposal,'$.gap') IS NOT NULL";
const publishedThisMonth = `SELECT COUNT(DISTINCT prior.id) FROM drafts prior
  JOIN publications pub ON pub.id=prior.publication
  JOIN revisions question ON question.seq=pub.seq AND question.kind='question'
  WHERE prior.owner=candidate.owner AND prior.status='accepted' AND prior.id<>candidate.id
  AND json_extract(prior.proposal,'$.mode')='mission'
  AND substr(json_extract(question.body,'$.content.created_at'),1,7)=strftime('%Y-%m','now')`;
// The author of a later answer is told what taken says. Published evidence that was turned away with it can be offered again.
export const turnedAway="This answer passed. Another answer to this milestone was accepted first, so this one is not published.";
export const restsOnError="This answer passed. An error was confirmed meanwhile in an earlier step that it relies on, so it is not published. It is reviewed again when that step has a new accepted result.";
const rules = founding => [
  {condition:"json_extract(candidate.proposal,'$.gap') IS NOT NULL AND EXISTS ("+priorGap+")",message:"This item already has a confirmed gap",
    taken:"This report passed. Another report of a gap in this item was accepted first, so this one is not published."},
  {condition:"EXISTS ("+completed+")", message:"This mission milestone already has an accepted completion",
    taken:turnedAway},
  // The limit is on certificates. Missions that the owner or Atlas's own scout publishes during the founding phase carry none.
  {condition:"json_extract(candidate.proposal,'$.mode')='mission' AND ("+publishedThisMonth+")>=5"+
      (founding ? " AND candidate.owner NOT IN "+founder+" AND NOT (json_extract(candidate.proposal,'$.origin') IS 'scout' AND EXISTS "+founder+")" : ""),
    message:"This account has five published missions this UTC month"}
];

export async function checkMissionAwardLimits(env,draft,proposal) {
  if (!proposal.milestone && proposal.mode!=="mission") return;
  await preparePhase(env);
  const founding=reviewMode(env)==="human",active=rules(founding);
  for (const rule of active) {
    const clash=await first(env,"SELECT 1 AS blocked FROM drafts candidate WHERE candidate.id=? AND ("+rule.condition+")",draft.id);
    insist(!clash,rule.message,409,rule.taken && {taken:rule.taken});
  }
  // A competing editor can commit between the read and publication. SQLite evaluates
  // the same conditions inside the publication transaction, before the award is written.
  // Each set of rules has its own name, so that a change of review mode replaces the one in force.
  await env.DB.batch([sql(env,`CREATE TRIGGER IF NOT EXISTS enforce_mission_award_limits_v4${founding?"_founding":""}
    BEFORE UPDATE OF status ON drafts WHEN NEW.status='accepted' AND OLD.status<>'accepted'
    BEGIN ${active.map(rule=>"SELECT RAISE(ABORT,'"+rule.message+"') WHERE EXISTS "+
      "(SELECT 1 FROM drafts candidate WHERE candidate.id=NEW.id AND ("+rule.condition+"));").join("\n")} END`),...["","_v2","_v3","_v3_founding",founding?"_v4":"_v4_founding"].map(v=>sql(env,"DROP TRIGGER IF EXISTS enforce_mission_award_limits"+v))]);
}
