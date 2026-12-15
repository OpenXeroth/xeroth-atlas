import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {action} from "./desk.mjs";
import {sha} from "./record.mjs";
import {circleReplaySpec,circleTask,compareCircleReplay} from "./circle-replay.mjs";
import {calculationImage,receiveCalculation,requiredCalculation} from "./calculation-admission.mjs";
import {technicalReturn} from "./technical-return.mjs";

const target={id:"urn:xeroth-atlas:question:5ba85d31-5b5e-8bbd-a0f7-7a5f6bf245a9",kind:"question",
  revision:"a8ad7fb83bb99818e11ceecfa52467965a9728a6025e46b3e5fca0076a8db5d0",content:{field:"Geometry",
    provenance:{origin:"native_atlas",tool_version:"atlas"},sources:[],mission:{milestones:[{id:"m1",title:"Circle loss",task:"Compare the prescribed designs",done_when:"Both loss paths agree",evidence:["argument","calculation"]}]}}};

test("submitted circle calculations need authenticated replay on the prescribed and changed inputs",async()=>{
  const db=new DatabaseSync(":memory:"), blobs=new Map();
  db.exec(`CREATE TABLE desk_accounts(id,credit,role,key_hash,disabled);
    CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,contact,proposal,status,UNIQUE(owner,nonce));
    CREATE TABLE revisions(id,revision,body,title,kind,seq); CREATE TABLE heads(id,revision);
    CREATE TABLE relations(id,revision,target,consumed,type)`);
  const env={DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a),all:()=>({results:db.prepare(q).all(...a)})})})},
    STAGING:{put:async(k,data)=>{blobs.set(k,data);return true;}}};
  const key="a".repeat(64);
  db.prepare("INSERT INTO desk_accounts VALUES('author','Researcher','contributor',?,0)").run(await sha(key));
  db.prepare("INSERT INTO revisions(id,revision,body) VALUES(?,?,?)").run(target.id,target.revision,JSON.stringify(target));
  db.prepare("INSERT INTO heads VALUES(?,?)").run(target.id,target.revision);
  const req=new Request("https://atlas.test/actions/preview",{headers:{authorization:"Bearer "+key}});
  const fields={target:target.id,revision:target.revision,milestone:"m1",evidence_kind:"calculation",finding:"Compare the stated configurations",
    method:"Replay both loss functions",limits:"Collapsed representatives",next:"Check the general proof",evidence:"https://example.org/mission",
    locator:"First milestone",assistance:"Disposable regression exercise",attachment1_purpose:"calculation",attachment1_text:"def solve(angles): return [0, 0]"};
  for(const wrong of [true,false]){
    const input={...fields,title:wrong?"Substitute hexagon":"Prescribed design"};
    const preview=(await action(req,env,"preview",input,{})).data;
    const received=(await action(req,env,"submit",{...input,preview:preview.preview,attest:"yes"},{})).data;
    const draft=db.prepare("SELECT * FROM drafts WHERE id=?").get(received.id),proposal=JSON.parse(draft.proposal);
    const spec=proposal.circle_replay;
    assert.equal(spec.source_sha256,await sha(fields.attachment1_text));
    assert.equal(spec.driver_sha256,await sha(spec.driver));
    const expected=spec.inputs.map(v=>12*v.flatMap(a=>v.map(b=>Math.log1p(Math.exp(Math.cos(Number(a)-Number(b))-1)))).reduce((a,b)=>a+b));
    assert.ok(Math.abs(expected[0]-351.6457970552)<1e-9 && Math.abs(expected[1]-351.7124275045)<1e-9);
    const stdout=JSON.stringify(expected.map((n,i)=>wrong && i===0?[352.0871,352.0871]:[n,n]));
    const msg={draft:draft.id,revision:draft.nonce,image:calculationImage,build:"00000000-0000-4000-8000-000000000001",result_sha256:"f".repeat(64),
      results:[{input_sha256:spec.source_sha256,ran:true,exit:0,stdout:"",stdout_sha256:await sha(""),stdout_bytes:0}],
      circle_result:{input_sha256:spec.driver_sha256,ran:true,exit:0,stdout,stdout_sha256:await sha(stdout),stdout_bytes:stdout.length}};
    // Printing just the two reference answers cannot reproduce the changed input.
    const canned=JSON.stringify([expected[0],expected[1],expected[0]].map(n=>[n,n]));
    const constant=await compareCircleReplay(spec,{...msg.circle_result,stdout:canned,stdout_bytes:canned.length,stdout_sha256:await sha(canned)});
    assert.deepEqual(constant.cases.map(c=>c.matches),[true,true,false]);
    assert.equal((await compareCircleReplay(spec,{...msg.circle_result,stdout_bytes:10240})).outcome,"incomplete_output");
    await assert.rejects(receiveCalculation(env,{...msg,circle_result:null}),{status:409});
    await receiveCalculation(env,msg);
    if(wrong){
      await assert.rejects(requiredCalculation(env,draft,proposal),{status:409});
      assert.match((await technicalReturn(env,draft)).reason,/circle input/);
    }else assert.equal((await requiredCalculation(env,draft,proposal)).receipt.circle_replay.outcome,"matches");
  }
  db.close();
});

test("the task tells the assistant the prescribed examples, reference values and tolerance Atlas replays",async()=>{
  const task=circleTask(),spec=await circleReplaySpec([{purpose:"calculation",sha256:"a".repeat(64)}]);
  assert.deepEqual(task.examples.map(e=>e.angles),spec.inputs.slice(0,2));
  const stdout=JSON.stringify([...task.examples.map(e=>[Number(e.expected_loss),Number(e.expected_loss)]),[0,0]]);
  const result=await compareCircleReplay(spec,{input_sha256:spec.driver_sha256,ran:true,exit:0,stdout,stdout_bytes:stdout.length,stdout_sha256:await sha(stdout)});
  assert.deepEqual(result.cases.slice(0,2).map(c=>c.matches),[true,true],"the stated reference values pass the replay");
  assert.equal(task.tolerance,1e-9);
});
