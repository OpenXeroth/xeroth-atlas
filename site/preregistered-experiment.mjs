import {canonical,first,insist,sha,sql,words} from "./record.mjs";
import {comparePrintedOutput,matchesPrinted} from "./printed-number.mjs";

export async function experimentPlan(form,fields,pack){
  const files=fields.artifacts.filter(a=>a.purpose==="calculation");
  insist(files.length===1,"Register one complete deterministic Python experiment");
  const line=(value,label)=>{
    const text=words(value,label,100);
    insist(!/[\t\r\n]/.test(text),"Use one line for "+label);
    return text;
  };
  const printed=form.experiment_prediction;
  matchesPrinted(printed,printed);
  const plan={target:fields.target,milestone:form.milestone,pack_sha256:pack.sha256,
    quantity:line(form.experiment_quantity,"measured quantity"),unit:line(form.experiment_unit,"measurement unit"),
    printed,protocol:fields.method,uncertainty:fields.limits,file:files[0].sha256};
  return {...plan,sha256:await sha(canonical(plan))};
}

// The SQLite clock records lodging in the same transaction that exposes the revision to the executor.
export async function registerExperiment(env,id,revision,experiment){
  if(!experiment)return [];
  await sql(env,`CREATE TABLE IF NOT EXISTS experiment_registrations(
    draft TEXT NOT NULL REFERENCES drafts(id),revision TEXT NOT NULL,plan TEXT NOT NULL,lodged_at TEXT NOT NULL,
    PRIMARY KEY(draft,revision))`).run();
  return [sql(env,`INSERT INTO experiment_registrations(draft,revision,plan,lodged_at)
    SELECT id,nonce,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM drafts WHERE id=? AND nonce=?
    ON CONFLICT DO NOTHING`,experiment.sha256,id,revision)];
}

export async function experimentObservation(env,draft,revision,plan,data){
  const registration=await first(env,"SELECT plan,lodged_at FROM experiment_registrations WHERE draft=? AND revision=?",draft,revision);
  insist(registration?.plan===plan.sha256,"Prediction was not registered on this draft revision",409);
  const start=data.started_at;
  insist(typeof start==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(start) &&
    Date.parse(start)>Date.parse(registration.lodged_at) && Date.parse(start)<=Date.now(),"The trusted execution must start after registration",409);
  insist(data.initial_results?.length===1 && data.initial_results[0].input_sha256===plan.file,"First execution did not use the registered program",409);
  const firstRun=data.initial_results[0],rerun=data.results[0];
  const firstValue=await comparePrintedOutput(plan,firstRun),repeatValue=await comparePrintedOutput(plan,rerun);
  const reproducible=["matches","differs"].includes(firstValue.outcome) && firstRun.stdout_sha256===rerun.stdout_sha256 &&
    canonical(firstValue)===canonical(repeatValue);
  return {plan_sha256:plan.sha256,lodged_at:registration.lodged_at,started_at:start,
    initial:firstValue,rerun:repeatValue,...(firstRun.stdout_sha256?{initial_stdout_sha256:firstRun.stdout_sha256}:{}),
    outcome:reproducible ? (firstValue.outcome==="matches"?"prediction_supported":"prediction_contradicted") : "not_reproduced"};
}

export async function lodgingReceipt(env,draft,revision){
  const row=await first(env,"SELECT plan AS plan_sha256,lodged_at FROM experiment_registrations WHERE draft=? AND revision=?",draft,revision);
  insist(row,"Experiment registration is unavailable",409);
  return {registration:row};
}
