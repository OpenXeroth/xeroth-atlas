import {queueDecision} from "./science-decision.mjs";
import {formalTargets} from "./formal-statement.mjs";
import {proofSearch,checkSearch,existingNativeProof} from "./existing-proof.mjs";
import {EXAMPLE,automaticProof,blindText,exampleFiles} from "./lean-statement.mjs";
import {blindContributorPack} from "./blind-contributor.mjs";
import {buildId,checkedExample,checkedReading} from "./statement-checks.mjs";
import {comparatorFor,passed,receiptOf} from "./mission-theorem.mjs";
import {all,canonical,first,hex,insist,sha,sql} from "./record.mjs";

const table = `CREATE TABLE IF NOT EXISTS mission_proof_openings(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,body TEXT NOT NULL,digest TEXT NOT NULL,
  PRIMARY KEY(draft,revision))`;

async function targets(proposal) {
  const expected = new Map();
  for (const {id,formal_challenge} of formalTargets(proposal))
    if (formal_challenge) expected.set(id, {...await comparatorFor(formal_challenge),fixed:formal_challenge});
  return expected;
}

// The checker runs and reads the texts that are made here, and nothing else reaches it: no control labels, researcher
// identities, paper passages or private referee opinions.
const testTexts=({source,profile,example})=>({automatic:automaticProof(source,profile),example:{theorem:EXAMPLE,...exampleFiles(source,example)},blind:blindText(source)});
export async function proofOpeningQueue(env, after=0) {
  insist(Number.isSafeInteger(after) && after>=0,"Invalid preflight cursor",400);
  await sql(env,table).run();
  const rows=await all(env,`SELECT d.rowid AS cursor,d.id,d.nonce,d.proposal FROM drafts d
    LEFT JOIN mission_proof_openings o ON o.draft=d.id AND o.revision=d.nonce
    WHERE d.rowid>? AND d.status IN ('received','review','screening') AND o.draft IS NULL
    AND (json_type(d.proposal,'$.formal_statement.target.formal_challenge')='object' OR
      (json_extract(d.proposal,'$.mode')='mission' AND EXISTS(SELECT 1 FROM json_each(d.proposal,'$.milestones') m WHERE json_type(m.value,'$.formal_challenge')='object')))
    ORDER BY d.rowid LIMIT 17`,after);
  // A statement sent in before statements had examples can't be tested.
  const items=rows.slice(0,16).map(row=>({id:row.id,nonce:row.nonce,statements:formalTargets(JSON.parse(row.proposal)).filter(m=>m.formal_challenge)}))
    .filter(i=>i.statements.every(m=>m.formal_challenge.example))
    .map(i=>({...i,statements:i.statements.map(({id,formal_challenge:f})=>({id,formal_challenge:f,texts:testTexts(f)}))}));
  return {items,reading_instructions:await blindContributorPack(),next:rows.length>16?rows[15].cursor:null};
}

export async function receiveOpening(env,data) {
  insist(typeof data.draft==="string" && hex(data.revision) && Array.isArray(data.results),"Invalid mission revision or preflight");
  const draft=await first(env,"SELECT nonce,proposal FROM drafts WHERE id=?",data.draft);
  insist(draft && draft.nonce===data.revision,"The mission revision changed",409);
  const expected=await targets(JSON.parse(draft.proposal));
  insist(expected.size && data.results.length===expected.size,"Provide all fixed milestone target checks",409);
  await sql(env,table).run();
  const checks=[];
  for (const row of data.results) {
    const target=expected.get(row.milestone);
    insist(target && row.theorem===target.theorem && row.toolchain_image===target.toolchain_image &&
      row.challenge_sha256===target.challenge_sha256,"Preflight target differs from the proposed statement",409);
    expected.delete(row.milestone);
    insist(["closed","closure_unestablished","unsupported_statement"].includes(row.status),"Invalid preflight status",409);
    insist(buildId.test(row.build) && hex(row.result_sha256) && hex(row.candidate_sha256),"Missing preflight execution receipt",409);
    const check={milestone:row.milestone,theorem:row.theorem,challenge_sha256:row.challenge_sha256,
      toolchain_image:row.toolchain_image,status:row.status,build:row.build,result_sha256:row.result_sha256,candidate_sha256:row.candidate_sha256};
    // What Lean said about a statement that it could not read is for the author.
    if (row.status==="unsupported_statement") Object.assign(check,{reason:"challenge_not_elaborated",detail:String(row.detail||"").slice(-1500)});
    if (row.status==="closure_unestablished") {
      insist(hex(row.challenge_export_sha256) && (!target.challenge_export_sha256 || row.challenge_export_sha256===target.challenge_export_sha256),
        "A successful export of the exact Lean declaration is required",409);
      check.challenge_export_sha256=row.challenge_export_sha256;
      insist(row.candidate_sha256===await sha(automaticProof(target.fixed.source,target.fixed.profile)),"The checker tried another proof than Atlas's own",409);
      check.worked_instance=await checkedExample(row.worked_instance,target.fixed);
      check.blind_readback=await checkedReading(row.blind_readback,target.fixed.source);
      if (check.worked_instance.status==="verified") check.prior_search=await proofSearch(env,check,target.fixed.search_names);
    }
    if (row.status==="closed") {
      insist(passed(row.receipt,target) && typeof row.source==="string" && row.source.length<=20000 && await sha(row.source)===row.candidate_sha256 &&
        row.receipt.solution_sha256===row.candidate_sha256,"Automatic proof does not match the fixed target",409);
      Object.assign(check,{source:row.source,receipt:receiptOf(row.receipt)});
    }
    checks.push(check);
  }
  checks.sort((a,b)=>a.milestone.localeCompare(b.milestone));
  const body=canonical(checks),digest=await sha(body);
  await sql(env,`INSERT INTO mission_proof_openings SELECT id,nonce,?,? FROM drafts
    WHERE id=? AND nonce=? AND status IN ('received','review','screening') ON CONFLICT DO NOTHING`,body,digest,data.draft,data.revision).run();
  const stored=await first(env,"SELECT digest FROM mission_proof_openings WHERE draft=? AND revision=?",data.draft,data.revision);
  insist(stored?.digest===digest,"The preflight changed or the mission has closed",409);
  // A statement that fails its tests goes straight back. Nobody could accept it.
  if (checks.some(statementFault)) await queueDecision(env,data.draft,data.revision,"untestable");
  return {digest};
}

// Why a statement can't be opened for proof, in words for its author, or null.
export function statementFault(check) {
  const e=check.worked_instance;
  return check.status==="closed" ? "Standard automation already proves "+check.theorem+". The statement is trivial, or easier than the claim it stands for." :
    check.status==="unsupported_statement" ? "Lean could not read the statement "+check.theorem+"."+(check.detail?"\n"+check.detail:"") :
    e?.status==="unverified" ? "The worked example does not prove that every assumption of "+check.theorem+" can hold at once."+(e.detail?"\n"+e.detail:"") :
    check.blind_readback?.status==="unusable_response" ? "A reader who saw only the Lean could not say what "+check.theorem+" states. Shorten it, or use the library's own definitions." : null;
}
// How far the tests of a submission's Lean statements are, for its author. The blind reading itself is left to the reviewers.
export async function statementTests(env,{id,nonce,status},stated) {
  await sql(env,table).run();
  const row=await first(env,"SELECT body FROM mission_proof_openings WHERE draft=? AND revision=?",id,nonce);
  if(!row && (!["received","review","screening"].includes(status) || stated.some(m=>!m.formal_challenge.example)))return {status:"not tested",detail:"Atlas did not test this revision."};
  if(!row)return {status:"waiting",detail:"Atlas compiles the statement and its example, tries standard automation on it, and has a model read it without the claim. No result has arrived yet. Reviewers start when all of these have passed."};
  const faults=JSON.parse(row.body).map(statementFault).filter(Boolean);
  return faults.length ? {status:"failed",detail:faults.join("\n\n")} : {status:"passed",detail:"Lean reads the statement, the example shows that its assumptions can hold at once, standard automation does not prove it, and a reader could say what it states."+(["received","review","screening"].includes(status)?" Reviewers now compare it with the claim.":"")};
}
export async function openingFaults(env,draft) {
  const row=await first(env,"SELECT body FROM mission_proof_openings WHERE draft=? AND revision=?",draft.id,draft.nonce);
  return JSON.parse(row.body).map(statementFault).filter(Boolean).join("\n\n");
}
export async function openingForAcceptance(env,draft,proposal) {
  const expected=await targets(proposal);
  if (!expected.size) return null;
  await sql(env,table).run();
  const row=await first(env,"SELECT body,digest FROM mission_proof_openings WHERE draft=? AND revision=?",draft.id,draft.nonce);
  insist(row && await sha(row.body)===row.digest,"The fixed theorem awaits its prepublication automation check",409);
  const checks=JSON.parse(row.body);
  for (const check of checks) {
    const fault=statementFault(check);
    insist(!fault,fault,409);
    insist(check.worked_instance && check.blind_readback && check.prior_search,"The statement was tested by an earlier version of the checker. Send it again as a new revision.",409);
    checkSearch(check.prior_search);
    insist(!await existingNativeProof(env,check),"Another researcher has since published a proof of this target. Link the accepted decision.",409);
  }
  return {sha256:row.digest,checks};
}
