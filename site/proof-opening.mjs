import {companions} from "./paired-review.mjs";
import {anonymousDeclaration} from "./anonymous-declaration.mjs";
import catalogueSources from "./.generated/lean-challenges.json" with {type:"json"};
import {assignmentsTable} from "./referee-round.mjs";
import {formalTargets} from "./formal-statement.mjs";
import {proofSearch,checkSearch,existingNativeProof} from "./existing-proof.mjs";
import {checkedWorked,checkedConclusion} from "./worked-instance.mjs";
import {checkedReadback} from "./blind-readback.mjs";
import { challengeOf } from "./proof-admission.mjs";
import { all, canonical, first, hex, insist, sha, sql } from "./record.mjs";

const table = `CREATE TABLE IF NOT EXISTS mission_proof_openings(
  draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,body TEXT NOT NULL,digest TEXT NOT NULL,
  PRIMARY KEY(draft,revision))`;

// A sealed comparison continues to point to its original opening digest.
const needsExport = `EXISTS (SELECT 1 FROM json_each(o.body) c
  WHERE json_extract(c.value,'$.status')='closure_unestablished'
    AND json_type(c.value,'$.challenge_export_sha256') IS NULL)`;
const needsConclusion = `EXISTS (SELECT 1 FROM json_each(o.body) c
  WHERE json_extract(c.value,'$.worked_instance.status')='verified'
    AND json_type(c.value,'$.worked_conclusion') IS NULL AND (
      json_type(d.proposal,'$.formal_statement.target.formal_challenge.worked_values')='array'
      OR json_type(d.proposal,'$.target_disproof.target.formal_challenge.worked_values')='array'
      OR EXISTS (SELECT 1 FROM json_each(d.proposal,'$.milestones') m
        WHERE json_extract(m.value,'$.id')=json_extract(c.value,'$.milestone')
        AND json_type(m.value,'$.formal_challenge.worked_values')='array')))`;
const noAssessment = `NOT EXISTS (SELECT 1 FROM referee_assignments a WHERE a.draft=d.id
  AND a.revision=d.nonce AND a.commitment IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM referee_companions c WHERE c.draft=d.id AND c.revision=d.nonce AND c.commitment IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM assessments a WHERE a.draft=d.id AND a.proposal_sha=d.nonce)`;

async function targets(proposal) {
  const expected = new Map();
  for (const milestone of formalTargets(proposal)) {
    const template = await challengeOf({content:{mission:{milestones:[milestone]}}}, {milestone});
    if (template) expected.set(milestone.id, template);
  }
  return expected;
}

// The proof runner only needs the immutable theorem and its numeric witness. Control
// labels, researcher identities, paper passages and private referee opinions stay in the desk.
export async function proofOpeningQueue(env, after=0) {
  insist(Number.isSafeInteger(after) && after>=0,"Invalid preflight cursor",400);
  await sql(env,table).run();
  await sql(env,assignmentsTable).run(); await sql(env,companions).run();
  const rows=await all(env,`SELECT d.rowid AS cursor,d.id,d.nonce,d.proposal FROM drafts d
    LEFT JOIN mission_proof_openings o ON o.draft=d.id AND o.revision=d.nonce
    WHERE d.rowid>? AND d.status IN ('received','review','screening')
    AND (o.draft IS NULL OR ((${needsExport} OR ${needsConclusion}) AND ${noAssessment}))
    AND (json_type(d.proposal,'$.target_disproof.target.formal_challenge')='object' OR json_type(d.proposal,'$.formal_statement.target.formal_challenge')='object' OR
      (json_extract(d.proposal,'$.mode')='mission' AND EXISTS(SELECT 1 FROM json_each(d.proposal,'$.milestones') m WHERE (json_type(m.value,'$.formal_challenge')='object' OR instr(COALESCE(json_extract(m.value,'$.task'),'') || ' ' || COALESCE(json_extract(m.value,'$.done_when'),''),'https://atlas.xeroth.ai/checks/lean/challenges/')>0))))
    ORDER BY d.rowid LIMIT 17`,after);
  const items=[];
  for(const row of rows.slice(0,16)) {
    const proposal=JSON.parse(row.proposal),milestones=[];
    for(const m of formalTargets(proposal)) {
      if(m.formal_challenge)milestones.push({id:m.id,formal_challenge:m.formal_challenge});
      else {
        const target=await challengeOf({content:{mission:proposal}},{milestone:m});
        if(target)milestones.push({id:m.id,task:"https://atlas.xeroth.ai/checks/lean/challenges/"+target.challenge_sha256});
      }
    }
    if(milestones.length)items.push({id:row.id,nonce:row.nonce,proposal:{mode:"mission",milestones}});
  }
  return {items,next:rows.length>16?rows[15].cursor:null};
}

function verifyOriginalReading(milestone,check) {
  if(!check.blind_readback)return;
  const source=milestone.formal_challenge?.source ?? catalogueSources[check.challenge_sha256];
  insist(anonymousDeclaration(source,check.theorem)===check.blind_readback.declaration,
    "The blinded reading differs from the exact original Lean declaration",409);
}

export async function receiveOpening(env,data) {
  insist(typeof data.draft==="string" && hex(data.revision) && Array.isArray(data.results),"Invalid mission revision or preflight");
  const draft=await first(env,"SELECT nonce,proposal FROM drafts WHERE id=?",data.draft);
  insist(draft && draft.nonce===data.revision,"The mission revision changed",409);
  const proposal=JSON.parse(draft.proposal);
  const expected=await targets(proposal);
  insist(expected.size && data.results.length===expected.size,"Provide all fixed milestone target checks",409);
  await sql(env,table).run();
  const previous=await first(env,"SELECT body FROM mission_proof_openings WHERE draft=? AND revision=?",data.draft,data.revision);
  const original=new Map((previous ? JSON.parse(previous.body) : []).map(c=>[c.milestone,c]));
  const checks=[];
  for (const row of data.results) {
    const target=expected.get(row.milestone);
    insist(target && row.theorem===target.theorem && row.toolchain_image===target.toolchain_image &&
      row.challenge_sha256===target.challenge_sha256,"Preflight target differs from the proposed statement",409);
    expected.delete(row.milestone);
    insist(["closed","closure_unestablished","unsupported_statement"].includes(row.status),"Invalid preflight status",409);
    const check={milestone:row.milestone,theorem:row.theorem,challenge_sha256:row.challenge_sha256,
      toolchain_image:row.toolchain_image,status:row.status};
    if (row.status==="closure_unestablished") {
      insist(hex(row.challenge_export_sha256) && (!target.challenge_export_sha256 || row.challenge_export_sha256===target.challenge_export_sha256),
        "A successful export of the exact Lean declaration is required",409);
      check.challenge_export_sha256=row.challenge_export_sha256;
    }
    if (row.status==="unsupported_statement" && row.reason==="challenge_not_elaborated") check.reason=row.reason;
    if (row.status!=="unsupported_statement" || check.reason) {
      insist(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.build) && hex(row.result_sha256) && hex(row.candidate_sha256),
        "Missing preflight execution receipt",409);
      Object.assign(check,{build:row.build,result_sha256:row.result_sha256,candidate_sha256:row.candidate_sha256});
    }
    if (row.blind_readback) {
      insist(row.status==="closure_unestablished","A blinded reading requires an unresolved formal target",409);
      check.blind_readback=await checkedReadback(row.blind_readback);
      verifyOriginalReading(formalTargets(proposal).find(m=>m.id===row.milestone),check);
    }
    if (row.worked_instance) {
      const milestone=formalTargets(proposal).find(m=>m.id===row.milestone);
      check.worked_instance=await checkedWorked(row.worked_instance,check.blind_readback,milestone.formal_challenge?.worked_values);
      if (milestone.source_fidelity) check.fidelity_sha256=milestone.source_fidelity.sha256;
    }
    const values=formalTargets(proposal).find(m=>m.id===row.milestone)?.formal_challenge?.worked_values;
    if (row.worked_conclusion || (values && check.worked_instance?.status==="verified")) {
      insist(check.worked_instance?.status==="verified","Conclusion check requires verified assumptions",409);
      check.worked_conclusion=await checkedConclusion(row.worked_conclusion,check.blind_readback,values);
    }
    if (check.worked_instance?.status==="verified" && check.fidelity_sha256) {
      const milestone=formalTargets(proposal).find(m=>m.id===row.milestone);
      const earlier=original.get(row.milestone);
      if (!earlier?.prior_search) check.prior_search=await proofSearch(env,check,milestone.formal_challenge.search_names);
      else if (earlier.prior_search) check.prior_search=earlier.prior_search;
    }
    if (row.status==="closed") {
      const r=row.receipt;
      insist(r?.state==="checked" && r.theorem===target.theorem && r.toolchain_image===target.toolchain_image &&
        r.challenge_sha256===target.challenge_sha256 && r.config_sha256===target.config_sha256 &&
        (r.trusted_module_sha256??null)===(target.trusted_module_sha256??null) &&
        hex(r.challenge_export_sha256) && (!target.challenge_export_sha256 || r.challenge_export_sha256===target.challenge_export_sha256) &&
        hex(r.solution_export_sha256) && canonical(r.kernels)===canonical(["Lean","Nanoda"]) &&
        typeof row.source==="string" && row.source.length<=20000 && await sha(row.source)===row.candidate_sha256 &&
        r.solution_sha256===row.candidate_sha256,"Automatic proof does not match the fixed target",409);
      Object.assign(check,{source:row.source,receipt:r});
    }
    checks.push(check);
  }
  checks.sort((a,b)=>a.milestone.localeCompare(b.milestone));
  const body=canonical(checks),digest=await sha(body);
  await sql(env,table).run();
  await sql(env,`INSERT INTO mission_proof_openings SELECT id,nonce,?,? FROM drafts
    WHERE id=? AND nonce=? AND status IN ('received','review','screening') ON CONFLICT DO NOTHING`,body,digest,data.draft,data.revision).run();
  if (previous && previous.body!==body) {
    await sql(env,assignmentsTable).run(); await sql(env,companions).run();
    await sql(env,`UPDATE mission_proof_openings AS o SET body=?,digest=?
      WHERE draft=? AND revision=? AND body=?
      AND EXISTS(SELECT 1 FROM drafts d WHERE d.id=o.draft AND d.nonce=o.revision
        AND d.status IN ('received','review','screening') AND (${needsExport} OR ${needsConclusion}) AND ${noAssessment})`,
      body,digest,data.draft,data.revision,previous.body).run();
  }
  const stored=await first(env,"SELECT digest FROM mission_proof_openings WHERE draft=? AND revision=?",data.draft,data.revision);
  insist(stored?.digest===digest,"The preflight changed or the mission has closed",409);
  return {digest};
}

export async function openingForAcceptance(env,draft,proposal) {
  if (!(await targets(proposal)).size) return null;
  await sql(env,table).run();
  const row=await first(env,"SELECT body,digest FROM mission_proof_openings WHERE draft=? AND revision=?",draft.id,draft.nonce);
  insist(row && await sha(row.body)===row.digest,"The fixed theorem awaits its prepublication automation check",409);
  const checks=JSON.parse(row.body);
  for (const check of checks) {
    insist(check.status!=="closed","Standard automation already proves "+check.theorem+". Revise this proposed proving milestone.",409);
    if(check.reason==="challenge_not_elaborated") insist(false,"Lean could not compile the exact declaration "+check.theorem+". Revise its source.",409);
    insist(check.status==="closure_unestablished","The automatic checker could not read the fixed declaration. Revise its statement.",409);
    insist(hex(check.challenge_export_sha256),
      "The exact declaration needs a verified Lean export. A previously sealed comparison requires a fresh revision.",409);
    if (check.prior_search) {
      checkSearch(check.prior_search);
      insist(!await existingNativeProof(env,check),"Another researcher has since published a proof of this target. Link the accepted decision.",409);
    }
    const requested=formalTargets(proposal).find(m=>m.id===check.milestone);
    verifyOriginalReading(requested,check);
    if (requested.formal_challenge?.worked_values && check.worked_instance?.status==="verified")
      insist(check.worked_conclusion,"The supplied input needs its conclusion check. An already sealed draft requires a fresh revision.",409);
    if (requested.source_fidelity || requested.formal_challenge?.worked_values) {
      insist(check.worked_instance?.status==="verified" && check.blind_readback?.status==="read" &&
        (!requested.source_fidelity || requested.source_fidelity.sha256===check.fidelity_sha256),
        "The fixed target needs its requested worked instance and original source comparison",409);
    }
    insist(check.blind_readback?.status!=="unusable_response","A usable blinded statement reading is required",409);
    insist(!check.worked_instance || check.worked_instance.status==="verified","The proposed worked example did not establish simultaneous assumptions and bounded automation exhaustion. Revise the inputs.",409);
  }
  return {sha256:row.digest,checks};
}
