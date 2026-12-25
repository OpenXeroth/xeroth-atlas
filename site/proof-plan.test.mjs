import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {checkPlanApproval,guardPlanPublication,proposedProofPlan,publishedLemma} from "./proof-plan.mjs";
import {milestonePack} from "./milestone-pack.mjs";
import {readFileSync,writeFileSync} from "node:fs";
import {completedPlans} from "./plan-completion.mjs";
import {completionsSQL} from "./completions.mjs";
import {canonical,make} from "./record.mjs";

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

test("a divided proof is completed from accepted results alone and settles the step it was divided from",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec(readFileSync(new URL("../migrations/public.sql",import.meta.url),"utf8")+`;PRAGMA foreign_keys=OFF;
   CREATE TABLE drafts(id,owner,nonce,status,publication);CREATE TABLE contribution_certificates(contribution,draft,draft_revision,record,revision,publication)`);
 const run=q=>({bind:(...args)=>({run:()=>db.prepare(q).run(...args),first:async()=>db.prepare(q).get(...args),all:async()=>({results:db.prepare(q).all(...args)})})}),env={DB:{prepare:run}};
 const uuid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),releases=[];
 // One publication with one accepted result and its decision, as the desk writes it.
 const accept=async(n,kind,content,round,relations=[],more=[])=>{
  const r=await make(kind,"urn:xeroth-atlas:"+kind+":"+uuid(n),{title:"Result "+n,body:"Body "+n,sources:[],created_at:"2026-12-25T00:00:00Z",relations,...content});
  const target={id:r.id,revision:r.revision},v=await make("review_decision","urn:xeroth-atlas:review_decision:"+uuid(n),{target,referee_round:{verdict:"accept",revision:hex("d"),commitments:[n+"a",n+"b"].map(x=>x.padStart(64,"0")),...round}});
  const id=String(n).padStart(64,"0"),records=[r,v,...more],parent=db.prepare("SELECT id FROM publications ORDER BY seq DESC LIMIT 1").get()?.id??null;
  const event={parent,uncertified_review:{result:target,decision:{id:v.id,revision:v.revision},kernel_replay:round.kernel_replay,...(round.approved_lemma?{approved_lemma:round.approved_lemma}:{})},changes:records.map(x=>({id:x.id,base:null}))};
  db.prepare("INSERT INTO publications(id,payload,archived) VALUES(?,?,1)").run(id,JSON.stringify(event));
  const {seq}=db.prepare("SELECT seq FROM publications WHERE id=?").get(id);
  for(const x of records){
   db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,'{}',?)").run(x.id,x.revision,x.kind,x.content.title??"",canonical(x),seq);
   for(const e of x.content.relations??[])db.prepare("INSERT INTO relations VALUES(?,?,?,?,?,?)").run(x.id,x.revision,e.type,e.id,e.revision,e.role);
  }
  db.prepare("INSERT INTO drafts VALUES(?,'planner',?,'accepted',?)").run("draft"+n,hex("d"),id);
  releases.push({release_id:id,event,records});
  return {...r,target,round:v.content.referee_round};
 };
 const mission=await accept(1,"question",{mission:{milestones:[{...steps[1],id:"m7"}]}},{});
 const fixed={target:mission.target,target_milestone:"m7",root:"m2",opening_sha256:hex("e"),steps:steps.map(m=>({milestone:m.id,theorem:m.formal_challenge.theorem,statement:m.formal_challenge.sha256,depends_on:m.depends_on})),sha256:hex("b")};
 const divided=n=>accept(n,"question",{field:"Mathematics",mission:{milestones:steps,proof_plan:{...fixed,sha256:hex(String(n))},proposed_by:{name:"Ada"}}},{plan_approval:{sha256:hex(String(n)),assessments:["a","b"]}});
 const plans=[await divided(2),await divided(3)];
 const replay={checks:[{status:"verified"}]},proof=(n,q,step,round)=>accept(n,"investigation",{milestone:{id:step.id,pack:{body:{target:q.target,milestone:step.id,task_type:step.id==="m2"?10:12,approved_plan:q.content.mission.proof_plan.sha256,plan_root:"m2",evidence_kind:"lean_proof",fixed_theorem:{sha256:step.formal_challenge.sha256}}}}},
   {proof_award_status:"qualified_before_opening",kernel_replay:replay,...round},[{...q.target,type:"explores",role:"revision investigated"}]);
 const [q]=plans,approval=q.content.mission.proof_plan.sha256;
 const lemma=await proof(4,q,steps[0],{approved_lemma:{plan:q.target,approval,milestone:"m1",statement:hex("1")}});
 const seals=["5a","5b"].map(x=>x.padStart(64,"0")),round={plan_settlement_version:1,plan_use:{approval,comparisons:seals.map(commitment=>({commitment,comparison:"The base case is the lemma."}))}};
 const done=(t,m)=>db.prepare("SELECT id FROM ("+completionsSQL+") WHERE target=? AND consumed=? AND milestone=?").all(t.id,t.revision,m).map(r=>r.id);
 assert.deepEqual([done(q.target,"m1"),done(mission.target,"m7")],[[lemma.id],[]]);
 // The final proof is prepared, and what it completes is written in the same publication.
 const draft=await make("investigation","urn:xeroth-atlas:investigation:"+uuid(5),{title:"Result 5",body:"Body 5",sources:[],created_at:"2026-12-25T00:00:00Z",relations:[{...q.target,type:"explores",role:"revision investigated"}],milestone:{id:"m2",pack:{body:{target:q.target,milestone:"m2",task_type:10,approved_plan:approval,plan_root:"m2",evidence_kind:"lean_proof",fixed_theorem:{sha256:hex("2")}}}}});
 const full={verdict:"accept",revision:hex("d"),commitments:seals,proof_award_status:"qualified_before_opening",kernel_replay:replay,...round};
 const credits=await completedPlans(env,q,draft,full,"human",false);
 assert.deepEqual(credits.map(c=>[c.r.content.completed_proof_plan.plan.id,c.r.content.completed_proof_plan.lemmas,c.r.content.completed_proof_plan.basis,c.write("x")]),
  [[q.id,[{milestone:"m1",...lemma.target}],undefined,[]],[plans[1].id,[],"original_target",[]]]);
 const root=await accept(5,"investigation",{milestone:draft.content.milestone},{proof_award_status:"qualified_before_opening",kernel_replay:replay,...round},draft.content.relations,credits.map(c=>c.r));
 assert.equal(root.revision,draft.revision);
 // The step it was divided from is complete, and so is the last step of the other division of it.
 assert.deepEqual([done(mission.target,"m7"),done(q.target,"m2"),done(plans[1].target,"m2"),done(plans[1].target,"m1")],[[root.id,root.id],[root.id],[root.id],[]]);
 assert.deepEqual(await completedPlans(env,q,draft,full,"human",false),[],"a plan is completed once");
 const again=await make("investigation","urn:xeroth-atlas:investigation:"+uuid(9),credits[0].r.content);
 assert.throws(()=>db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,'{}',5)").run(again.id,again.revision,again.kind,"",canonical(again)),/UNIQUE/);
 const read=db.prepare("EXPLAIN QUERY PLAN SELECT id FROM ("+completionsSQL+") WHERE target=?").all("x").map(r=>r.detail);
 assert.equal(read.filter(d=>/^(SCAN|SEARCH) c USING INDEX completed_plans/.test(d)).length,2,read.join("\n"));
 if(process.env.ATLAS_PLAN_FIXTURE)writeFileSync(process.env.ATLAS_PLAN_FIXTURE,JSON.stringify(releases));
 db.close();
});
