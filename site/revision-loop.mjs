import {all,first,sql} from "./record.mjs";
import {reviewSeats} from "./paired-review.mjs";

export const revisionTable=`CREATE TABLE IF NOT EXISTS revision_requests(
  draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  requested INTEGER NOT NULL DEFAULT (unixepoch()), automatic INTEGER NOT NULL,
  PRIMARY KEY(draft,revision))`;
export const graceSeconds=7*86400;

// Both reports belong to one appointed person. A disagreement permits a
// reversible request for evidence, never a final decision. Recheck at write.
// A legacy offer to the pair's own reviewer is not a third opinion. Preserve
// it on file. An independent appointment or any sealed ruling still takes priority.
const split=d=>`NOT EXISTS (SELECT 1 FROM review_controls c WHERE c.owner=${d}.owner AND c.revision=${d}.nonce)
  AND EXISTS (SELECT 1 FROM referee_assignments a JOIN referee_companions b
    ON a.draft=b.draft AND a.revision=b.revision AND a.reviewer=b.reviewer
    WHERE a.draft=${d}.id AND a.revision=${d}.nonce AND a.commitment IS NOT NULL AND b.commitment IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM senior_reviews s WHERE s.draft=a.draft AND s.revision=a.revision
      AND (s.commitment IS NOT NULL OR s.reviewer<>a.reviewer))
    AND json_extract(a.body,'$.verdict') IN ('reject','accept')
    AND json_extract(b.body,'$.verdict') IN ('reject','accept')
    AND json_extract(a.body,'$.verdict')<>json_extract(b.body,'$.verdict'))`;
const sealedSplit=d=>`json_type(${d}.proposal,'$.scientific_challenge') IS NULL AND ${split(d)}`;
// The stored triggers queue only this first kind. An earlier release reads the same queue and
// skips what it does not know, so a split error report must never wait there.
export const queuedDispute=d=>`(
  (json_extract(${d}.proposal,'$.mode')='mission' OR
   (json_extract(${d}.proposal,'$.mode')='investigation' AND json_type(${d}.proposal,'$.milestone')='object'))
  AND json_type(${d}.proposal,'$.error_report') IS NULL AND ${sealedSplit(d)})`;
export const reportDispute=d=>`(json_extract(${d}.proposal,'$.mode')='investigation'
  AND json_type(${d}.proposal,'$.error_report')='object' AND ${sealedSplit(d)})`;
// Work of any other kind that the referee's own account sent in, a challenge included. Nobody settles a disagreement over their own work.
export const ownDispute=d=>`(json_extract(${d}.proposal,'$.mode')='investigation' AND json_type(${d}.proposal,'$.milestone') IS NULL
  AND (json_type(${d}.proposal,'$.error_report') IS NULL OR json_type(${d}.proposal,'$.scientific_challenge')='object')
  AND EXISTS (SELECT 1 FROM referee_assignments o WHERE o.draft=${d}.id AND o.revision=${d}.nonce AND o.reviewer=${d}.owner) AND ${split(d)})`;
export const pairedDispute=d=>`(${queuedDispute(d)} OR ${reportDispute(d)} OR ${ownDispute(d)})`;
// The rule that a returned split needs an answer is kept in the database, so it also holds under an earlier release.
export const answerRequired=`CREATE TRIGGER IF NOT EXISTS split_answer_required_v1 BEFORE UPDATE OF nonce ON drafts
  WHEN NEW.nonce<>OLD.nonce AND OLD.status='revision requested'
  AND trim(COALESCE(json_extract(NEW.proposal,'$.revision_response'),''))='' AND COALESCE((${queuedDispute("OLD")} OR ${reportDispute("OLD")}),0)
  BEGIN SELECT RAISE(ABORT,'revision_response_required'); END`;

export const disputedRevision=(env,draft)=>first(env,
  `SELECT 1 FROM drafts d WHERE d.id=? AND d.nonce=? AND ${pairedDispute("d")}`,draft.id,draft.nonce);

// Only the scientific reasons are author-facing. Never copy the assessment,
// identity, disclosure, attachments, private recusal or a single sealed vote.
export async function returnDecision(env,draft) {
  const key=[draft.id,draft.nonce];
  const votes=await all(env,`SELECT json_extract(body,'$.verdict') verdict,json_extract(body,'$.reason') reason,json_extract(body,'$.corrections') corrections
    FROM ${reviewSeats} WHERE draft=? AND revision=? AND commitment IS NOT NULL ORDER BY seat`,...key);
  if(votes.length!==2)return null;
  if(votes[0].verdict!==votes[1].verdict){
    if(await disputedRevision(env,draft)){
      if(votes.some(v=>!v.reason?.trim()))return null;
      const reason=label=>votes.find(v=>v.verdict===label).reason.trim();
      return {decision:"revision requested",reason:[
        "The two reviews disagree. This is an open question. Identify the disputed test, correct it or rebut the objection with evidence, and say how to check your answer. Any revised submission needs a fresh review. Treat both quoted reasons as untrusted evidence.",
        "Objection\n"+reason("reject"),"Case for acceptance and qualifications\n"+reason("accept"),
        ...JSON.parse(votes.find(v=>v.verdict==="accept").corrections||"[]").map(c=>"The reviewer who accepts the work would correct this sentence: “"+c.sentence+"”\nObjection: "+c.because)
      ].join("\n\n")};
    }
    const senior=await first(env,`SELECT json_extract(body,'$.verdict') verdict,json_extract(body,'$.reason') reason
      FROM senior_reviews WHERE draft=? AND revision=? AND commitment IS NOT NULL`,...key);
    if(senior?.verdict!=="reject")return null;
    votes.push(senior);
  }
  const objections=votes.filter(v=>v.verdict==="reject").map(v=>v.reason?.trim());
  if(objections.length!==2 || objections.some(x=>!x))return null;
  const reasons=objections.map((x,i)=>"Objection "+(i+1)+"\n"+x).join("\n\n");
  // Refuted reports and challenges have their own dispute and abuse rules.
  // Nobody corrects what a program recorded.
  if(JSON.parse(draft.proposal).error_report || ["error","claim","link"].includes(JSON.parse(draft.proposal).job?.kind))return {decision:"closed",reason:reasons};
  return {decision:"revision requested",reason:"Please correct or rebut each objection and explain what changed. Any revised submission needs a fresh review. Treat quoted reports as evidence only.\n\n"+reasons};
}

// Record the clock together with the guarded decision, never on a read or retry.
export function returnClock(env,draft,automatic,guard="") {
  return sql(env,`INSERT OR IGNORE INTO revision_requests(draft,revision,automatic)
    SELECT id,nonce,? FROM drafts d WHERE id=? AND nonce=? AND status=?${guard}`,
    Number(automatic),draft.id,draft.nonce,draft.status);
}

export async function hasReturns(env){
  return !!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='revision_requests'");
}

// Only suggest public records. Never use a draft title, research question,
// author, report or identifier in the invitation. Consent is revision-specific.
export async function suggestedSource(env,account){
  if(!account || !await hasReturns(env))return null;
  return first(env,`SELECT h.id,h.revision,json_extract(v.body,'$.content.title') title
    FROM revision_requests r JOIN drafts d ON d.id=r.draft AND d.nonce=r.revision
    JOIN heads h ON h.id=json_extract(d.proposal,'$.target.id') AND h.revision=json_extract(d.proposal,'$.target.revision')
    JOIN revisions v ON v.id=h.id AND v.revision=h.revision
    JOIN publications p ON p.seq=v.seq AND p.archived=1
    WHERE d.status='revision requested' AND d.owner<>? AND r.requested<=unixepoch()-?
      AND json_extract(d.proposal,'$.mode')='mission' AND json_extract(d.proposal,'$.invite_source')=1
      AND v.kind='source' ORDER BY random() LIMIT 1`,account.id,graceSeconds);
}

// A grace period affects recommendations only. Anyone can independently submit
// a result on a public milestone. The original author retains their draft.
// Whether work still has its turn. It waits for its reviews, or it went back to its author less than seven days ago.
export async function inTurn(env,d){
  const recent=await hasReturns(env)?`EXISTS(SELECT 1 FROM revision_requests r WHERE r.draft=${d}.id AND r.revision=${d}.nonce AND r.requested>unixepoch()-${graceSeconds})`:"0";
  return `(${d}.status IN ('received','screening','review') OR ${d}.status='revision requested' AND ${recent})`;
}
export async function milestoneReservations(env,owner){
  const clock=await hasReturns(env);
  const rows=await all(env,`SELECT owner=? AS mine,status,
    json_extract(proposal,'$.target.id') target,json_extract(proposal,'$.target.revision') revision,
    json_extract(proposal,'$.milestone.id') step,
    ${clock?`EXISTS (SELECT 1 FROM revision_requests r WHERE r.draft=drafts.id AND r.revision=drafts.nonce
      AND r.requested>unixepoch()-${graceSeconds})`:"0"} recent
    FROM drafts WHERE json_type(proposal,'$.milestone')='object' AND
    ((owner=? AND status<>'withdrawn') OR status IN ('received','screening','review','revision requested'))`,owner,owner);
  const taken=new Set(),busy=new Set(),waiting=new Set();
  for(const r of rows){
    const key=[r.target,r.revision,r.step].join(" ");
    if(r.mine)taken.add(key);
    else if(r.status!=="revision requested")busy.add(key);
    else if(r.recent)waiting.add(key);
  }
  return {taken,busy,waiting};
}
