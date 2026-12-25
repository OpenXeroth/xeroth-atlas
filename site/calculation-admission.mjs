import {legacyReports,savedOutputs} from "./saved-output.mjs";
import {compareReplay} from "./calculation-replay.mjs";
import {outputFile,outputMeta,stage,stagedAttachment} from "./attachments.mjs";
import {experimentObservation} from "./preregistered-experiment.mjs";
import {comparePrintedOutput} from "./printed-number.mjs";
import {Failure,canonical,first,hex,insist,sha,sql} from "./record.mjs";

export const receiptTable = `CREATE TABLE IF NOT EXISTS milestone_calculation_receipts(
 draft TEXT NOT NULL REFERENCES drafts(id), revision TEXT NOT NULL, body TEXT NOT NULL,
 digest TEXT NOT NULL, excerpts TEXT NOT NULL, PRIMARY KEY(draft,revision))`;
export const calculationImage = "europe-west1-docker.pkg.dev/aether-xeroth/cloud-run-source-deploy/atlas-mission-calc@sha256:cfa73c42a0a0f75a2a9948afb52a960acf70e61ef2084879d795477f589a6fc1";
// The same Python environment with GNU Octave added, for calculations that rerun published MATLAB code.
export const octaveCalculationImage = "europe-west1-docker.pkg.dev/aether-xeroth/cloud-run-source-deploy/atlas-mission-calc@sha256:6501e2ddf91e90ee243a8825e06c4969d3b98560b7b094e443a65b8ad481e251";
export const calculationImages = [calculationImage, octaveCalculationImage];
const filesOf = f => (f.artifacts || []).filter(a=>a.purpose==="calculation").map(a=>a.sha256).sort();
export const needsCalculation = f => Boolean(f.printed_number || (f.milestone && !f.gap && (filesOf(f).length || ["calculation","experiment"].includes(f.milestone.evidence_kind))));

// This identity receives only the input for a reproducible calculation. Referee assignments,
// planted-control labels, account details and the author's explanation stay in the desk.
export async function nextCodeReviewProgram(env) {
  await sql(env,receiptTable).run();
  const d=await first(env,`SELECT id,nonce,owner,proposal FROM drafts d
    WHERE status IN ('received','screening','review') AND json_extract(proposal,'$.code_review_version')=1
    AND json_type(proposal,'$.printed_number')='object'
    AND NOT EXISTS(SELECT 1 FROM milestone_calculation_receipts c WHERE c.draft=d.id AND c.revision=d.nonce)
    ORDER BY d.rowid LIMIT 1`);
  if(!d)return {program:null};
  const p=JSON.parse(d.proposal), files=p.artifacts.filter(f=>f.purpose==="calculation");
  insist(files.length===1 && files[0].sha256===p.printed_number.file,"Printed calculation source differs",409);
  const bytes=await stagedAttachment(env,d.owner,files[0]);
  return {program:{draft:d.id,revision:d.nonce,sha256:files[0].sha256,
    source:new TextDecoder("utf-8",{fatal:true}).decode(bytes)}};
}

export async function receiveCalculation(env, data) {
  insist(typeof data.draft==="string" && hex(data.revision),"Invalid calculation draft");
  const draft=await first(env,"SELECT owner,nonce,proposal FROM drafts WHERE id=?",data.draft);
  insist(draft && draft.nonce===data.revision,"Calculation revision changed",409);
  const f=JSON.parse(draft.proposal), files=filesOf(f);
  insist(needsCalculation(f) && files.length>0,"No pending calculation files",409);
  insist(calculationImages.includes(data.image) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(data.build) && hex(data.result_sha256),"Unknown calculation environment or run");
  insist(Array.isArray(data.results) && data.results.length===files.length &&
    canonical(data.results.map(r=>r?.input_sha256).sort())===canonical(files),"Calculation files differ from submitted revision",409);
  const firstRun=data.initial_results;
  if(firstRun!=null)insist(Array.isArray(firstRun) && firstRun.length===files.length &&
    canonical(firstRun.map(r=>r?.input_sha256).sort())===canonical(files),"First run files differ",409);
  const excerpts={};
  const checks=data.results.map(row=>{
    const file=row.input_sha256;
    insist(typeof row.ran==="boolean","Missing execution state");
    if(!row.ran) {
      excerpts[file]={detail:String(row.detail||"").slice(0,200)};
      return {file,status:"did_not_run"};
    }
    insist((Number.isSafeInteger(row.exit) || row.exit==="timeout") && hex(row.stdout_sha256) &&
      Number.isSafeInteger(row.stdout_bytes) && row.stdout_bytes>=0 && typeof row.stdout==="string" && row.stdout.length<=12000,"Incomplete output fingerprint");
    excerpts[file]={stdout_tail:row.stdout,stderr_tail:String(row.stderr||"").slice(-2000)};
    const initial=firstRun?.find(r=>r.input_sha256===file);
    if(initial){
      const ok=initial.ran && initial.exit===0 && hex(initial.stdout_sha256);
      excerpts[file].repeatability={
        status:!ok||row.exit!==0?"run failed":initial.stdout_sha256===row.stdout_sha256?"identical":"different",
        initial_stdout_sha256:ok?initial.stdout_sha256:null,
        rerun_stdout_sha256:row.stdout_sha256,
      };
    }
    const saved=(f.artifacts||[]).filter(a=>a.purpose==="output");
    if(saved.length)excerpts[file].saved_output=saved.some(a=>a.sha256===row.stdout_sha256)?"exact match":"no exact match";
    return {file,status:row.exit===0?"succeeded":"failed",exit:row.exit,stdout_sha256:row.stdout_sha256,stdout_bytes:row.stdout_bytes};
  }).sort((a,b)=>a.file.localeCompare(b.file));
  // What a successful rerun printed is kept whole beside the submission and published with its acceptance, so that anybody who
  // runs the program again can compare the two.
  const printed=[];
  for(const row of data.results){
    if(!row.ran || row.exit!==0)continue;
    const file=await outputFile(row.output,row.stdout_sha256,row.stdout_bytes);
    if(file){printed.push(file);excerpts[row.input_sha256].output_kept=true;}
  }
  await stage(env,draft.owner,printed);
  const scope=f.printed_number ? {comparison:await comparePrintedOutput(f.printed_number,data.results[0])} : {milestone:f.milestone.id};
  if(f.calculation_replay)scope.calculation_replay=await compareReplay(f.calculation_replay,data.replay_result);
  if(f.experiment)scope.experiment=await experimentObservation(env,data.draft,data.revision,f.experiment,data);
  const body=canonical({build:data.build,image:data.image,result_sha256:data.result_sha256,target:f.target,...scope,revision:data.revision,checks});
  const digest=await sha(body);
  await sql(env,receiptTable).run();
  await sql(env,`INSERT INTO milestone_calculation_receipts(draft,revision,body,digest,excerpts) SELECT id,nonce,?,?,? FROM drafts
    WHERE id=? AND nonce=? AND status IN ('received','screening','review') ON CONFLICT DO NOTHING`,body,digest,canonical(excerpts),data.draft,data.revision).run();
  const stored=await first(env,"SELECT digest FROM milestone_calculation_receipts WHERE draft=? AND revision=?",data.draft,data.revision);
  insist(stored?.digest===digest,"Another calculation is retained or the draft is closed",409);
  return {digest};
}
export async function calculationReplayResult(env,draft){
  await sql(env,receiptTable).run();
  const row=await first(env,"SELECT digest,body FROM milestone_calculation_receipts WHERE draft=? AND revision=?",draft.id,draft.nonce);
  if(!row)return null;
  insist(await sha(row.body)===row.digest,"Calculation replay receipt digest differs",409);
  return JSON.parse(row.body).calculation_replay;
}

export async function requiredCalculation(env,draft,proposal,confirmations=[]) {
  // Drafts stored before replays became declarations were never replayed under the current rules.
  if(proposal.circle_replay)throw new Failure(409,"This submission was stored before the current input replay. Revise the submission so it is checked under the current replay.",{code:"replay_superseded",field:"calculation_replay",limit:null});
  if(!needsCalculation(proposal)) return null;
  const files=filesOf(proposal);
  insist(files.length>0,"Attach the calculation source before accepting a calculation milestone",409);
  await sql(env,receiptTable).run();
  const row=await first(env,"SELECT body,digest,excerpts FROM milestone_calculation_receipts WHERE draft=? AND revision=?",draft.id,draft.nonce);
  if(!row || await sha(row.body)!==row.digest)throw new Failure(409,"Atlas has not yet received its own rerun of this calculation for this revision, so an accept cannot be sealed. Wait and call next_review again later, or reject the work if it cannot be accepted without the rerun.",{code:"calculation_rerun_pending",field:"verdict",limit:null});
  const receipt=JSON.parse(row.body);
  const saved=proposal.milestone && !proposal.experiment && !proposal.printed_number?savedOutputs(receipt):[];
  const excerpts=JSON.parse(row.excerpts||"{}");
  const reports=await legacyReports(env,draft,proposal,receipt,excerpts);
  if(reports)insist(confirmations.length && confirmations.every(h=>h===reports.digest),
    "Confirm the listed legacy output reports after inspecting them, or leave the review open.",409,
    {code:"output_confirmation_required",field:"output_confirmation",limit:64});
  const programs=receipt.checks.filter(c=>!saved.includes(c.file) && !reports?.files.includes(c.file));
  if(programs.some(c=>c.status==="succeeded" && excerpts[c.file]?.repeatability?.status==="run failed"))
    throw new Failure(409,"The first execution failed. Check both runs before accepting.",{code:"calculation_rerun_failed",field:"verdict",limit:null});
  const unrun=programs.find(c=>c.status==="did_not_run");
  if(unrun){
    const detail=JSON.parse(row.excerpts||"{}")[unrun.file]?.detail;
    throw new Failure(409,"Atlas could not rerun this calculation"+(detail?" ("+detail+")":"")+", so an accept cannot be sealed. Atlas reruns Python 3 only. Reject the work, or wait for the author to revise it.",{code:"calculation_not_rerun",field:"verdict",limit:null});
  }
  if(!(canonical(receipt.checks.map(c=>c.file))===canonical(files) &&
    receipt.revision===draft.nonce && receipt.milestone===proposal.milestone?.id && canonical(receipt.target)===canonical(proposal.target) &&
    programs.length>0 && programs.every(c=>c.status==="succeeded" && c.exit===0))){
    const bad=programs.find(c=>c.status!=="succeeded" || c.exit!==0);
    const tail=bad && JSON.parse(row.excerpts||"{}")[bad.file]?.stderr_tail?.trim().split("\n").pop();
    throw new Failure(409,"Atlas reran this calculation and it failed"+(bad?" (exit "+bad.exit+(tail?": "+tail.slice(0,200):"")+")":"")+", so an accept cannot be sealed. Reject the work, or wait for the author to revise it.",{code:"calculation_rerun_failed",field:"verdict",limit:null});
  }
  if(proposal.milestone?.evidence_kind==="experiment" && !(proposal.experiment && receipt.experiment?.plan_sha256===proposal.experiment.sha256 && ["prediction_supported","prediction_contradicted"].includes(receipt.experiment.outcome)))
    throw new Failure(409,"Acceptance requires a lodged prediction and two reproducible runs, and Atlas's rerun did not show both for this revision, so an accept cannot be sealed. Reject the work, or wait for the author to revise it.",{code:"experiment_runs_missing",field:"verdict",limit:null});
  const mismatch=(what,code="calculation_output_mismatch")=>new Failure(409,"Atlas reran this calculation and its output did not match: "+what+", so an accept cannot be sealed. Reject the work, or wait for the author to revise it.",{code:code,field:"verdict",limit:null});
  if(proposal.calculation_replay && !(receipt.calculation_replay?.outcome==="matches" && receipt.calculation_replay.driver_sha256===proposal.calculation_replay.driver_sha256))
    throw mismatch("it did not reproduce the assigned inputs ("+(receipt.calculation_replay?.outcome||"no replay outcome")+")");
  const expected=proposal.printed_number?.expected||"matches";
  if(proposal.printed_number && receipt.comparison?.outcome!==expected)throw mismatch(expected==="matches"?"it did not reproduce the cited quantity, units and printed value":"it does not bear out that the printed value differs","printed_number_mismatch");
  // The files that hold what these programs printed.
  const printed=[...new Map(programs.filter(c=>excerpts[c.file]?.output_kept).map(c=>[c.stdout_sha256,outputMeta(c.stdout_sha256,c.stdout_bytes)])).values()];
  if(saved.length || reports){
    // Keep the original replay receipt intact. The public description cites
    // that receipt and separates the matching outputs from executed programs.
    return {digest:row.digest,printed,receipt:{...receipt,checks:programs,...(saved.length?{saved_outputs:saved}:{}),
      ...(reports?{unverified_output_reports:reports.files}:{}),original_receipt_sha256:row.digest}};
  }
  return {digest:row.digest,printed,receipt};
}
