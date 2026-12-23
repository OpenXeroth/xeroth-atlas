import {reviewSeats} from "./paired-review.mjs";
import {prepareControls} from "./review-controls.mjs";
import {all,canonical,external,insist,sha,sql,words} from "./record.mjs";

export async function missionGaps(env,target){
  return all(env,`SELECT g.id,g.revision,g.title,json_extract(g.body,'$.content.milestone.id') AS milestone,
    json_extract(g.body,'$.content.gap.sha256') AS evidence
    FROM relations e JOIN revisions g ON g.id=e.id AND g.revision=e.revision
    WHERE e.target=? AND e.consumed=? AND e.type='explores' AND g.kind='investigation'
      AND json_extract(g.body,'$.content.gap.sha256') IS NOT NULL ORDER BY g.seq`,target.id,target.revision);
}

export async function resolutionFields(env,target,milestone,d){
  const prior=(await missionGaps(env,target)).find(g=>g.milestone===milestone.id);
  if (!prior){
    insist(!d.gap_outcome,"This milestone has no confirmed obstacle on its fixed revision",409);
    return null;
  }
  insist(["supplied","refuted"].includes(d.gap_outcome),"This milestone has a confirmed obstacle. State what changed or show that the original task was already possible.",409);
  const payload={protocol:"atlas.gap-resolution/1",gap:{id:prior.id,revision:prior.revision},original_sha256:prior.evidence,
    outcome:d.gap_outcome,explanation:words(d.gap_explanation,"how the completion addresses the recorded obstacle",3000),
    source:external(d.gap_evidence)};
  return {...payload,sha256:await sha(canonical(payload))};
}

export async function confirmResolution(env,draft,resolution,senior){
  const rows=await all(env,`SELECT commitment,json_extract(body,'$.resolution_test.sha256') AS digest
    FROM ${reviewSeats} WHERE draft=? AND revision=?`,draft.id,draft.nonce);
  insist(rows.length===2 && rows.every(r=>r.commitment && r.digest===resolution.sha256) &&
    (!senior || JSON.parse(senior.body).resolution_test?.sha256===resolution.sha256),
    "The resolution needs sealed tests of the same original evidence and completion",409);
  return {sha256:resolution.sha256,outcome:resolution.outcome,gap:resolution.gap};
}

export const partiesTable=`CREATE TABLE IF NOT EXISTS original_gap_parties(
  id TEXT NOT NULL,revision TEXT NOT NULL,account TEXT NOT NULL,role TEXT NOT NULL,
  PRIMARY KEY(id,revision,account,role))`;
const strikesTable=`CREATE TABLE IF NOT EXISTS gap_refutations(
  resolution TEXT NOT NULL REFERENCES publications(id),original TEXT NOT NULL,revision TEXT NOT NULL,
  account TEXT NOT NULL,role TEXT NOT NULL,PRIMARY KEY(resolution,account,role))`;

export async function retainParties(env,prior){
  await sql(env,partiesTable).run();
  const origin=`FROM revisions g JOIN publications p ON p.seq=g.seq JOIN drafts d ON d.publication=p.id
    WHERE g.id=? AND g.revision=? AND json_type(g.body,'$.content.gap')='object'`;
  const params=[prior.id,prior.revision];
  const writers=await all(env,"SELECT d.id,d.nonce,d.owner "+origin,...params);
  insist(writers.length===1,"Original private decisions cannot be found for this gap",409);
  const old=writers[0];
  await env.DB.batch([
    sql(env,"INSERT OR IGNORE INTO original_gap_parties VALUES(?,?,?,'contributor')",...params,old.owner),
    sql(env,`INSERT OR IGNORE INTO original_gap_parties
      SELECT ?,?,reviewer,CASE json_extract(body,'$.verdict') WHEN 'accept' THEN 'referee' ELSE 'dissent' END FROM referee_assignments WHERE draft=? AND revision=? AND commitment IS NOT NULL`,
      ...params,old.id,old.nonce),
    sql(env,`INSERT OR IGNORE INTO original_gap_parties
      SELECT ?,?,reviewer,CASE json_extract(body,'$.verdict') WHEN 'accept' THEN 'senior' ELSE 'dissent' END FROM senior_reviews WHERE draft=? AND revision=? AND commitment IS NOT NULL`,
      ...params,old.id,old.nonce)
  ]);
}

export async function refutationWrites(env,resolution){
  if(resolution?.outcome!=="refuted")return ()=>[];
  await retainParties(env,resolution.gap);
  await sql(env,strikesTable).run();
  await prepareControls(env);
  return publication=>[sql(env,`INSERT INTO gap_refutations(resolution,original,revision,account,role)
    SELECT ?,id,revision,account,role FROM original_gap_parties WHERE id=? AND revision=? AND role<>'dissent'`,
    publication,resolution.gap.id,resolution.gap.revision),
    sql(env,`INSERT INTO control_scores(reviewer,draft,revision,field,kind,expected,correct,commitment)
      SELECT f.account,old.id,old.nonce,json_extract(g.body,'$.content.field'),'gap_refutation','reject',0,
        COALESCE((SELECT commitment FROM referee_assignments a WHERE a.draft=old.id AND a.revision=old.nonce AND a.reviewer=f.account),
                 (SELECT commitment FROM senior_reviews a WHERE a.draft=old.id AND a.revision=old.nonce AND a.reviewer=f.account))
      FROM gap_refutations f JOIN revisions g ON g.id=f.original AND g.revision=f.revision
      JOIN publications p ON p.seq=g.seq JOIN drafts old ON old.publication=p.id
      WHERE f.resolution=? AND f.role IN ('referee','senior')`,publication),
    sql(env,`INSERT INTO review_holds(reviewer,field,since_score)
      SELECT s.reviewer,s.field,s.sequence FROM control_scores s JOIN gap_refutations f
        ON f.account=s.reviewer AND f.role IN ('referee','senior')
      JOIN drafts old ON old.id=s.draft AND old.nonce=s.revision JOIN publications p ON p.id=old.publication
      JOIN revisions g ON g.seq=p.seq AND g.id=f.original AND g.revision=f.revision
      WHERE f.resolution=? AND s.kind='gap_refutation'
        AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=s.reviewer AND h.field=s.field AND h.cleared_score IS NULL)`,publication)];
}
