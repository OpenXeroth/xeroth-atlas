import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {checkPlanApproval,guardPlanPublication,proposedProofPlan,publishedLemma} from "./proof-plan.mjs";
import {milestonePack} from "./milestone-pack.mjs";

const hex=c=>c.repeat(64);
const spec=(id,sha,depends_on=[])=>({id,depends_on,title:id,task:"Prove "+id,done_when:"Both kernels accept.",
  evidence:["lean_proof"],formal_challenge:{profile:"standard",theorem:"Atlas."+id,sha256:sha,worked_values:[2]},source_fidelity:{sha256:hex("8")}});
const steps=[spec("m1",hex("1")),spec("m2",hex("2"),["m1"])];
const pin={id:"urn:xeroth-atlas:question:1",revision:hex("a")};
const plan={target:pin,target_milestone:"m7",root:"m2",sha256:hex("b"),steps:steps.map(m=>({milestone:m.id,statement:m.formal_challenge.sha256}))};
const original={...pin,kind:"question",content:{sources:[],mission:{milestones:[{...steps[1],id:"m7"}]}}};
const opening={sha256:hex("c"),checks:steps.map(m=>({milestone:m.id,challenge_sha256:m.formal_challenge.sha256,
  status:"closure_unestablished",worked_instance:{status:"verified"},worked_conclusion:{status:"holds"},
  prior_search:{native_proof:null},blind_readback:{status:"read",declaration_sha256:m.formal_challenge.sha256}}))};

test("an editor and distinct prospective statements are required for plan approval",async()=>{
 const round={fidelity_confirmed:true,prior_search_confirmed:true},editor={role:"editor",id:"another"};
 assert.doesNotThrow(()=>checkPlanApproval(plan,opening,round,editor,"planner"));
 assert.throws(()=>checkPlanApproval(plan,opening,round,editor,"another"),/different Xeroth editor/);
 const trivial=structuredClone(opening);trivial.checks[0].status="closed";
 assert.throws(()=>checkPlanApproval(plan,trivial,round,editor,"planner"),/opening checks/);
 const repeated=structuredClone(opening);repeated.checks[0].blind_readback.declaration_sha256=hex("2");
 assert.throws(()=>checkPlanApproval(plan,repeated,round,editor,"planner"),/Renaming/);
 const form={plan_target:"m7",plan_root:"m2"};
 await assert.rejects(proposedProofPlan({},original,[steps[0],{...steps[1],depends_on:[]}],form),/feed into/);
 await assert.rejects(proposedProofPlan({},original,steps,{plan_target:"m7",plan_root:"m1"}),/exact already opened/);
});

test("a competing proof before plan publication prevents retroactive approval",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE drafts(status,proposal); CREATE TABLE revisions(id,kind,body)");
 const env={DB:{prepare:q=>({bind:(...args)=>({run:()=>db.prepare(q).run(...args)})})}};
 await guardPlanPublication(env);
 const insert=db.prepare("INSERT INTO revisions VALUES(?,'question',?)"),body=JSON.stringify({content:{mission:{proof_plan:plan}}});
 const proof={target:pin,milestone:{id:"m7",evidence_kind:"lean_proof"}};
 db.prepare("INSERT INTO drafts VALUES('review',?)").run(JSON.stringify({...proof,gap:{reason:"missing_material"}}));
 insert.run("original-plan",body);
 assert.throws(()=>insert.run("duplicate-plan",body),/already registered/);
 db.prepare("INSERT INTO drafts VALUES('review',?)").run(JSON.stringify(proof));
 insert.run("original-plan",body);
 const alternative=JSON.stringify({content:{mission:{proof_plan:{...plan,sha256:hex("3")}}}});
 assert.throws(()=>insert.run("new-plan",alternative),/earlier proof submission/);
 db.close();
});

test("only archived approved lemma milestones receive a task 12 proof pack",async()=>{
 const mission={...pin,kind:"question",content:{sources:[],mission:{milestones:steps,proof_plan:plan}}};
 const round={verdict:"accept",plan_approval:{sha256:plan.sha256,opening_sha256:opening.sha256},proof_opening:opening};
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE publications(seq,archived);CREATE TABLE revisions(kind,id,revision,seq,body);INSERT INTO publications VALUES(1,1)");
 db.prepare("INSERT INTO revisions VALUES('question',?,?,1,?)").run(pin.id,pin.revision,JSON.stringify(mission));
 db.prepare("INSERT INTO revisions VALUES('review_decision','d','r',1,?)").run(JSON.stringify({content:{target:pin,referee_round:round}}));
 const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args)})})}};
 const {body:lemma}=await milestonePack(mission,"m1","lean_proof");
 assert.equal(lemma.task_type,12);assert.equal((await publishedLemma(env,lemma)).statement,hex("1"));
 const {body:root}=await milestonePack(mission,"m2","lean_proof");assert.equal(root.task_type,10);
 await assert.rejects(publishedLemma(env,{...lemma,milestone:"m2"}),/no prior archived approval/);
 db.prepare("UPDATE publications SET archived=0").run();
 await assert.rejects(publishedLemma(env,lemma),/no prior archived approval/);
 db.close();
});

test("a plan cannot contain cyclic dependencies",async()=>{
 const cyclic=[{...steps[0],depends_on:["m2"]},steps[1]];
 await assert.rejects(proposedProofPlan({},original,cyclic,{plan_target:"m7",plan_root:"m2"}),/Invalid formal dependency graph/);
});
