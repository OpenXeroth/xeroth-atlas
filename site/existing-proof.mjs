import {currentFormalSearch} from "./api.mjs";
import {first,insist} from "./record.mjs";

// Reviewed proofs are immutable. Search all their revisions, including an older mission
// revision with a different theorem name but the identical anonymous proposition.
export async function existingNativeProof(env,check){
  const declaration=check.blind_readback?.declaration_sha256??null;
  return first(env,`SELECT r.id,r.revision FROM revisions r
    JOIN json_each(r.body,'$.content.referee_round.kernel_replay.checks') proof
    WHERE r.kind='review_decision' AND json_extract(r.body,'$.content.referee_round.verdict')='accept'
    AND (json_extract(proof.value,'$.challenge_sha256')=? OR EXISTS(
      SELECT 1 FROM revisions m, json_each(m.body,'$.content.referee_round.proof_opening.checks') opening
      WHERE m.kind='review_decision' AND json_extract(m.body,'$.content.target.id')=
        json_extract(r.body,'$.content.referee_round.kernel_replay.target.id')
      AND json_extract(m.body,'$.content.target.revision')=json_extract(r.body,'$.content.referee_round.kernel_replay.target.revision')
      AND json_extract(opening.value,'$.milestone')=json_extract(r.body,'$.content.referee_round.kernel_replay.milestone')
      AND json_extract(opening.value,'$.blind_readback.declaration_sha256')=?))
    ORDER BY r.seq,r.id LIMIT 1`,check.challenge_sha256,declaration);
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
    insist(/^[0-9a-f]{40}$/.test(reply.snapshot) && (!snapshot || snapshot===reply.snapshot) &&
      Array.isArray(reply.results) && reply.results.length<=30,"The Formalpedia export changed or is unavailable",503);
    snapshot=reply.snapshot;
    results.push({query,more:reply.more,matches:reply.results.map(({id,name,status,environment})=>({id,name,status,environment}))});
  }
  const native=await existingNativeProof(env,check);
  return {protocol:"atlas.prior-proof-search/1",snapshot,results,native_proof:native?{id:native.id,revision:native.revision}:null};
}

export function checkSearch(search){
  insist(search && !search.native_proof,"Atlas already has a checked proof of this fixed statement. Link the earlier decision.",409);
  insist(!search.results.some(r=>r.more),"Narrow the proposed theorem search. Referees must be able to inspect all returned candidates.",409);
}
