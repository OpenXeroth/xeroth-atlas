import {all,canonical,first,insist,make,sha,sql} from "./record.mjs";
import {identityMode} from "./contribution-certificates.mjs";
import {publish} from "./publication.mjs";

const queue=(table,unit)=>`CREATE TABLE IF NOT EXISTS ${table}(
  commitment TEXT PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL,
  reviewer TEXT NOT NULL REFERENCES desk_accounts(id), field TEXT NOT NULL, mode TEXT NOT NULL,
  ${unit} TEXT NOT NULL, source TEXT NOT NULL, granted_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'sealed',
  publication TEXT REFERENCES publications(id))`;
// All identifiers here are fixed by the application. Submitted data is always bound.
export const readingStore={table:"reading_review_credits",unit:"paper",unique:"reading_review_per_paper",pending:"pending_reading_reviews",
  match:"COALESCE(json_extract(r.body,'$.claim_test.sha256'),json_extract(r.body,'$.reading_gap_test.sha256'))",
  already:"paper_already_credited"};
export const errorStore={table:"error_review_credits",unit:"report",unique:"error_review_per_report",pending:"pending_error_reviews",
  match:"json_extract(r.body,'$.error_test.sha256')",already:"report_already_credited"};
export async function prepareServiceCredits(env,{table,unit,unique,pending}){
  await env.DB.batch([sql(env,queue(table,unit)),
    sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS ${unique} ON ${table}(reviewer,${unit}) WHERE state='published'`),
    sql(env,`CREATE INDEX IF NOT EXISTS ${pending} ON ${table}(state,granted_at)`)]);
}
export function accrueService(env,{table,unit,match},draft,reviewer,source,commitment,key,fingerprint){
  const mode=identityMode(env);
  if(!mode)return [];
  return [sql(env,`INSERT OR IGNORE INTO ${table}(commitment,draft,revision,reviewer,field,mode,${unit},source,granted_at)
    SELECT r.commitment,r.draft,r.revision,r.reviewer,f.field,f.mode,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    FROM referee_assignments r JOIN drafts d ON d.id=r.draft AND d.owner<>r.reviewer
    JOIN desk_accounts a ON a.id=r.reviewer AND a.role='reviewer' AND a.disabled=0
    JOIN referee_identity i ON i.account=r.reviewer AND i.mode=? AND i.verified_at<=r.assigned_at
    JOIN reviewer_fields f ON f.reviewer=r.reviewer AND f.mode=i.mode AND f.field=? AND f.appointed_at<=r.assigned_at
    WHERE r.draft=? AND r.revision=? AND r.reviewer=? AND r.commitment=?
    AND ${match}=?
    AND json_extract(r.body,'$.basis') IN ('independent_person','second_model')`,
    key,canonical(source),mode,source.field,draft.id,draft.nonce,reviewer,commitment,fingerprint)];
}

const eligible=table=>`FROM ${table} c JOIN referee_assignments r ON r.commitment=c.commitment
  JOIN drafts d ON d.id=c.draft
  LEFT JOIN review_controls plant ON plant.owner=d.owner AND plant.revision=c.revision
  WHERE c.state='sealed' AND (d.nonce<>c.revision OR d.status IN ('accepted','closed','withdrawn','revision requested')
    OR (SELECT COUNT(commitment) FROM referee_assignments peers WHERE peers.draft=c.draft AND peers.revision=c.revision)=2)`;
const status={origin:"native_atlas",publication:"published_contribution",atlas_proof_check:"not_requested",source_correspondence:"not_reviewed",review:"unreviewed",novelty:"not_assessed"};

export async function publishServiceCredits(env,{table,unit,already},draft,check,build){
  if(!identityMode(env) || !await first(env,"SELECT 1 FROM sqlite_master WHERE name=?",table))return;
  const rows=await all(env,`SELECT c.*,r.seat,r.body,r.salt,plant.expected `+eligible(table)+(draft?" AND c.draft=?":"")+" ORDER BY c.granted_at,c.commitment LIMIT 16",...(draft?[draft]:[]));
  for(const row of rows){
    const assessment=JSON.parse(row.body), src=JSON.parse(row.source);
    check(src,assessment);
    insist(await sha(canonical([row.draft,row.revision,row.salt,assessment]))===row.commitment,"Private referee seal differs",503);
    const prior=await first(env,`SELECT 1 FROM ${table} WHERE reviewer=? AND ${unit}=? AND state='published'`,row.reviewer,row[unit]);
    const blocked=row.expected && row.expected!==assessment.verdict ? "missed_control" : prior ? already : null;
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

