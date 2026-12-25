import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {openingFaults,openingForAcceptance,proofOpeningQueue,receiveOpening} from "./proof-opening.mjs";
import {blindContributorPack} from "./blind-contributor.mjs";
import {checkerReport,statements} from "./lean-statement.fixture.mjs";
import {existingNativeProof} from "./existing-proof.mjs";
import {statementReport} from "./formal-statement.mjs";
import {sha} from "./record.mjs";

const nonce="a".repeat(64),library={index_current:true,snapshot:"b".repeat(40),results:[],more:false};
function desk(proposal){
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE drafts(id TEXT PRIMARY KEY,owner TEXT,nonce TEXT,proposal TEXT,status TEXT,feedback TEXT);CREATE TABLE revisions(id,revision,kind,seq,body);CREATE TABLE publications(id,seq,archived);
    CREATE TABLE referee_assignments(draft,revision,seat,reviewer,body,commitment);CREATE TABLE senior_reviews(draft,revision,reviewer,body,commitment);CREATE TABLE review_controls(owner,revision)`);
  db.prepare("INSERT INTO drafts VALUES('d','o',?,?,'received','')").run(nonce,JSON.stringify(proposal));
  const bound=q=>({bind:(...a)=>({first:async()=>db.prepare(q).get(...a)??null,all:async()=>({results:db.prepare(q).all(...a)}),run:()=>db.prepare(q).run(...a)})});
  const env={PREVIEW_KEY:"private",DB:{prepare:bound,batch:async rows=>rows.map(r=>r.run())}};
  return {db,env,draft:{id:"d",nonce}};
}
// A private installation looks up earlier proofs on the public site.
async function withLibrary(run){
  const real=globalThis.fetch;
  globalThis.fetch=async()=>Response.json(library);
  try{await run();}finally{globalThis.fetch=real;}
}
const proposal=(...keys)=>({mode:"mission",credit:"private author",milestones:keys.map((k,i)=>({id:"m"+(i+1),title:"Step",task:"Prove it",done_when:"Proved",evidence:["lean_proof"],formal_challenge:statements[k].formal_challenge,source_fidelity:{quote:"private passage"}}))});

test("the checker is given the texts to run and to read, and nothing about their author",async()=>{
  const {square}=statements,{db,env}=desk(proposal("square")),{items:[item,...more],...queue}=await proofOpeningQueue(env),[{texts,...statement}]=item.statements;
  assert.deepEqual([more,queue,item.id,item.nonce,statement],[[],{reading_instructions:await blindContributorPack(),next:null},"d",nonce,{id:"m1",formal_challenge:square.formal_challenge}]);
  const {check:{candidate_sha256,worked_instance:w}}=square;
  assert.deepEqual([await sha(texts.automatic),texts.example.theorem,await sha(texts.example.challenge),await sha(texts.example.solution),texts.blind],[candidate_sha256,w.receipt.theorem,w.challenge_sha256,w.solution_sha256,square.blind]);
  assert.ok(!JSON.stringify(item).includes("private"));
  db.prepare("INSERT INTO mission_proof_openings VALUES('d',?,'[]','hash')").run(nonce);
  assert.deepEqual((await proofOpeningQueue(env)).items,[]);
  const old=structuredClone(proposal("square"));delete old.milestones[0].formal_challenge.example;
  db.prepare("INSERT INTO drafts VALUES('old','o',?,?,'received','')").run(nonce,JSON.stringify(old));
  assert.deepEqual((await proofOpeningQueue(env)).items,[],"one without an example does not stop the others");
  await assert.rejects(proofOpeningQueue(env,-1),{status:400});
  db.close();
});

test("every statement of a revision needs its own tests before anybody can accept it",()=>withLibrary(async()=>{
  const p=proposal("square","means"),{db,env,draft}=desk(p),rows=[await checkerReport("square","m1"),await checkerReport("means","m2")],input={draft:"d",revision:nonce,results:rows};
  await assert.rejects(openingForAcceptance(env,draft,p),/awaits/);
  const change=(i,to)=>({...input,results:rows.map((r,k)=>k===i?{...r,...to}:r)});
  await assert.rejects(receiveOpening(env,{...input,results:rows.slice(1)}),/all fixed/);
  await assert.rejects(receiveOpening(env,change(0,{theorem:"Wrong"})),/differs/);
  await assert.rejects(receiveOpening(env,change(0,{candidate_sha256:"2".repeat(64)})),/another proof than Atlas's own/);
  await assert.rejects(receiveOpening(env,change(0,{challenge_export_sha256:null})),/exact Lean declaration/);
  await assert.rejects(receiveOpening(env,change(1,{blind_readback:rows[0].blind_readback})),/another statement/);
  await assert.rejects(receiveOpening(env,change(1,{worked_instance:rows[0].worked_instance})),/another example/);
  const {digest}=await receiveOpening(env,input);
  assert.deepEqual(await receiveOpening(env,input),{digest},"the same report again changes nothing");
  await assert.rejects(receiveOpening(env,change(0,{result_sha256:"3".repeat(64)})),/preflight changed/);
  const opened=await openingForAcceptance(env,draft,p);
  assert.deepEqual([opened.sha256,opened.checks.map(c=>[c.milestone,c.worked_instance.status,c.blind_readback.status,c.prior_search.results.length])],[digest,[["m1","verified","read",2],["m2","verified","read",2]]]);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='pending_science_decisions'").get().n,0,"a good statement waits for its reviewers");
  const text=(await statementReport(env,p,opened.checks)).join("\n");
  assert.match(text,/THE LEAN STATEMENT OddSum\.eq_square[\s\S]*It stands for step m1: Step[\s\S]*THE WORKED EXAMPLE[\s\S]*THE BLIND READING[\s\S]*d1 adds up the first n odd numbers/);
  assert.equal(await openingForAcceptance(env,draft,{mode:"mission",milestones:[]}),null);
  await assert.rejects(receiveOpening(env,{...input,revision:"0".repeat(64)}),/changed/);
  // Somebody else proves the same statement under another name in the meantime.
  db.prepare("INSERT INTO revisions VALUES('v','r','review_decision',1,?)").run(JSON.stringify({content:{referee_round:{verdict:"accept",prior_proof_qualification:{declaration_sha256:opened.checks[0].blind_readback.declaration_sha256}}}}));
  assert.ok(await existingNativeProof(env,opened.checks[0]));
  await assert.rejects(openingForAcceptance(env,draft,p),/since published a proof/);
  db.close();
}));

test("a statement that fails a test goes back to its author with what Lean said",()=>withLibrary(async()=>{
  const good=await checkerReport("square","m1"),faults=[
    ["trivial",await checkerReport("trivial","m1"),/Standard automation already proves doubled_positive/],
    ["square",{...good,status:"unsupported_statement",detail:"unknown identifier 'oddSum'"},/could not read the statement OddSum\.eq_square\.\nunknown identifier/],
    ["square",{...good,worked_instance:{...good.worked_instance,status:"unverified",receipt:undefined,detail:"type mismatch"}},/worked example does not prove[\s\S]*type mismatch/],
    ["square",{...good,blind_readback:{...good.blind_readback,status:"unusable_response",report:undefined}},/could not say what OddSum\.eq_square states/]];
  for(const [key,row,why] of faults){
    const p=proposal(key),{db,env,draft}=desk(p);
    await receiveOpening(env,{draft:"d",revision:nonce,results:[row]});
    assert.deepEqual({...db.prepare("SELECT draft,revision,verdict FROM pending_science_decisions").get()},{draft:"d",revision:nonce,verdict:"untestable"});
    assert.match(await openingFaults(env,draft),why);
    await assert.rejects(openingForAcceptance(env,draft,p),why);
    db.close();
  }
  const {db,env}=desk(proposal("trivial")),row=await checkerReport("trivial","m1");
  await assert.rejects(receiveOpening(env,{draft:"d",revision:nonce,results:[{...row,source:"-- not the proof"}]}),/does not match/);
  db.close();
}));
