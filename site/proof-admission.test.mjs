import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {byCheckers,byCheckersSQL,proofFault,receiveProof,requiredProof,reviewedProofDigest} from "./proof-admission.mjs";
import {disproofFiles} from "./lean-statement.mjs";
import {statements} from "./lean-statement.fixture.mjs";
import {showRecord} from "./views.mjs";

const nonce="a".repeat(64),{square,double}=statements,target={id:"mission",revision:"b".repeat(64)};
function desk(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY,owner,nonce,status,proposal,feedback);CREATE TABLE referee_assignments(draft,revision,seat,reviewer,body,commitment);CREATE TABLE senior_reviews(draft,revision,reviewer,body,commitment);CREATE TABLE review_controls(owner,revision)");
 const bound=q=>({bind:(...a)=>({first:async()=>db.prepare(q).get(...a)??null,all:async()=>({results:db.prepare(q).all(...a)}),run:()=>db.prepare(q).run(...a)})});
 const env={DB:{prepare:bound,batch:async rows=>rows.map(r=>r.run())}};
 return {db,env,add:(id,f)=>db.prepare("INSERT INTO drafts VALUES(?,'o',?,'received',?,'')").run(id,nonce,JSON.stringify(f)),queued:id=>db.prepare("SELECT verdict FROM pending_science_decisions WHERE draft=?").get(id)?.verdict};
}
const step=(fixed,receipt)=>({target,milestone:{id:"m1",evidence_kind:"lean_proof",pack:{body:{fixed_theorem:fixed}}},artifacts:[{purpose:"proof",sha256:receipt.solution_sha256}]});
const report=(draft,...results)=>({draft,revision:nonce,build:"00000000-0000-4000-a000-000000000000",result_sha256:"c".repeat(64),results});

test("a proof is settled by both checkers against the exact statement that Atlas fixed",async()=>{
 const {db,env,add,queued}=desk(),f=step(square.formal_challenge,square.proof_receipt),of=id=>({id,nonce}),good=square.proof_receipt;
 assert.ok(byCheckers(f));
 assert.ok(!byCheckers({...f,gap:{}}) && !byCheckers({...f,milestone:{...f.milestone,evidence_kind:"argument"}}));
 for(const id of ["good","bad","unbound"])add(id,id==="unbound"?{...f,milestone:{...f.milestone,pack:{body:{fixed_theorem:null}}}}:f);
 assert.deepEqual(db.prepare("SELECT id,"+byCheckersSQL("d")+" AS yes FROM drafts d ORDER BY id").all().map(r=>[r.id,r.yes]),[["bad",1],["good",1],["unbound",0]]);
 await assert.rejects(requiredProof(env,of("good"),f),{status:409});
 for(const change of [{solution_sha256:"0".repeat(64)},{challenge_sha256:"0".repeat(64)},{kernels:["Lean"]},{toolchain_image:"unversioned"},{theorem:"Another.theorem"},{solution_export_sha256:null}])
   await assert.rejects(receiveProof(env,report("good",{...good,...change})),{status:409},JSON.stringify(change));
 const references={schema:"atlas.direct-lean-references/1",statement_definitions:{names:["OddSum.oddSum"],omitted:0},proof_theorems:{names:["Nat.add_mul"],omitted:1}};
 for(const invalid of [null,{...references,schema:"unknown"},{...references,extra:true},{...references,statement_definitions:{names:["b","a"],omitted:0}},
   {...references,proof_theorems:{names:["a","a"],omitted:0}},{...references,proof_theorems:{names:["a"],omitted:-1}}])
   await assert.rejects(receiveProof(env,report("good",{...good,direct_references:invalid})),{status:409});
 const stored=await receiveProof(env,report("good",{...good,direct_references:references}));
 assert.deepEqual(await receiveProof(env,report("good",{...good,direct_references:references})),stored);
 assert.equal(queued("good"),"proved","nobody else is asked");
 const replay=await requiredProof(env,of("good"),f);
 assert.deepEqual([replay.checks[0].solution_sha256,replay.checks[0].direct_references],[good.solution_sha256,references]);
 const view=showRecord({observations:[],record:{id:target.id,revision:target.revision,kind:"review_decision",
   content:{title:"Decision",body:"Checked",authors:[],contributors:[],relations:[],sources:[],artifacts:[],supersedes:[],referee_round:{kernel_replay:replay}}}});
 assert.match(view,/Definitions in the fixed statement[\s\S]*OddSum\.oddSum[\s\S]*Theorems used directly in the submitted proof[\s\S]*Nat\.add_mul[\s\S]*1 further name omitted/);
 await assert.rejects(receiveProof(env,{...report("good",good),result_sha256:"0".repeat(64)}),{status:409});
 await receiveProof(env,report("bad",{solution_sha256:good.solution_sha256,verdict:"challenge_replay_unsuccessful",detail:"unsolved goals"}));
 assert.equal(queued("bad"),"unproved");
 await assert.rejects(requiredProof(env,of("bad"),f),/challenge_replay_unsuccessful/);
 assert.match(await proofFault(env,of("bad")),/the checkers do not accept it as a proof of the fixed statement\.\nunsolved goals/);
 await assert.rejects(receiveProof(env,report("unbound",good)),/needs a Lean proof/);
 await assert.rejects(receiveProof(env,{...report("bad",good),revision:"d".repeat(64)}),{status:409});
 db.close();
});

test("a disproof and a counterexample are checked first and then reviewed by two people",async()=>{
 const {db,env,add,queued}=desk(),files=disproofFiles(double.formal_challenge.source,double.disproof),r=double.disproof_receipt;
 const f={target,target_disproof:{statement:target,counterexample:{theorem:r.theorem,source:files.challenge,profile:"standard",toolchain_image:r.toolchain_image,sha256:r.challenge_sha256}},proof_review_version:1,artifacts:[{purpose:"proof",sha256:r.solution_sha256}]};
 add("d",f);add("refused",f);
 const draft={id:"d",nonce};
 await assert.rejects(reviewedProofDigest(env,draft,f),{status:409});
 const {digest}=await receiveProof(env,report("d",r));
 assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='pending_science_decisions'").get().n,0);
 assert.deepEqual((await requiredProof(env,draft,f)).disproof,target);
 await assert.rejects(reviewedProofDigest(env,draft,f,"0".repeat(64)),{status:409});
 assert.equal(await reviewedProofDigest(env,draft,f,digest),digest);
 await receiveProof(env,report("refused",{solution_sha256:r.solution_sha256,verdict:"build_failed"}));
 assert.equal(queued("refused"),"unproved");
 db.close();
});

test("a named prerequisite needs its own replay against the earlier accepted export",async()=>{
  const {prerequisiteReplays}=await import("./proof-prerequisites.mjs");
  const pin={id:"earlier",revision:"a".repeat(64),milestone:"m1"};
  const fixed={theorem:"Atlas.lemma",sha256:"b".repeat(64),toolchain_image:"pinned"};
  const earlier={theorem:fixed.theorem,challenge_sha256:fixed.sha256,toolchain_image:"pinned",challenge_export_sha256:"c".repeat(64)};
  const env={DB:{prepare:()=>({bind:()=>({first:()=>({
    record:JSON.stringify({content:{milestone:{id:"m1",pack:{body:{fixed_theorem:fixed}}}}}),
    decision:JSON.stringify({content:{referee_round:{kernel_replay:{checks:[earlier]}}}})
  })})})}};
  const proposal={milestone:{prerequisites:[pin]}};
  const proof={solution_sha256:"d".repeat(64),toolchain_image:"pinned",direct_references:{proof_theorems:{names:["Atlas.lemma"]}}};
  const base={prerequisite:pin,theorem:fixed.theorem,solution_sha256:proof.solution_sha256,challenge_sha256:fixed.sha256,
    build:"00000000-0000-4000-a000-000000000000",result_sha256:"e".repeat(64)};
  const positive={...base,status:"verified",challenge_export_sha256:earlier.challenge_export_sha256,solution_export_sha256:"f".repeat(64)};
  const negative={...base,status:"unestablished"};
  const check=items=>prerequisiteReplays(env,proposal,[proof],items);
  assert.deepEqual(await check([positive]),[positive]);
  assert.deepEqual(await check([negative]),[negative]);
  for(const altered of [{...negative,status:"verified"},{...positive,challenge_export_sha256:"0".repeat(64)},
    {...positive,solution_sha256:"0".repeat(64)},{...positive,prerequisite:{...pin,revision:"0".repeat(64)}}]){
    await assert.rejects(check([altered]),{status:409});
  }
  assert.deepEqual(await check(undefined),[]);
});
