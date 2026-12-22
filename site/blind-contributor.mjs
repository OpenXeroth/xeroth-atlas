import {modelReport} from "./ai-disclosure.mjs";
import pack from "../schemas/blind-contributor-pack-v1.json" with {type:"json"};
import {all,canonical,first,insist,now,sha,sql,words} from "./record.mjs";
import {independentReview} from "./review-independence.mjs";

const table=`CREATE TABLE IF NOT EXISTS blind_contributor_readings(
 token TEXT PRIMARY KEY, reader TEXT NOT NULL REFERENCES desk_accounts(id), draft TEXT NOT NULL REFERENCES drafts(id),
 revision TEXT NOT NULL, milestone TEXT NOT NULL, declaration TEXT NOT NULL, declaration_sha TEXT NOT NULL,
 opened TEXT NOT NULL, returned TEXT, submitted TEXT, report TEXT, digest TEXT UNIQUE, publication TEXT REFERENCES publications(id),
 UNIQUE(reader,declaration_sha), CHECK((report IS NULL)=(submitted IS NULL) AND (report IS NULL)=(digest IS NULL)))`;
export const blindContributorPack=async()=>({body:pack,sha256:await sha(canonical(pack))});
async function prepare(env){
 await sql(env,table).run();
 await sql(env,"CREATE UNIQUE INDEX IF NOT EXISTS one_open_blind_reading ON blind_contributor_readings(reader) WHERE submitted IS NULL AND returned IS NULL").run();
}
function contributor(a){insist(a?.role==="contributor","Sign in with a contributor account for a blind reading",403);}
const active="d.nonce=b.revision AND d.status IN ('received','screening','review')";
export async function blindWork(env,a){
 contributor(a);await prepare(env);
 const b=await first(env,`SELECT b.token,b.declaration,b.declaration_sha FROM blind_contributor_readings b JOIN drafts d ON d.id=b.draft
  WHERE b.reader=? AND b.submitted IS NULL AND b.returned IS NULL AND ${active}`,a.id);
 return {pack:await blindContributorPack(),assignment:b||null};
}
export async function drawBlindWork(env,a){
 const current=await blindWork(env,a);if(current.assignment)return current;
 await sql(env,`UPDATE blind_contributor_readings AS b SET returned=? WHERE reader=? AND returned IS NULL AND submitted IS NULL
  AND NOT EXISTS(SELECT 1 FROM drafts d WHERE d.id=b.draft AND ${active})`,now(),a.id).run();
 if(!await first(env,"SELECT 1 FROM sqlite_master WHERE name='mission_proof_openings'"))return current;
 // Only a reviewed original claim has known authorship. The reader gets no target ID, original name,
 // passage, source, referee assignment, or automated translation from the private selector.
 await sql(env,`INSERT OR IGNORE INTO blind_contributor_readings(token,reader,draft,revision,milestone,declaration,declaration_sha,opened)
  SELECT ?,?,d.id,d.nonce,'claim',json_extract(c.value,'$.blind_readback.declaration'),
  json_extract(c.value,'$.blind_readback.declaration_sha256'),?
  FROM drafts d JOIN mission_proof_openings o ON o.draft=d.id AND o.revision=d.nonce, json_each(o.body) c
  WHERE d.status IN ('received','screening','review') AND d.owner<>? AND json_type(d.proposal,'$.formal_statement')='object'
  AND json_extract(c.value,'$.milestone')='claim' AND json_extract(c.value,'$.status')='closure_unestablished'
  AND json_type(c.value,'$.challenge_export_sha256')='text' AND json_extract(c.value,'$.worked_instance.status')='verified'
  AND json_extract(c.value,'$.blind_readback.status')='read'
  AND NOT EXISTS(SELECT 1 FROM drafts own WHERE own.owner=? AND
    (json_extract(own.proposal,'$.source')=json_extract(d.proposal,'$.source') OR own.publication IN
     (SELECT p.id FROM publications p JOIN revisions r ON r.seq=p.seq WHERE r.id=json_extract(d.proposal,'$.formal_statement.claim.id')
      AND r.revision=json_extract(d.proposal,'$.formal_statement.claim.revision'))))
  AND NOT EXISTS(SELECT 1 FROM referee_assignments a WHERE a.draft=d.id AND (a.reviewer=? OR a.commitment IS NOT NULL))
  AND NOT EXISTS(SELECT 1 FROM blind_contributor_readings b WHERE b.declaration_sha=json_extract(c.value,'$.blind_readback.declaration_sha256')
    AND (b.reader=? OR (b.draft=d.id AND b.revision=d.nonce AND b.report IS NOT NULL)))
  ORDER BY d.rowid LIMIT 1`,crypto.randomUUID(),a.id,now(),a.id,a.id,a.id,a.id).run();
 return blindWork(env,a);
}
export async function submitBlindReading(env,a,form){
 contributor(a);await prepare(env);
 const b=await first(env,`SELECT b.*,d.proposal FROM blind_contributor_readings b JOIN drafts d ON d.id=b.draft
  WHERE token=? AND reader=? AND returned IS NULL AND (${active} OR b.submitted IS NOT NULL)`,form.token,a.id);
 insist(b,"This blind assignment is unavailable",409);
 if(form.return==="yes"){
  insist(!b.report,"This reading was already submitted",409);
  await sql(env,"UPDATE blind_contributor_readings SET returned=? WHERE token=? AND report IS NULL",now(),b.token).run();
  return {returned:true};
 }
 insist(form.licence==="yes","Confirm publication of the reading under CC BY 4.0",409);
 insist(form.unseen==="yes" && form.declaration_sha===b.declaration_sha,"Confirm you have not seen the source and use the assigned declaration",409);
 const independence=independentReview(JSON.parse(b.proposal),form);
 const reported_ai=modelReport(form.reviewer_models,form.effort,"reviewer_models");
 const report={...(reported_ai?{reported_ai}:{}),declaration_sha256:b.declaration_sha,reading:words(form.reading,"plain-English reading",2400),
  assumptions:words(form.assumptions,"domains and assumptions",2400),conclusion:words(form.conclusion,"conclusion",2400),
  limits:words(form.limits,"limits",2400),basis:independence.basis,models:independence.reviewer_models};
 const body=canonical(report),digest=await sha(body);
 await sql(env,`UPDATE OR IGNORE blind_contributor_readings AS b SET submitted=?,report=?,digest=? WHERE token=? AND reader=? AND returned IS NULL AND report IS NULL
  AND EXISTS(SELECT 1 FROM drafts d WHERE d.id=b.draft AND ${active})
  AND NOT EXISTS(SELECT 1 FROM referee_assignments a WHERE a.draft=b.draft AND a.revision=b.revision AND a.commitment IS NOT NULL)`,
  now(),body,digest,b.token,a.id).run();
 const stored=await first(env,"SELECT digest FROM blind_contributor_readings WHERE token=? AND reader=?",b.token,a.id);
 insist(stored?.digest===digest,"The reading changed or a referee has already sealed a comparison",409);
 return {digest};
}
export async function contributedReadings(env,draft,revision){
 if(!await first(env,"SELECT 1 FROM sqlite_master WHERE name='blind_contributor_readings'"))return [];
 return (await all(env,"SELECT declaration_sha,digest,report FROM blind_contributor_readings WHERE draft=? AND revision=? AND submitted IS NOT NULL ORDER BY submitted,token",draft,revision)).map(r=>({digest:r.digest,report:JSON.parse(r.report)}));
}

export async function selectedBlindReading(env,draft,reader,digest,check){
 if(!digest)return null;
 const b=await first(env,`SELECT reader,report,digest,declaration_sha FROM blind_contributor_readings WHERE draft=? AND revision=? AND digest=?`,draft.id,draft.nonce,digest);
 insist(b && b.reader!==reader && b.declaration_sha===check?.blind_readback?.declaration_sha256 && await sha(b.report)===digest,
  "Select a submitted blind reading of this exact declaration",409);
 return digest;
}
