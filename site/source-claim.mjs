import pack from "../schemas/source-claim-pack-v1.json" with {type:"json"};
import {all,canonical,first,insist,sha,sql,words} from "./record.mjs";
import {passageSources} from "./source-passage.mjs";
export async function sourceClaimPack(){
  return {body:pack,sha256:await sha(canonical(pack))};
}
export async function sourceClaim(env,form,fields){
  if(form.task_type!=="1")return null;
  insist(!form.milestone && fields.mode==="investigation","A source claim requires its own contribution",422);
  const receipt=fields.source_passage, paper=passageSources[receipt?.file_sha256]?.paper;
  insist(paper,"Attach an independently verified passage from the exact paper version",422);
  const current=await sourceClaimPack();
  insist(form.claim_pack_sha256===current.sha256,"Use the published claim task pack",409);
  const body={protocol:"atlas.source-claim/1",paper,statement:words(form.finding,"one complete claim",2000),
    conditions:words(form.claim_conditions,"conditions",2000),definitions:words(form.claim_definitions,"definitions",2000),
    units:words(form.claim_units,"units",500),regime:words(form.claim_regime,"regime of applicability",2000),
    file_sha256:receipt.file_sha256,offset:receipt.offset,quote:receipt.quote,receipt_sha256:fields.source_passage_sha256,pack_sha256:current.sha256};
  const existing=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='recorded_source_claims'");
  if(existing) insist(!await first(env,"SELECT 1 FROM recorded_source_claims WHERE identity=?",await claimIdentity(body)),
    "This claim and scope already have an accepted record",409);
  return {...body,sha256:await sha(canonical(body))};
}
function claimIdentity(claim){
  // Scope participates in identity. The same wording can specify different experimental conditions.
  return sha(canonical([claim.paper,...["statement","conditions","definitions","units","regime"].map(
    key=>claim[key].normalize("NFC").trim().replace(/\s+/gu," "))]));
}
export async function acceptSourceClaim(env,draft,claim,senior){
  const accepted=await first(env,`SELECT COUNT(*) AS n FROM referee_assignments
    WHERE draft=? AND revision=? AND commitment IS NOT NULL
      AND json_extract(body,'$.claim_test.sha256')=?`,draft.id,draft.nonce,claim.sha256);
  insist(accepted.n===2 && (!senior || JSON.parse(senior.body).claim_test?.sha256===claim.sha256),"Two sealed reviews must address this claim and search for earlier or split claims",409);
  const identity=await claimIdentity(claim);
  await sql(env,`CREATE TABLE IF NOT EXISTS recorded_source_claims(
    identity TEXT PRIMARY KEY,paper TEXT NOT NULL,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))`).run();
  await sql(env,"CREATE INDEX IF NOT EXISTS recorded_claims_by_paper ON recorded_source_claims(paper)").run();
  insist(!await first(env,"SELECT 1 FROM recorded_source_claims WHERE identity=?",identity),"This claim and scope already have an accepted record",409);
  return publication=>sql(env,"INSERT INTO recorded_source_claims(identity,paper,publication) VALUES(?,?,?)",identity,claim.paper,publication);
}

export async function listSourceClaims(env,params){
  const paper=params.get("paper");
  insist(typeof paper==="string" && Object.values(passageSources).some(s=>s.paper===paper),"Supply a registered paper version",422);
  const before=params.get("before");
  insist(before===null || /^[1-9][0-9]{0,13}$/.test(before),"Invalid publication cursor",422);
  const present=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='recorded_source_claims'");
  const rows=present ? await all(env,`SELECT r.id,r.revision,p.seq,
    json_extract(r.body,'$.content.source_claim') AS claim FROM recorded_source_claims c
    JOIN publications p ON p.id=c.publication JOIN revisions r ON r.seq=p.seq AND r.kind='investigation'
    WHERE c.paper=? AND json_extract(r.body,'$.content.source_claim.paper')=c.paper AND p.seq<?
    ORDER BY p.seq DESC LIMIT 41`,paper,before===null ? Number.MAX_SAFE_INTEGER : Number(before)) : [];
  const results=rows.slice(0,40).map(r=>({...r,claim:JSON.parse(r.claim)}));
  return {paper,results,next_before:rows.length>40 ? results.at(-1).seq : null};
}
