import { calculationInterface } from "./calculation-replay.mjs";
import { statementsOf } from "./formal-statement.mjs";
import { gapReasons } from "./gap-return.mjs";
import { query } from "./api.mjs";
import { milestonesOf, publicSources } from "./missions.mjs";
import { canonical, demand, hex, pin, sha } from "./record.mjs";

const guidance = {
  lean_proof: "Submit Lean source proving the exact fixed theorem in the specified environment. Include all premises. An unrelated theorem with the same name fails.",
  counterexample: "Give the instance, check each stated premise and show which conclusion fails.",
  calculation: "Give the computation, units, conventions, output and printed value. Preserve the printed precision. Attach an exact numerical check when the method applies.",
  literature_search: "List the queries, indexes, search dates, source versions and the closest prior result. State the limits of coverage.",
  argument: "State the assumptions and each inference needed to reach the conclusion. Identify the step that would fail if an assumption were removed.",
  dataset_reference: "Cite the external version, checksum if known, access conditions, relevant subset and measurement limitations. Keep the observations at the source.",
  experiment: "Lodge the prediction, units, protocol, limitations and one deterministic Python program before Atlas runs it. Print one line of quantity, decimal value and unit separated by tabs. Atlas runs the program in two fresh containers and compares both observations with the prediction at its stated decimal precision. Either sign is eligible.",
  source_reading: "Quote the exact passage with its position in the named source version. Record conditions, definitions, units and regime.",
};
const obstacles = {
  ambiguous_source: "Give the exact passage and two distinct statements consistent with its wording.",
  missing_premise: "Name the missing condition, quote the relevant passage and document searches of the paper and its cited sources.",
  missing_library: "State the missing definition or lemma and list reproducible searches of the Lean library and Atlas.",
  missing_material: "Identify the required code or data release and the exact locations searched.",
  resource_limit: "Retain the run log showing which published resource limit was reached.",
};

export async function milestonePack(target, milestoneID, kind, sources = target.content.sources, statements) {
  demand(target?.kind === "question", "mission_unknown", "record", null, 404);
  const m=milestonesOf(target,statements).find(x=>x.id===milestoneID);
  demand(m, "milestone_unknown", "milestone", null, 404);
  demand(kind!=="lean_proof" || !m.unstated, "statement_not_fixed", "evidence_kind", null, 409);
  demand(m.evidence.includes(kind) && Object.hasOwn(guidance,kind), "evidence_kind_not_accepted", "evidence_kind", null, 404);
  const proof=kind==="lean_proof";
  const plan=proof && target.content.mission?.proof_plan;
  const lemma=plan && m.id!==plan.root && plan.steps.some(s=>s.milestone===m.id && s.statement===m.formal_challenge?.sha256);
  const replay=kind==="calculation" && calculationInterface(target,m);
  const pack = {
    ...(replay ? {calculation_interface:replay} : {}),
    version:"atlas.milestone-pack/1", task_type:proof?(lemma?12:10):(kind==="experiment"?17:25), target:pin(target), milestone:m.id, evidence_kind:kind,
    ...(plan ? {approved_plan:plan.sha256,plan_root:plan.root} : {}),
    title:m.title, task:m.task, completion_test:m.done_when, instructions:guidance[kind],
    sources, depends_on:m.depends_on||[], gap_evidence:obstacles,
    ...(m.depends_on?.length ? {prerequisite_policy:"accepted_revision"} : {}),
    fixed_theorem:proof ? m.formal_challenge||null : null,
    ...(proof && m.statement ? {statement:m.statement} : {}),
    output_schema:{type:"object",required:["target","revision","milestone","evidence_kind","finding","method","limits","next","title","evidence","locator","assistance","pack_sha256",...(kind==="experiment"?["experiment_prediction","experiment_quantity","experiment_unit"]:[])],
      ...(proof ? {anyOf:Array.from({length:6},(_,i)=>({required:["attachment"+(i+1)+"_purpose","attachment"+(i+1)+"_text"],properties:{["attachment"+(i+1)+"_purpose"]:{const:"proof"},["attachment"+(i+1)+"_text"]:{type:"string",minLength:1}}}))}:{}),
      properties:{pack_sha256:{type:"string",pattern:"^[a-f0-9]{64}$"},target:{const:target.id},revision:{const:target.revision},milestone:{const:m.id},evidence_kind:{const:kind}}},
    checks:["Atlas matches the mission revision, milestone, evidence kind and task pack digest.",
      ...(m.depends_on?.length ? ["The signed preview pins each prerequisite’s archived accepted completion on this exact mission revision. An obstacle report leaves its milestone open."] : []),
      ...(proof?["Lean and Nanoda compare the submitted proof with the fixed statement. When both accept it, it is published without a reviewer. When one refuses it, it comes back with the reason."]:
        ["Two assigned field-qualified reviewers seal their reports. A disagreement requires senior adjudication."]),
      "The first accepted completion occupies this milestone."],
    submit:{preview:"/actions/preview",confirm:"/actions/submit"},
  };
  return {sha256:await sha(canonical(pack)),body:pack};
}

export async function readMilestonePack(env, fields) {
  demand(typeof fields.record==="string" && /^urn:xeroth-atlas:question:[a-f0-9-]{36}$/.test(fields.record),"record_invalid","record",null);
  demand(hex(fields.revision),"revision_invalid","revision",64);
  const {record}=await query(env,"records/"+encodeURIComponent(fields.record)+"/revisions/"+fields.revision,new URLSearchParams());
  demand(record?.revision===fields.revision,"revision_unavailable","revision",null,404);
  const sources=await publicSources(env,record);
  const base=await milestonePack(record,fields.milestone,fields.evidence_kind,sources,await statementsOf(env,record));
  const pack=String(fields.gap)==="1" ? await gapPack(base) : base;
  // The top-level alias is for older clients. Only the hashed body defines new work.
  return {...pack,...(pack.body.calculation_interface?{calculation_interface:pack.body.calculation_interface}:{}),mission_context:{title:record.content.title,statement:record.content.body,known_results:record.content.opportunity?.known_results||[],sources},submission_guidance:"Use the top-level sha256 as pack_sha256. Submit one evidence kind per contribution. For paired assistants under one referee, a split can prompt a private correction or rebuttal before a fresh review."};
}

export async function gapPack(base){
  const body={version:"atlas.gap-pack/1",parent:base.sha256,target:base.body.target,milestone:base.body.milestone,evidence_kind:base.body.evidence_kind,
    reasons:gapReasons,submit:{reason:"gap_reason",evidence:"Prefix the listed evidence fields with gap_.",preview:"/actions/preview",confirm:"/actions/submit"},
    checks:["Two assigned reviewers must each record the result of testing the exact obstacle.","Only the first confirmed gap on this item is eligible. Proving gaps earn no certificate.","A confirmed obstacle keeps the milestone open for subsequent completion."]};
  return {sha256:await sha(canonical(body)),body};
}
