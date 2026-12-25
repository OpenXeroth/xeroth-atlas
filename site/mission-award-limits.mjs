import {first, insist, sql} from "./record.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {founder,preparePhase} from "./founding-review.mjs";

// Historical accepted submissions participate even when they predate certificate issuance.
const earlierItem = `SELECT 1 FROM drafts prior WHERE prior.status='accepted'
  AND json_extract(prior.proposal,'$.target.id')=json_extract(candidate.proposal,'$.target.id')
  AND json_extract(prior.proposal,'$.milestone.id')=json_extract(candidate.proposal,'$.milestone.id')
  AND prior.id<>candidate.id`;
const completed=earlierItem+" AND json_extract(prior.proposal,'$.gap') IS NULL";
const priorGap=earlierItem+" AND json_extract(prior.proposal,'$.gap') IS NOT NULL";
const publishedThisMonth = `SELECT COUNT(DISTINCT prior.id) FROM drafts prior
  JOIN publications pub ON pub.id=prior.publication
  JOIN revisions question ON question.seq=pub.seq AND question.kind='question'
  WHERE prior.owner=candidate.owner AND prior.status='accepted' AND prior.id<>candidate.id
  AND json_extract(prior.proposal,'$.mode')='mission'
  AND substr(json_extract(question.body,'$.content.created_at'),1,7)=strftime('%Y-%m','now')`;
const rules = founding => [
  {condition:"json_extract(candidate.proposal,'$.gap') IS NOT NULL AND EXISTS ("+priorGap+")",message:"This item already has a confirmed gap"},
  {condition:"EXISTS ("+completed+")", message:"This mission milestone already has an accepted completion"},
  // The limit is on certificates. Missions the owner publishes during the founding phase carry none.
  {condition:"json_extract(candidate.proposal,'$.mode')='mission' AND ("+publishedThisMonth+")>=5"+
      (founding ? " AND candidate.owner NOT IN "+founder : ""),
    message:"This account has five published missions this UTC month"}
];

export async function checkMissionAwardLimits(env,draft,proposal) {
  if (!proposal.milestone && proposal.mode!=="mission") return;
  await preparePhase(env);
  const founding=reviewMode(env)==="human",active=rules(founding);
  for (const rule of active) {
    const clash=await first(env,"SELECT 1 AS blocked FROM drafts candidate WHERE candidate.id=? AND ("+rule.condition+")",draft.id);
    insist(!clash,rule.message,409);
  }
  // A competing editor can commit between the read and publication. SQLite evaluates
  // the same conditions inside the publication transaction, before the award is written.
  // Each set of rules has its own name, so that a change of review mode replaces the one in force.
  await env.DB.batch([sql(env,`CREATE TRIGGER IF NOT EXISTS enforce_mission_award_limits_v3${founding?"_founding":""}
    BEFORE UPDATE OF status ON drafts WHEN NEW.status='accepted' AND OLD.status<>'accepted'
    BEGIN ${active.map(rule=>"SELECT RAISE(ABORT,'"+rule.message+"') WHERE EXISTS "+
      "(SELECT 1 FROM drafts candidate WHERE candidate.id=NEW.id AND ("+rule.condition+"));").join("\n")} END`),...["","_v2",founding?"_v3":"_v3_founding"].map(v=>sql(env,"DROP TRIGGER IF EXISTS enforce_mission_award_limits"+v))]);
}
