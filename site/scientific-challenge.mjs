import pack from "../schemas/accepted-challenge-pack-v1.json" with {type:"json"};
import {acceptanceOf} from "./acceptance.mjs";
import {canonical,insist,sha,sql,words} from "./record.mjs";

export const challengePack=async()=>({body:pack,sha256:await sha(canonical(pack))});

export const challengeSource=acceptanceOf;

export async function prepareChallenge(env,d,target,report){
  const earlier=await challengeSource(env,target);
  insist(earlier && earlier.manifest_sha256===d.challenged_acceptance,"Choose the accepted result and inspect its exact acceptance",409);
  const p=await challengePack();insist(d.challenge_pack===p.sha256,"Read the current challenge requirements",409);
  const claim={original:report.target,...earlier,error_sha256:report.sha256,consequence:words(d.challenge_consequence,"scientific consequence if upheld",3000),pack_sha256:p.sha256};
  return {...claim,sha256:await sha(canonical(claim))};
}

export function checkChallenge(spec,d){
  insist(d.challenge_sha256===spec.sha256,"Examine this exact challenge and original acceptance",409);
  return {sha256:spec.sha256,consequence:words(d.challenge_review,"independent finding about the consequence of the objection",2400)};
}

// The original contributor and all members of their decision panel must stand aside on the challenge.
const accepted=(draft,revision)=>`(${draft.replace(".id",".owner")}=a.id
    OR EXISTS(SELECT 1 FROM referee_assignments f WHERE f.draft=${draft} AND f.revision=${revision} AND f.reviewer=a.id AND f.commitment IS NOT NULL)
    OR EXISTS(SELECT 1 FROM senior_reviews s WHERE s.draft=${draft} AND s.revision=${revision} AND s.reviewer=a.id AND s.commitment IS NOT NULL))`;
export const independentChallengerReview=`NOT EXISTS(SELECT 1 FROM drafts o WHERE o.status='accepted' AND o.publication IS NOT NULL AND
  o.publication IN (json_extract(d.proposal,'$.scientific_challenge.publication'),json_extract(d.proposal,'$.replication.original_publication'),
    (SELECT c.publication FROM contribution_certificates c WHERE c.contribution IN (json_extract(d.proposal,'$.scientific_challenge.contribution'),json_extract(d.proposal,'$.replication.original_contribution'))))
  AND ${accepted("o.id","o.nonce")})`;

export async function upholdChallenge(env,spec,round,reports,seals){
  insist(reports.length===seals.length && reports.every(r=>r.challenge_test?.sha256===spec.sha256),"Every opinion must inspect the same archived challenge",409);
  round.challenge_reviews=reports.map((r,i)=>({commitment:seals[i],...r.challenge_test}));
  await sql(env,`CREATE TABLE IF NOT EXISTS upheld_scientific_challenges(source TEXT NOT NULL,revision TEXT NOT NULL,
    error TEXT PRIMARY KEY,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))`).run();
  return publication=>sql(env,"INSERT INTO upheld_scientific_challenges VALUES(?,?,?,?)",spec.original.id,spec.original.revision,spec.error_sha256,publication);
}
