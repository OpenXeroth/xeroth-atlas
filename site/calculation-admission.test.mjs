import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {receiveCalculation,requiredCalculation,calculationImage,octaveCalculationImage} from "./calculation-admission.mjs";
import {technicalReturn} from "./technical-return.mjs";
import {sha} from "./record.mjs";

test("Milestone calculations require one immutable successful execution of every file on the submitted revision",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})})}};
  db.exec("CREATE TABLE drafts(id PRIMARY KEY,nonce,status,proposal,owner)");
  const file="a".repeat(64), draft={id:"d",nonce:"c".repeat(64)};
  const f={milestone:{id:"m1",evidence_kind:"calculation"},target:{id:"t",revision:"b".repeat(64)},artifacts:[{purpose:"calculation",sha256:file}]};
  db.prepare("INSERT INTO drafts VALUES(?,?,'review',?,'a')").run(draft.id,draft.nonce,JSON.stringify(f));
  await assert.rejects(requiredCalculation(env,draft,f),{status:409,code:"calculation_rerun_pending"});
  const result={ran:true,exit:0,input_sha256:file,stdout:"3\n",stdout_bytes:2,stdout_sha256:await sha("3\n")};
  const msg={draft:draft.id,revision:draft.nonce,build:"00000000-0000-0000-0000-000000000001",image:calculationImage,result_sha256:"e".repeat(64),results:[result]};
  await assert.rejects(receiveCalculation(env,{...msg,results:[]}),{status:409});
  await assert.rejects(receiveCalculation(env,{...msg,image:"floating"}));
  const saved=await receiveCalculation(env,msg);
  assert.deepEqual(await receiveCalculation(env,msg),saved);
  assert.equal((await requiredCalculation(env,draft,f)).digest,saved.digest);
  await assert.rejects(receiveCalculation(env,{...msg,results:[{...result,exit:7}]}),{status:409});
  draft.nonce="8".repeat(64);
  db.prepare("UPDATE drafts SET nonce=?").run(draft.nonce);
  await assert.rejects(requiredCalculation(env,draft,f),{status:409,code:"calculation_rerun_pending"});
  await receiveCalculation(env,{...msg,revision:draft.nonce,results:[{...result,exit:7}]});
  await assert.rejects(requiredCalculation(env,draft,f),{status:409,code:"calculation_rerun_failed"});
  assert.match((await technicalReturn(env,draft)).reason,/calculation/);
  assert.equal(await requiredCalculation(env,draft,{...f,gap:{}}),null);
  db.close();
});

test("What a rerun printed is kept whole for publication, unless it is too long, altered or a dataset",async()=>{
  const db=new DatabaseSync(":memory:"),held=new Map();
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})})},
    STAGING:{put:async(k,v)=>{if(held.has(k))return null;held.set(k,new Uint8Array(v));return {};},get:async k=>held.has(k)?{arrayBuffer:async()=>held.get(k).slice().buffer}:null}};
  db.exec("CREATE TABLE drafts(id PRIMARY KEY,nonce,status,proposal,owner)");
  const file="a".repeat(64),f={milestone:{id:"m1",evidence_kind:"calculation"},target:{id:"t",revision:"b".repeat(64)},artifacts:[{purpose:"calculation",sha256:file}]};
  const outputs=[["largest gap 0.0344\r\n",1],["x".repeat(1_000_001),0],["1,2,3\n4,5,6\n",0],["altered\n",0,"other\n"],["",0]];
  for(const [n,[output,kept,said]] of outputs.entries()){
    const draft={id:"d"+n,nonce:String(n).repeat(64)};
    db.prepare("INSERT INTO drafts VALUES(?,?,'review',?,'alice')").run(draft.id,draft.nonce,JSON.stringify(f));
    const row={ran:true,exit:0,input_sha256:file,stdout:output.slice(-6000),output:said??output,stdout_bytes:output.length,stdout_sha256:await sha(output)};
    await receiveCalculation(env,{draft:draft.id,revision:draft.nonce,build:"00000000-0000-0000-0000-000000000001",image:calculationImage,result_sha256:"e".repeat(64),results:[row]});
    const {printed}=await requiredCalculation(env,draft,f);
    assert.deepEqual(printed.map(a=>[a.purpose,a.sha256,a.bytes]),kept?[["output",row.stdout_sha256,row.stdout_bytes]]:[],"output "+n);
    assert.equal(held.has("drafts/alice/"+row.stdout_sha256),Boolean(kept));
  }
  db.close();
});

test("An experiment records contrary predictions and rejects missing, early and inconsistent runs",async()=>{
  const {experimentPlan,registerExperiment}=await import("./preregistered-experiment.mjs");
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})})}};
  db.exec("CREATE TABLE drafts(id PRIMARY KEY,nonce,status,proposal,owner)");
  const file="a".repeat(64), draft={id:"e",nonce:"c".repeat(64)};
  const f={target:{id:"mission",revision:"f".repeat(64)},milestone:{id:"m1",evidence_kind:"experiment"},artifacts:[{purpose:"calculation",sha256:file}],method:"Iterate the fixed map twice",limits:"Deterministic decimal arithmetic."};
  f.experiment=await experimentPlan({milestone:"m1",experiment_prediction:"0.90",experiment_quantity:"step",experiment_unit:"1"},f,{sha256:"b".repeat(64)});
  db.prepare("INSERT INTO drafts VALUES(?,?,'received',?,'a')").run(draft.id,draft.nonce,JSON.stringify(f));
  const [registration]=await registerExperiment(env,draft.id,draft.nonce,f.experiment);
  async function row(n){const stdout="step\t"+n+"\t1\n";return {input_sha256:file,ran:true,exit:0,stdout,stdout_bytes:stdout.length,stdout_sha256:await sha(stdout)};}
  const result=await row("0.40"),msg={draft:draft.id,revision:draft.nonce,build:"00000000-0000-0000-0000-000000000001",image:calculationImage,result_sha256:"e".repeat(64),initial_results:[result],results:[result],started_at:"2020-01-01T00:00:00.000Z"};
  await assert.rejects(receiveCalculation(env,msg),{status:409});
  await registration.run();
  db.prepare("UPDATE experiment_registrations SET lodged_at=?").run("2019-01-01T00:00:00.000Z");
  await assert.rejects(receiveCalculation(env,{...msg,started_at:"2000-01-01T00:00:00Z"}),{status:409});
  await receiveCalculation(env,msg);
  assert.equal((await requiredCalculation(env,draft,f)).receipt.experiment.outcome,"prediction_contradicted");
  db.prepare("DELETE FROM milestone_calculation_receipts").run();
  await receiveCalculation(env,{...msg,results:[await row("0.90")]});
  await assert.rejects(requiredCalculation(env,draft,f),{status:409,code:"experiment_runs_missing",field:"verdict"});
  assert.match((await technicalReturn(env,draft)).reason,/failed/);
  db.close();
});

test("A printed number that Atlas's rerun did not reproduce is refused with its own code",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})})}};
  db.exec("CREATE TABLE drafts(id PRIMARY KEY,nonce,status,proposal,owner)");
  const file="a".repeat(64), draft={id:"p",nonce:"c".repeat(64)};
  const f={milestone:{id:"m1",evidence_kind:"calculation"},target:{id:"t",revision:"b".repeat(64)},artifacts:[{purpose:"calculation",sha256:file}],printed_number:{file}};
  db.prepare("INSERT INTO drafts VALUES(?,?,'review',?,'a')").run(draft.id,draft.nonce,JSON.stringify(f));
  const receipt=outcome=>JSON.stringify({checks:[{file,status:"succeeded",exit:0}],revision:draft.nonce,milestone:"m1",target:f.target,comparison:{outcome}});
  db.exec("CREATE TABLE milestone_calculation_receipts(draft,revision,body,digest,excerpts,PRIMARY KEY(draft,revision))");
  const store=async body=>{db.prepare("DELETE FROM milestone_calculation_receipts").run();db.prepare("INSERT INTO milestone_calculation_receipts VALUES(?,?,?,?,'{}')").run(draft.id,draft.nonce,body,await sha(body));};
  await store(receipt("differs"));
  await assert.rejects(requiredCalculation(env,draft,f),{status:409,code:"printed_number_mismatch",field:"verdict"});
  await store(receipt("matches"));
  assert.equal((await requiredCalculation(env,draft,f)).receipt.comparison.outcome,"matches");
  db.close();
});

test("A calculation run in the Octave build of the replay environment is admitted",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})})}};
  db.exec("CREATE TABLE drafts(id PRIMARY KEY,nonce,status,proposal,owner)");
  const file="a".repeat(64), draft={id:"o",nonce:"c".repeat(64)};
  const f={milestone:{id:"m1",evidence_kind:"calculation"},target:{id:"t",revision:"b".repeat(64)},artifacts:[{purpose:"calculation",sha256:file}]};
  db.prepare("INSERT INTO drafts VALUES(?,?,'review',?,'a')").run(draft.id,draft.nonce,JSON.stringify(f));
  const result={ran:true,exit:0,input_sha256:file,stdout:"3\n",stdout_bytes:2,stdout_sha256:await sha("3\n")};
  const msg={draft:draft.id,revision:draft.nonce,build:"00000000-0000-0000-0000-000000000002",image:octaveCalculationImage,result_sha256:"e".repeat(64),results:[result]};
  const saved=await receiveCalculation(env,msg);
  assert.equal((await requiredCalculation(env,draft,f)).digest,saved.digest);
  db.close();
});
