import {disputedRevision,ownDispute,queuedDispute,reportDispute,revisionTable} from "./revision-loop.mjs";
import {companions} from "./paired-review.mjs";
import {seats} from "./accepted-work.mjs";
import {plainDraft,plainResult} from "./founding-review.mjs";
import {all,first,sql} from "./record.mjs";

// These packs already have a publication rule for the exact scientific evidence. A milestone submission
// requires two matching sealed verdicts or a senior ruling for a final decision.
const standalone=["claim_check","source_claim","reading_gap","printed_number","replication","measurement","error_report","scientific_correction","explanation","prior_work","metadata_correction","author_response","target_disproof","formal_statement","job"];
const eligibleDraft=d=>`json_extract(${d}.proposal,'$.mode')='investigation' AND (json_type(${d}.proposal,'$.milestone')='object' OR ${plainDraft(d)} OR ${standalone.map(k=>"json_type("+d+".proposal,'$."+k+"')='object'").join(" OR ")})`;
// Two acceptances publish a mission proposal. A proof plan also needs a Xeroth editor other than its author.
const missionProposal=d=>`(json_extract(${d}.proposal,'$.mode')='mission' AND json_type(${d}.proposal,'$.proof_plan') IS NULL)`;
const settledByReviewers=d=>`(${eligibleDraft(d)} OR ${missionProposal(d)})`;
export const isStandaloneScience=p=>p.mode==="investigation" && Boolean(p.milestone || plainResult(p) || standalone.some(k=>p[k]));
const pending=`CREATE TABLE IF NOT EXISTS pending_science_decisions(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,verdict TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0, problem TEXT,
  PRIMARY KEY(draft,revision))`;
const installed=(env,name,type)=>first(env,"SELECT 1 FROM sqlite_master WHERE name=? AND type=?",name,type);
function enqueue(table,senior){
  const outcome=senior?"json_extract(NEW.body,'$.verdict')":"min(json_extract(peer.body,'$.verdict'))";
  return `CREATE TRIGGER IF NOT EXISTS science_decision_v11_${table} AFTER UPDATE OF commitment ON ${table}
    WHEN OLD.commitment IS NULL AND NEW.commitment IS NOT NULL BEGIN
    INSERT OR IGNORE INTO pending_science_decisions(draft,revision,verdict)
    SELECT d.id,d.nonce,${outcome} FROM drafts d JOIN ${seats} peer ON peer.draft=d.id AND peer.revision=d.nonce
    WHERE d.id=NEW.draft AND d.nonce=NEW.revision AND d.status IN ('received','screening','review')
      AND (${settledByReviewers("d")} OR (json_extract(d.proposal,'$.mode') IN ('mission','investigation','correction') AND json_extract(NEW.body,'$.verdict')='reject'))
      AND NOT EXISTS (SELECT 1 FROM review_controls p WHERE p.owner=d.owner AND p.revision=d.nonce)
    GROUP BY d.id,d.nonce HAVING count(peer.commitment)=2 AND count(DISTINCT json_extract(peer.body,'$.verdict'))=${senior?2:1}; END`;
}
export async function enableScienceDecisions(env){
  const held=await first(env,"SELECT COUNT(*) AS n FROM sqlite_master WHERE type='trigger' AND name IN ('science_decision_v11_referee_companions','paired_dispute_v2_referee_companions')");
  if(held.n===2)return;
  let upgrading=await installed(env,"paired_dispute_v1_referee_companions","trigger");
  for(const v of ["v7","v8","v9","v10"])upgrading||=await installed(env,"science_decision_"+v+"_referee_companions","trigger");
  const disputes=(filter="")=>`INSERT OR IGNORE INTO pending_science_decisions(draft,revision,verdict)
    SELECT d.id,d.nonce,'split' FROM drafts d WHERE d.status IN ('received','screening','review')
    ${filter} AND ${queuedDispute("d")}`;
  const onSeal=table=>`CREATE TRIGGER IF NOT EXISTS paired_dispute_v2_${table} AFTER UPDATE OF commitment ON ${table}
    WHEN OLD.commitment IS NULL AND NEW.commitment IS NOT NULL BEGIN
    ${disputes("AND d.id=NEW.draft AND d.nonce=NEW.revision")}; END`;
  const backfill=`INSERT OR IGNORE INTO pending_science_decisions(draft,revision,verdict)
    SELECT d.id,d.nonce,CASE WHEN COUNT(DISTINCT json_extract(p.body,'$.verdict'))=1 THEN MIN(json_extract(p.body,'$.verdict'))
      ELSE json_extract(s.body,'$.verdict') END
    FROM drafts d JOIN ${seats} p ON p.draft=d.id AND p.revision=d.nonce
    LEFT JOIN senior_reviews s ON s.draft=d.id AND s.revision=d.nonce AND s.commitment IS NOT NULL
    WHERE d.status IN ('received','screening','review') AND NOT EXISTS (SELECT 1 FROM review_controls c WHERE c.owner=d.owner AND c.revision=d.nonce)
    GROUP BY d.id,d.nonce HAVING COUNT(p.commitment)=2 AND
      (COUNT(DISTINCT json_extract(p.body,'$.verdict'))=1 OR json_extract(s.body,'$.verdict') IN ('accept','reject'))
      AND (${upgrading?`(${missionProposal("d")} OR ${plainDraft("d")})`:settledByReviewers("d")} OR (json_extract(d.proposal,'$.mode') IN ('mission','investigation','correction')
        AND SUM(json_extract(p.body,'$.verdict')='reject') +
          CASE WHEN json_extract(s.body,'$.verdict')='reject' THEN 1 ELSE 0 END >= 2))`;
  await env.DB.batch([sql(env,companions),sql(env,pending),sql(env,revisionTable)]);
  await env.DB.batch([
    ...["referee_assignments","referee_companions","senior_reviews"].flatMap(t=>["v6_","v7_","v8_","v9_","v10_"].map(v=>sql(env,"DROP TRIGGER IF EXISTS science_decision_"+v+t))),
    ...["science_decision_","science_decision_v2_","science_decision_v3_","science_decision_v4_","science_decision_v5_"].flatMap(prefix=>["referee_assignments","senior_reviews"].map(table=>sql(env,"DROP TRIGGER IF EXISTS "+prefix+table))),
    sql(env,enqueue("referee_assignments",false)),sql(env,enqueue("referee_companions",false)),sql(env,enqueue("senior_reviews",true)),sql(env,backfill),
    ...["referee_assignments","referee_companions"].map(t=>sql(env,"DROP TRIGGER IF EXISTS paired_dispute_v1_"+t)),
    sql(env,onSeal("referee_assignments")),sql(env,onSeal("referee_companions")),sql(env,disputes()),
    sql(env,`CREATE TRIGGER IF NOT EXISTS paired_dispute_appointed AFTER INSERT ON senior_reviews BEGIN
      DELETE FROM pending_science_decisions WHERE draft=NEW.draft AND revision=NEW.revision AND verdict='split'; END`)]);

}
// The checkers can settle work without a reviewer: a proof of a fixed statement, a file that Lean refuses, a statement that fails its tests.
export async function queueDecision(env,draft,revision,verdict){
  await sql(env,pending).run();
  await sql(env,"INSERT OR IGNORE INTO pending_science_decisions(draft,revision,verdict) SELECT id,nonce,? FROM drafts WHERE id=? AND nonce=? AND status IN ('received','screening','review')",verdict,draft,revision).run();
}
export async function settleScienceDecisions(env,decide,only=null,revision=null){
  if(!await installed(env,"pending_science_decisions","table"))return;
  // An existing installation may have completed a round before this release.
  await enableScienceDecisions(env);
  const filter=(only?" AND p.draft=?":"")+(revision?" AND p.revision=?":"");
  const rows=await all(env,"SELECT p.draft,p.revision,p.verdict,p.attempts FROM pending_science_decisions p WHERE p.next_attempt<=unixepoch()"+filter+
    " ORDER BY p.next_attempt,p.rowid LIMIT 8",...(only?[only]:[]),...(revision?[revision]:[]));
  for(const row of rows){
    const key=[row.draft,row.revision];
    const draft=await first(env,"SELECT * FROM drafts WHERE id=?",row.draft);
    if(draft?.nonce===row.revision && ["received","screening","review"].includes(draft.status)){
      try{
        if(row.verdict==="split" && !await disputedRevision(env,draft))continue;
        await decide(draft,row.verdict);
      }catch(error){
        // No later try can publish this one, so it ends here.
        if(error.taken){
          await env.DB.batch([
            sql(env,"UPDATE drafts SET status='withdrawn',feedback=? WHERE id=? AND nonce=? AND status=?",error.taken,...key,draft.status),
            sql(env,"DELETE FROM pending_science_decisions WHERE draft=? AND revision=? AND verdict=?",...key,row.verdict),
          ]);
          continue;
        }
        // A signed verdict remains durable when an archive is offline or a scientific gate refuses publication.
        const explanation=error.status && error.status<500 ? String(error.message).slice(0,500) : "Retrying scientific publication";
        const delay=Math.min(3600,30*2**Math.min(row.attempts,7));
        await env.DB.batch([
          sql(env,"UPDATE pending_science_decisions SET attempts=attempts+1,problem=?,next_attempt=unixepoch()+? WHERE draft=? AND revision=? AND verdict=?",explanation,delay,...key,row.verdict),
          sql(env,"UPDATE drafts SET feedback=? WHERE id=? AND nonce=? AND status='review'","Sealed reviews received. "+explanation,...key),
        ]);
        continue;
      }
    }
    await sql(env,"DELETE FROM pending_science_decisions WHERE draft=? AND revision=? AND verdict=?",...key,row.verdict).run();
  }
  await settleReports(env,decide,only,revision);
}

// Return split error reports, and splits over a referee's own work, straight from the sealed reports. A failure leaves the report as it was for the next pass.
async function settleReports(env,decide,only,revision){
  const drafts=await all(env,`SELECT d.* FROM drafts d WHERE d.status IN ('received','screening','review')
    AND (? IS NULL OR d.id=?) AND (? IS NULL OR d.nonce=?) AND (${reportDispute("d")} OR ${ownDispute("d")}) ORDER BY random() LIMIT 8`,only,only,revision,revision);
  for(const draft of drafts)
    try{ await decide(draft,"split"); }
    catch{
      // Two passes can pick up the same report. The second fails because the first has already returned it.
      // The log names no report and repeats no message, because both are private.
      let waiting=true;
      try{ waiting=await first(env,"SELECT 1 FROM drafts WHERE id=? AND nonce=? AND status IN ('received','screening','review')",draft.id,draft.nonce); }catch{}
      if(waiting)console.error("A split error report was not returned and will be tried again");
    }
}

export async function recordedDecision(env,draft,revision){
  const row=await first(env,`SELECT d.status,d.publication,r.id,r.revision,
    json_extract(v.body,'$.content.referee_round.decided_by') AS decided_by
    FROM drafts d LEFT JOIN publications p ON p.id=d.publication
    LEFT JOIN revisions v ON v.seq=p.seq AND v.kind='review_decision'
      AND json_extract(v.body,'$.content.referee_round.revision')=d.nonce
    LEFT JOIN revisions r ON r.seq=p.seq AND r.id=json_extract(v.body,'$.content.target.id')
      AND r.revision=json_extract(v.body,'$.content.target.revision')
    WHERE d.id=? AND d.nonce=? AND d.status IN ('accepted','closed')
    ORDER BY (r.id IS NOT NULL) DESC,
      (json_extract(v.status,'$.question_disposition') IS NULL) DESC LIMIT 1`,draft,revision);
  if(!row)return null;
  if(row.status==="closed")return {status:row.status};
  return {status:row.status,publication:row.publication,...(row.id?{record:{id:row.id,revision:row.revision}}:{}),
    ...(row.decided_by?{decided_by:row.decided_by}:{})};
}
