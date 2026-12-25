import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {canonical,sha} from "./record.mjs";
import {acceptFormalStatement,dropStatement,formalStatement,formalTargets,statedBefore,statementPack,statementsInTurn,statementsOf,stepWords} from "./formal-statement.mjs";
import {milestonesOf} from "./missions.mjs";
import {checkedExample,checkedReading,tested} from "./statement-checks.mjs";
import {checkerReport,statements} from "./lean-statement.fixture.mjs";

const {square,double}=statements,words=async(s,more={})=>({statement_pack_sha256:(await statementPack()).sha256,lean_theorem:s.formal_challenge.theorem,lean_source:s.formal_challenge.source,lean_environment:s.formal_challenge.profile,lean_example:s.formal_challenge.example,...more});
const search={protocol:"atlas.prior-proof-search/1",snapshot:"c".repeat(40),results:[],native_proof:null};
export async function testedCheck(key,milestone){
  const row=await checkerReport(key,milestone),fixed=statements[key].formal_challenge;
  return {...row,worked_instance:await checkedExample(row.worked_instance,fixed),blind_readback:await checkedReading(row.blind_readback,fixed.source),prior_search:search};
}
function desk(){
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce,status,proposal);CREATE TABLE publications(id TEXT PRIMARY KEY,seq INTEGER,archived);CREATE TABLE revisions(id,revision,kind,seq,body)`);
  const bound=q=>({bind:(...a)=>({first:async()=>db.prepare(q).get(...a)??null,all:async()=>({results:db.prepare(q).all(...a)}),run:()=>db.prepare(q).run(...a)})});
  return {db,env:{DB:{prepare:bound,batch:async rows=>rows.map(r=>r.run())}}};
}

test("the statement of a claim belongs to the recorded claim and its exact passage",async()=>{
  const receipt=JSON.parse(await readFile(new URL("../tests/fixtures/publisher-resnet-passage.json",import.meta.url)));
  const fingerprint=await sha(canonical(receipt));
  const record={kind:"investigation",content:{source_claim:{sha256:"c".repeat(64),receipt_sha256:fingerprint,paper:receipt.attestation.source.paper,quote:receipt.quote,offset:receipt.offset}}};
  const fields={mode:"investigation",target:{id:"claim",revision:"r"},source_passage_sha256:fingerprint};
  const form=await words(square,{source_passage:JSON.stringify(receipt)});
  const statement=await formalStatement({},form,fields,record);
  assert.deepEqual(formalTargets({formal_statement:statement}),[statement.target]);
  assert.deepEqual([statement.target.id,statement.target.source_fidelity.paper,statement.target.formal_challenge.sha256],["claim","1512.03385v1",square.formal_challenge.sha256]);
  for(const mismatch of [{mode:"correction"},{new_source:true},{source_passage_sha256:"0".repeat(64)}])
    await assert.rejects(formalStatement({},form,{...fields,...mismatch},record),{status:409});
  await assert.rejects(formalStatement({},{...form,lean_example:""},fields,record),/worked example/);
  await assert.rejects(formalStatement({},{...form,statement_pack_sha256:"old"},fields,record),{status:409});
});

test("a mission step is stated first, once, for its exact words, and its proof opens then",async()=>{
  const {db,env}=desk(),step={id:"m1",title:"The sum",task:"Prove Lemma 2",done_when:"Proved for every n",evidence:["argument","lean_proof"],depends_on:[]};
  const mission={kind:"question",id:"urn:xeroth-atlas:question:1",revision:"a".repeat(64),content:{title:"Sums",body:"Settle it",mission:{milestones:[step,{...step,id:"m2",evidence:["argument"]}]}}},target={id:mission.id,revision:mission.revision};
  const fields={mode:"investigation",target},form=await words(square,{statement_milestone:"m1"});
  const before=milestonesOf(mission,await statementsOf(env,mission));
  assert.deepEqual(before.map(m=>[m.unstated??false,m.evidence]),[[true,["argument"]],[false,["argument"]]]);
  await assert.rejects(formalStatement(env,{...form,statement_milestone:"m2"},fields,mission),/needs no statement/);
  await assert.rejects(formalStatement(env,{...form,statement_milestone:"m9"},fields,mission),/milestone_unknown/);
  const statement=await formalStatement(env,form,fields,mission);
  assert.deepEqual([statement.claim,statement.claim_sha256,statement.target.id,statement.target.source_fidelity],[target,await stepWords(step),"m1",undefined]);
  // One statement of a step waits at a time.
  db.prepare("INSERT INTO drafts VALUES('d','n','received',?)").run(JSON.stringify({mode:"investigation",formal_statement:statement}));
  await assert.rejects(formalStatement(env,form,fields,mission),/waiting for its reviews/);
  assert.equal((await formalStatement(env,{...form,revise:"d"},fields,mission)).target.id,"m1");
  assert.deepEqual([...await statementsInTurn(env,mission.id)],["m1"]);
  db.prepare("UPDATE drafts SET status='accepted'").run();
  // Two reviewers accept it.
  const opening={checks:[await testedCheck("square","m1")]},round={fidelity_confirmed:true,prior_search_confirmed:true,proof_opening:opening};
  assert.ok(tested(opening.checks[0]));
  for(const weak of [{...round,fidelity_confirmed:false},{...round,prior_search_confirmed:false},{...round,proof_opening:{checks:[{...opening.checks[0],status:"closed"}]}},{...round,proof_opening:{checks:[await testedCheck("double","m1")]}}])
    await assert.rejects(acceptFormalStatement(env,statement,weak),{status:409});
  const publish=(id,seq,content)=>{db.prepare("INSERT INTO publications VALUES(?,?,1)").run(id,seq);db.prepare("INSERT INTO revisions VALUES(?,?,'investigation',?,?)").run("urn:"+id,"r"+seq,seq,JSON.stringify({content}));};
  const write=await acceptFormalStatement(env,statement,round);
  publish("p1",1,{formal_statement:statement});write("p1").run();
  const now=milestonesOf(mission,await statementsOf(env,mission))[0];
  assert.deepEqual([now.unstated,now.evidence,now.formal_challenge.sha256,now.statement],[undefined,["argument","lean_proof"],square.formal_challenge.sha256,{id:"urn:p1",revision:"r1"}]);
  assert.equal(await statedBefore(env,statement),true);
  await assert.rejects(formalStatement(env,form,fields,mission),/fixed already/);
  await assert.rejects(acceptFormalStatement(env,statement,round),/accepted first/);
  assert.throws(()=>write("p1").run(),/UNIQUE/);
  // The statement holds for these words only.
  const reworded=structuredClone(mission);reworded.content.mission.milestones[0].done_when="Proved for n at most 10";
  assert.equal(milestonesOf(reworded,await statementsOf(env,reworded))[0].unstated,true);
  // A disproof takes it away, and the step can be stated again.
  publish("p2",2,{target_disproof:{statement:now.statement}});
  (await dropStatement(env,now.statement))("p2").run();
  assert.equal(milestonesOf(mission,await statementsOf(env,mission))[0].unstated,true);
  assert.equal((await formalStatement(env,await words(double,{statement_milestone:"m1"}),fields,mission)).target.formal_challenge.sha256,double.formal_challenge.sha256);
  db.close();
});
