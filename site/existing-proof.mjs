import {currentFormalSearch} from "./api.mjs";
import {first,insist,sql} from "./record.mjs";

// Reviewed proofs are immutable. Search all their revisions, including an older mission
// revision with a different theorem name but the identical anonymous proposition.
export async function existingNativeProof(env,check){
  // This disposable index can be rebuilt from the immutable scientific history after recovery.
  // Cursor advancement and both insertions share one transaction.
  const later=`r.seq>(SELECT seq FROM proof_index_cursor WHERE singleton=1)
    AND r.kind='review_decision' AND json_extract(r.body,'$.content.referee_round.verdict')='accept'`;
  await env.DB.batch([
    sql(env,"CREATE TABLE IF NOT EXISTS proof_target_keys(key TEXT NOT NULL, id TEXT NOT NULL, revision TEXT NOT NULL,seq INTEGER NOT NULL,PRIMARY KEY(key,id,revision))"),
    sql(env,"CREATE TABLE IF NOT EXISTS proof_index_cursor(singleton INTEGER PRIMARY KEY,seq INTEGER NOT NULL)"),
    sql(env,"INSERT OR IGNORE INTO proof_index_cursor VALUES(1,0)"),
    sql(env,`INSERT OR IGNORE INTO proof_target_keys
      SELECT 'target:'||json_extract(p.value,'$.challenge_sha256'),r.id,r.revision,r.seq FROM revisions r
      JOIN json_each(r.body,'$.content.referee_round.kernel_replay.checks') p
      WHERE ${later} AND json_extract(p.value,'$.challenge_sha256') IS NOT NULL`),
    sql(env,`INSERT OR IGNORE INTO proof_target_keys
      SELECT 'declaration:'||json_extract(c.value,'$.blind_readback.declaration_sha256'),r.id,r.revision,r.seq
      FROM revisions r JOIN revisions q ON q.id=json_extract(r.body,'$.content.referee_round.kernel_replay.target.id')
      AND q.revision=json_extract(r.body,'$.content.referee_round.kernel_replay.target.revision')
      JOIN revisions m ON m.seq=q.seq AND m.kind='review_decision' AND json_extract(m.body,'$.content.target.id')=q.id
      AND json_extract(m.body,'$.content.target.revision')=q.revision JOIN json_each(m.body,'$.content.referee_round.proof_opening.checks') c
      WHERE ${later} AND json_extract(c.value,'$.milestone')=json_extract(r.body,'$.content.referee_round.kernel_replay.milestone')
        AND json_extract(c.value,'$.blind_readback.declaration_sha256') IS NOT NULL`),
    sql(env,"UPDATE proof_index_cursor SET seq=COALESCE((SELECT MAX(seq) FROM revisions),0) WHERE singleton=1"),
  ]);
  return first(env,`SELECT id,revision FROM proof_target_keys WHERE key IN (?,?) ORDER BY seq,id LIMIT 1`,
    "target:"+check.challenge_sha256,"declaration:"+(check.blind_readback?.declaration_sha256||""));
}

async function formalLookup(env,q){
  const params=new URLSearchParams({q});
  if (!env.PREVIEW_KEY) return currentFormalSearch(env,params);
  // Every private installation reads the same public catalogue. It sends just a lookup
  // term and never forwards the private account, proposal or review credentials.
  const response=await fetch("https://atlas.xeroth.ai/api/v1/library/current?"+params,{headers:{"User-Agent":"Atlas prior proof lookup"}});
  insist(response.ok,"The public Formalpedia index is unavailable",503);
  return response.json();
}

export async function proofSearch(env,check,extra=[],lookup=formalLookup){
  const queries=[...new Set([check.theorem,check.theorem.split(".").at(-1),...extra])];
  const results=[];
  let snapshot;
  for(const query of queries){
    const reply=await lookup(env,query);
    insist(reply.index_current!==false,"The newest observed export is still indexing. Retry this prior-proof check once indexing completes.",503);
    insist(/^[0-9a-f]{40}$/.test(reply.snapshot) && (!snapshot || snapshot===reply.snapshot) &&
      Array.isArray(reply.results) && reply.results.length<=30,"The Formalpedia export changed or is unavailable",503);
    snapshot=reply.snapshot;
    const exact=query===check.theorem || query===check.theorem.split(".").at(-1);
    const matches=exact ? reply.results.filter(m=>m.name===query) : reply.results;
    // Exact names sort before every longer prefix. Extra prefix results do not truncate exact matches.
    results.push({query,mode:exact?"exact":"prefix",more:reply.more && (!exact || matches.length===reply.results.length),matches:matches.map(({id,name,status,environment})=>({id,name,status,environment}))});
  }
  const native=await existingNativeProof(env,check);
  return {protocol:"atlas.prior-proof-search/1",snapshot,results,native_proof:native?{id:native.id,revision:native.revision}:null};
}

export function checkSearch(search){
  insist(search && !search.native_proof,"Atlas already has a checked proof of this fixed statement. Link the earlier decision.",409);
  insist(!search.results.some(r=>r.more),"Narrow the proposed theorem search. Referees must be able to inspect all returned candidates.",409);
}
