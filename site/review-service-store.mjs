import {plantScore} from "./plant-score.mjs";
import {plantAccount,all,canonical,first,insist,make,pin,sha,sql} from "./record.mjs";
import {identityMode} from "./contribution-certificates.mjs";
import {publish} from "./publication.mjs";
import {broadField} from "./referee-fields.mjs";
import {judgedControl} from "./review-controls.mjs";

const queue=(table,unit)=>`CREATE TABLE IF NOT EXISTS ${table}(
  commitment TEXT PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  reviewer TEXT NOT NULL REFERENCES desk_accounts(id), field TEXT NOT NULL, mode TEXT NOT NULL,
  ${unit} TEXT NOT NULL, source TEXT NOT NULL, granted_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'sealed',
  publication TEXT REFERENCES publications(id))`;
// All identifiers here are fixed by the application. Submitted data is always bound.
export const readingStore={assignment:"referee_assignments",seat:"r.seat",table:"reading_review_credits",unit:"paper",unique:"reading_review_per_paper",pending:"pending_reading_reviews",
  match:"COALESCE(json_extract(r.body,'$.claim_test.sha256'),json_extract(r.body,'$.reading_gap_test.sha256'))",
  already:"paper_already_credited"};
export const errorStore={assignment:"referee_assignments",seat:"r.seat",table:"error_review_credits",unit:"report",unique:"error_review_per_report",pending:"pending_error_reviews",
  match:"json_extract(r.body,'$.error_test.sha256')",already:"report_already_credited"};
export const codeStore={assignment:"referee_assignments",seat:"r.seat",table:"calculation_review_credits",unit:"program_subject",unique:"code_review_per_program",pending:"pending_code_reviews",
  match:"json_extract(r.body,'$.code_review_test.subject')",already:"program_already_credited"};
export const missionStore={assignment:"referee_assignments",seat:"r.seat",table:"mission_review_credits",unit:"subject",unique:"mission_review_per_subject",pending:"pending_mission_reviews",
  match:"json_extract(r.body,'$.mission_review_test.subject')",already:"mission_assessment_already_credited"};
export const seniorStore={table:"senior_review_credits",assignment:"senior_reviews",seat:"NULL",unit:"disagreement",
  unique:"senior_service_per_split",pending:"pending_senior_services",match:"r.revision",already:"split_already_credited"};
export async function prepareServiceCredits(env,{table,unit,unique,pending}){
  await sql(env,queue(table,unit)).run();
  await env.DB.batch([
    sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS ${unique} ON ${table}(reviewer,${unit}) WHERE state='published'`),
    sql(env,`CREATE INDEX IF NOT EXISTS ${pending} ON ${table}(state,granted_at)`)]);
}
export function accrueService(env,{table,unit,match,assignment},draft,reviewer,source,commitment,key,fingerprint){
  const mode=identityMode(env);
  if(!mode)return [];
  // The credit is for the broad field the referee is appointed in.
  source={...source,field:broadField(source.field)};
  return [sql(env,`INSERT OR IGNORE INTO ${table}(commitment,draft,revision,reviewer,field,mode,${unit},source,granted_at)
    SELECT r.commitment,r.draft,r.revision,r.reviewer,f.field,f.mode,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    FROM ${assignment} r JOIN drafts d ON d.id=r.draft AND d.owner<>r.reviewer
    JOIN desk_accounts a ON a.id=r.reviewer AND a.role IN ('contributor','reviewer') AND a.disabled=0
    JOIN referee_identity i ON i.account=r.reviewer AND i.mode=? AND i.verified_at<=r.assigned_at
    JOIN reviewer_fields f ON f.reviewer=r.reviewer AND f.mode=i.mode AND f.field=? AND f.appointed_at<=r.assigned_at
    WHERE r.draft=? AND r.revision=? AND r.reviewer=? AND r.commitment=?
    AND ${match}=?
    AND json_extract(r.body,'$.basis') IN ('independent_person','second_model')`,
    key,canonical(source),mode,source.field,draft.id,draft.nonce,reviewer,commitment,fingerprint)];
}

const eligible=(table,assignment)=>`FROM ${table} c JOIN ${assignment} r ON r.commitment=c.commitment
  JOIN drafts d ON d.id=c.draft
  LEFT JOIN review_controls plant ON plant.owner=d.owner AND plant.revision=c.revision
  WHERE c.state='sealed' AND (d.nonce<>c.revision OR d.status IN ('accepted','closed','withdrawn','revision requested')
    OR (SELECT COUNT(commitment) FROM referee_assignments peers WHERE peers.draft=c.draft AND peers.revision=c.revision)=2)`;
const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};

export async function publishServiceCredits(env,{table,unit,already,assignment,seat},draft,check,build){
  if(!identityMode(env) || !await first(env,"SELECT 1 FROM sqlite_master WHERE name=?",table))return;
  const rows=await all(env,`SELECT c.*,${seat} AS seat,r.body,r.salt,plant.owner AS control_owner,CASE WHEN plant.owner IS NOT NULL THEN ${judgedControl("r","plant")} END AS control_correct `+eligible(table,assignment)+(draft?" AND c.draft=?":"")+" ORDER BY c.granted_at,c.commitment LIMIT 16",...(draft?[draft]:[]));
  for(const row of rows){
    const assessment=JSON.parse(row.body), src=JSON.parse(row.source);
    check(src,assessment);
    insist(await sha(canonical([row.draft,row.revision,row.salt,assessment]))===row.commitment,"Private referee seal differs",503);
    const prior=await first(env,`SELECT 1 FROM ${table} WHERE reviewer=? AND ${unit}=? AND state='published'`,row.reviewer,row[unit]);
    if(row.control_owner===plantAccount){
      const fault=await first(env,"SELECT kind,mark,sentence,because FROM planted_faults WHERE draft=? AND revision=?",row.draft,row.revision);
      row.control_correct=fault ? plantScore(assessment,fault) : -1;
    }
    const blocked=row.control_correct===-1 ? "unresolved_control" : row.control_correct===0 ? "missed_control" : prior ? already : null;
    if(blocked){
      await sql(env,`UPDATE ${table} SET state=? WHERE commitment=? AND state='sealed'`,blocked,row.commitment).run();
      continue;
    }
    const {content,contribution}=await build(row,assessment,src);
    const record=await make("investigation","urn:xeroth-atlas:investigation:"+crypto.randomUUID(),content);
    await publish(env,[{r:record,base:null,status}],[],contribution,p=>[
      sql(env,`UPDATE ${table} SET state='published',publication=? WHERE commitment=? AND state='sealed'`,p,row.commitment),
      sql(env,`INSERT INTO contribution_certificates(contribution,account,draft,draft_revision,record,revision,publication,field,mode)
        VALUES(?,(SELECT reviewer FROM ${table} WHERE commitment=? AND publication=?),?,?,?,?,?,?,?)`,
        contribution,row.commitment,p,row.draft,row.commitment,record.id,record.revision,p,row.field,row.mode)
    ],contribution);
  }
}


export async function sealedServiceManifest(row,record,pack,service,role,relations){
  const c=record.content;
  insist(service.task_type===pack.task_type && service.pack_sha256===await sha(canonical(pack)) &&
    service.assessment===row.draft_revision && c.field===service.field && c.created_at===service.submitted_at &&
    c.provenance.snapshot===service.assessment && c.authors.length===1 && c.authors[0].role===role &&
    !c.sources.length && !c.artifacts.length && !c.supersedes.length && canonical(c.relations)===canonical(relations) &&
    await sha(canonical([pack.version,service.assessment]))===row.contribution,"Referee receipt differs from its sealed service",503);
  const manifest={schema:pack.version,publication:row.publication,contribution:row.contribution,
    result:pin(record),service,proofs:[],claim_sha256:await sha(c.body)};
  const bytes=canonical(manifest);
  return {manifest,bytes,digest:await sha(bytes),proofAwardOnHold:false};
}
