import pack from "../schemas/formal-statement-pack-v1.json" with {type:"json"};
import {canonical,first,insist,sha,sql} from "./record.mjs";
import {fixedTheorem,workedValues} from "./mission-theorem.mjs";
import {sourceFidelity} from "./worked-instance.mjs";

export async function statementPack(){
  return {body:pack,sha256:await sha(canonical(pack))};
}
export function formalTargets(proposal){
  if(proposal.target_disproof)return [proposal.target_disproof.target];
  if(proposal.formal_statement)return [proposal.formal_statement.target];
  return proposal.mode==="mission" ? proposal.milestones||[] : [];
}
export async function formalStatement(form,fields,record){
  const claim=record.content.source_claim;
  insist(fields.mode==="investigation" && !fields.new_source && !form.milestone && claim && fields.source_passage_sha256===claim.receipt_sha256,
    "Choose the recorded paper claim and attach its exact original passage",409);
  const current=await statementPack();
  insist(current.sha256===form.statement_pack_sha256,"Use the current statement instructions",409);
  const formal=await fixedTheorem(form.lean_theorem,form.lean_source,"standard");
  formal.worked_values=workedValues(form.worked_values);
  const passage=await sourceFidelity(form.source_passage);
  insist(claim.paper===passage.paper && claim.quote===passage.quote && claim.offset===passage.offset,"The passage differs from the accepted claim",409);
  return {claim:fields.target,claim_sha256:claim.sha256,pack_sha256:current.sha256,
    target:{id:"claim",formal_challenge:formal,source_fidelity:passage}};
}
export async function acceptFormalStatement(env,statement,round){
  const checked=round.proof_opening?.checks;
  insist(round.fidelity_confirmed && round.prior_search_confirmed && checked?.length===1 &&
    checked[0].challenge_sha256===statement.target.formal_challenge.sha256 &&
    checked[0].worked_instance?.status==="verified" && checked[0].fidelity_sha256===statement.target.source_fidelity.sha256,
    "The fixed statement needs a passed fidelity assessment and a checked example",409);
  const subject=await sha(canonical([statement.claim_sha256,checked[0].blind_readback.declaration_sha256]));
  await sql(env,"CREATE TABLE IF NOT EXISTS accepted_formal_statements(subject TEXT PRIMARY KEY,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))").run();
  insist(!await first(env,"SELECT 1 FROM accepted_formal_statements WHERE subject=?",subject),"An equivalent statement of this claim was already accepted",409);
  return publication=>sql(env,"INSERT INTO accepted_formal_statements(subject,publication) VALUES(?,?)",subject,publication);
}
