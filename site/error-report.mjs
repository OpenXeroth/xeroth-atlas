import {founderActive} from "./founding-review.mjs";
import {priorOmission} from "./prior-work-search.mjs";
import {fixedTheorem} from "./mission-theorem.mjs";
import pack from "../schemas/error-report-pack-v3.json" with {type:"json"};
import {everyFinding,slugOf} from "./findings.mjs";
import {bytes,canonical,first,inPaper,insist,sha,sql,words} from "./record.mjs";

export async function errorReportPack() {
  return {body:pack,sha256:await sha(canonical(pack))};
}

export const effects=pack.effects;
// Whether the paper or Atlas is wrong, what the error does to the result, and which report on Atlas this one corrects.
async function concerning(env,form,target) {
  const at=inPaper(target.content);
  if(!at)return {};
  if(at.key.startsWith("errors/"))return {about:"atlas"};
  const about=form.error_about, effect=form.error_effect || "", replaces=(form.error_replaces || "").trim();
  insist(["paper","atlas"].includes(about),"Say whether the paper is wrong or Atlas recorded it wrongly",422,{code:"error_about",field:"error_about",limit:null});
  if(about==="atlas"){
    insist(!effect && !replaces,"An error in Atlas’s own record has no effect on the paper’s result and corrects no report. Leave both fields empty",422,{code:"error_effect",field:effect?"error_effect":"error_replaces",limit:null});
    return {about};
  }
  insist(Object.hasOwn(effects,effect),"Choose what the error does to the result",422,{code:"error_effect",field:"error_effect",limit:null});
  if(!replaces)return {about,effect};
  const old=(await everyFinding(env))?.find(f=>f.id===replaces);
  insist(old?.kind==="error" && !old.withdrawal && slugOf(old.paper)===at.paper,"Name an error that Atlas now reports in this paper, such as M-0123456789",422,{code:"error_replaces",field:"error_replaces",limit:null});
  return {about,effect,replaces};
}

// What Atlas's page of the paper says once two reviewers have accepted a report.
export const acceptedReport=e=>e.about==="paper" ? "The paper’s page lists this error, with the title and the finding, and says: "+effects[e.effect]+"."+(e.replaces?" It takes the place of "+e.replaces+", which Atlas withdraws.":"") :
  e.about==="atlas" ? "Atlas marks its own record as wrong, and gives the title as the reason." : null;

const acceptedTable = "CREATE TABLE IF NOT EXISTS confirmed_error_reports(identity TEXT PRIMARY KEY, publication TEXT UNIQUE NOT NULL REFERENCES publications(id))";
const refusalTable = table => `CREATE TABLE IF NOT EXISTS ${table}(owner TEXT NOT NULL, identity TEXT NOT NULL, draft TEXT NOT NULL, revision TEXT NOT NULL, PRIMARY KEY(owner,identity))`;
const normalized = text => text.normalize("NFC").replace(/\s+/gu," ").trim();

export async function prepareErrorReport(env,form,target,fields,owner,challenge=false) {
  insist(form.target!=="new" && !form.milestone && fields.mode==="investigation","Choose an existing scientific revision and report the error separately");
  const contract=await errorReportPack();
  insist(form.error_pack===contract.sha256,"The error report requirements have changed",409);
  const field=form.error_field, quote=words(form.error_quote,"contested quotation");
  const source=target.content[field];
  insist(pack.fields.includes(field) && typeof source==="string","Choose a text field in the original record");
  const at=source.indexOf(quote);
  insist(at>=0 && source.indexOf(quote,at+1)<0,"The quotation must identify one passage in the original field");
  const kind=form.error_kind;
  insist(pack.evidence.includes(kind),"Choose how the error can be checked");
  if(kind==="numerical_recheck")
    insist(fields.numerical_receipt && fields.numerical_input.expected==="incompatible","A numerical error requires a reproduced incompatible calculation");
  // The theorem says that the printed claim is false. Its proof is replayed by both checkers before anybody reviews it.
  const lean=kind==="lean_counterexample" ? await fixedTheorem(form.error_lean_theorem,form.error_lean_statement,form.error_lean_environment||"standard") : null;
  insist((fields.artifacts||[]).filter(a=>a.purpose==="proof").length===(lean?1:0),lean ? "Attach the one Lean file that proves this theorem" : "Choose the evidence “counterexample checked in Lean” for a Lean file");
  const statement=words(form.error_statement,"the specific claim alleged to be wrong",2000);
  const identity=await sha(canonical([fields.target,field,quote,normalized(statement)]));
  const missing=await priorOmission(env,form,target);
  const concerned=challenge ? {} : await concerning(env,form,target);
  const body={...(missing ? {prior_omission:missing} : {}),target:fields.target,field,quote,offset:bytes(source.slice(0,at)).length,kind,statement,
    argument:words(form.error_argument,"reasoning that establishes the contradiction",6000),...concerned,
    ...(kind==="numerical_recheck"?{numerical_receipt:fields.numerical_receipt}:{}),...(lean?{counterexample:lean}:{}),pack_sha256:contract.sha256,identity};
  const table=challenge ? "refuted_scientific_challenges" : "refuted_error_reports";
  await sql(env,refusalTable(table)).run();
  const previous=await first(env,`SELECT COUNT(*) AS n FROM ${table} WHERE owner=?`,owner);
  insist(previous.n<2 || await founderActive(env,owner),challenge ? "Two distinct challenges were refuted. Further challenges are closed for this account." : "Two distinct reports were independently refuted. Further error reports are closed for this account.",403);
  await errorAward(env,body);
  return {...body,sha256:await sha(canonical(body))};
}

export function errorAssessment(report,form) {
  insist(form.error_sha256===report.sha256,"Inspect this exact error report",409);
  const outcome=form.error_outcome;
  insist(["confirmed","refuted","unresolved","duplicate"].includes(outcome) &&
    ((outcome==="confirmed") === (form.verdict==="accept")),"Accept needs the conclusion confirmed. Reject needs refuted, unresolved or duplicate. Nothing has been sealed.",
    422,{code:"error_outcome_mismatch",field:"error_outcome",limit:null});
  return {sha256:report.sha256,outcome,check:words(form.error_check,"independent test of the contested statement",4000,"error_check"),
    ...(report.counterexample ? {lean:words(form.error_lean,"what each condition of the Lean statement means and where the source prints it",4000,"error_lean")} : {}),
    alternative:words(form.error_alternative,"strongest alternative explanation and its outcome",2500,"error_alternative"),
    prior:words(form.error_prior,"earlier reports considered",2000,"error_prior")};
}

export async function errorAward(env,spec) {
  if(!spec)return null;
  await sql(env,acceptedTable).run();
  insist(!await first(env,"SELECT 1 FROM confirmed_error_reports WHERE identity=?",spec.identity),"This error has already been confirmed for the revision",409);
  return publication=>sql(env,"INSERT INTO confirmed_error_reports VALUES(?,?)",spec.identity,publication);
}

export function refutationStatement(env,draft,spec,challenge=false) {
  const table=challenge ? "refuted_scientific_challenges" : "refuted_error_reports";
  // A withdrawal, an editor's opinion, and a technical or unresolved return carry no strike.
  const opinion="json_extract(body,'$.error_test.outcome')='refuted' AND json_extract(body,'$.error_test.sha256')=?";
  return sql(env,`INSERT OR IGNORE INTO ${table}(owner,identity,draft,revision)
    SELECT owner,?,id,nonce FROM drafts WHERE id=? AND nonce=? AND status='closed'
    AND ((SELECT COUNT(*) FROM referee_assignments WHERE draft=drafts.id AND revision=drafts.nonce AND commitment IS NOT NULL AND ${opinion})=2
    OR ((SELECT COUNT(DISTINCT json_extract(body,'$.verdict')) FROM referee_assignments WHERE draft=drafts.id AND revision=drafts.nonce AND commitment IS NOT NULL)=2
    AND EXISTS(SELECT 1 FROM senior_reviews WHERE draft=drafts.id AND revision=drafts.nonce AND commitment IS NOT NULL AND ${opinion})
    AND EXISTS(SELECT 1 FROM referee_assignments WHERE draft=drafts.id AND revision=drafts.nonce AND commitment IS NOT NULL AND ${opinion})))`,
    spec.identity,draft.id,draft.nonce,spec.sha256,spec.sha256,spec.sha256);
}
