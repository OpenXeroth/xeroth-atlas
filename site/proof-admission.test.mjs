import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {receiveProof,requiredProof,reviewedProofDigest} from "./proof-admission.mjs";
import {showRecord} from "./views.mjs";
import receipt from "../examples/benford-replay/receipt.json" with {type:"json"};

test("only the pinned mission, exact files and two expected kernels can clear a proof revision",async()=>{
 const db=new DatabaseSync(":memory:");
 const env={DB:{prepare(q){return{bind(...args){return{first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)};}};}}};
 db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce,status,proposal);CREATE TABLE revisions(id,revision,body)");
 const nonce="a".repeat(64),target={id:"mission",revision:"b".repeat(64)};
 const makeDraft=id=>({id,nonce});
 const f={target,milestone:{id:"m1",evidence_kind:"lean_proof"},artifacts:[{purpose:"proof",sha256:receipt.solution_sha256}]};
 db.prepare("INSERT INTO revisions VALUES(?,?,?)").run(target.id,target.revision,JSON.stringify({content:{mission:{milestones:[{id:"m1",task:"https://atlas.xeroth.ai/checks/lean/challenges/"+receipt.challenge_sha256,done_when:"Both kernels accept."}]}}}));
 for(const id of ["good","bad"])db.prepare("INSERT INTO drafts VALUES(?,?,'review',?)").run(id,nonce,JSON.stringify(f));
 const bound = {...f,proof_review_version:1};
 assert.equal(await reviewedProofDigest(env,makeDraft("good"),f),null);
 await assert.rejects(reviewedProofDigest(env,makeDraft("good"),bound),{status:409});
 const payload={draft:"good",revision:nonce,build:"00000000-0000-4000-a000-000000000000",result_sha256:"c".repeat(64),results:[receipt]};
 await assert.rejects(requiredProof(env,makeDraft("good"),f),{status:409});
 for(const change of [{solution_sha256:"0".repeat(64)},{challenge_sha256:"0".repeat(64)},{kernels:["Lean"]},{toolchain_image:"unversioned"}])
   await assert.rejects(receiveProof(env,{...payload,results:[{...receipt,...change}]}),{status:409});
 const references = {schema:"atlas.direct-lean-references/1",
   statement_definitions:{names:["Atlas.pairCount"],omitted:0},
   proof_theorems:{names:["Atlas.marginal"],omitted:1}};
 for (const invalid of [null, {...references,schema:"unknown"}, {...references,extra:true},
   {...references,statement_definitions:{names:["b","a"],omitted:0}},
   {...references,proof_theorems:{names:["a","a"],omitted:0}},
   {...references,proof_theorems:{names:["a"],omitted:-1}}]) {
   await assert.rejects(receiveProof(env,{...payload,results:[{...receipt,direct_references:invalid}]}),{status:409});
 }
 const newer = "newer";
 db.prepare("INSERT INTO drafts VALUES(?,?,'review',?)").run(newer,nonce,JSON.stringify(f));
 await receiveProof(env,{...payload,draft:newer,results:[{...receipt,direct_references:references}]});
 const replay = await requiredProof(env,makeDraft(newer),f);
 assert.deepEqual(replay.checks[0].direct_references,references);
 const view = showRecord({observations:[],record:{id:target.id,revision:target.revision,kind:"review_decision",
   content:{title:"Decision",body:"Checked",authors:[],contributors:[],relations:[],sources:[],artifacts:[],supersedes:[],
     referee_round:{kernel_replay:replay}}}});
 assert.match(view,/Definitions in the fixed statement[\s\S]*Atlas.pairCount/);
 assert.match(view,/Theorems used directly in the submitted proof[\s\S]*Atlas.marginal/);
 assert.match(view,/1 further name omitted/);
 const stored=await receiveProof(env,payload);
 assert.deepEqual(stored,await receiveProof(env,payload));
 await assert.rejects(reviewedProofDigest(env,makeDraft("good"),bound,"0".repeat(64)),{status:409});
 assert.equal(await reviewedProofDigest(env,makeDraft("good"),bound,stored.digest),stored.digest);
 assert.equal((await requiredProof(env,makeDraft("good"),f)).checks[0].solution_sha256,receipt.solution_sha256);
 await assert.rejects(receiveProof(env,{...payload,result_sha256:"0".repeat(64)}),{status:409});
 await receiveProof(env,{...payload,draft:"bad",results:[{solution_sha256:receipt.solution_sha256,verdict:"challenge_replay_unsuccessful"}]});
 await assert.rejects(requiredProof(env,makeDraft("bad"),f),/challenge_replay_unsuccessful/);
 await assert.rejects(receiveProof(env,{...payload,revision:"d".repeat(64)}),{status:409});
 db.close();
});

test("mission-defined targets pin exact source, qualified name and installed profile",async()=>{
  const {fixedTheorem,comparatorFor}=await import("./mission-theorem.mjs");
  const source="import Std.Tactic\ntheorem Custom.claim (n : Nat) : 2*n=n+n := by sorry\n";
  const fixed=await fixedTheorem("Custom.claim",source,"standard");
  const bound=await comparatorFor(fixed);
  assert.equal(bound.challenge_sha256,fixed.sha256);
  assert.equal(bound.theorem,"Custom.claim");
  const reference=await comparatorFor(await fixedTheorem(receipt.theorem,source,"standard"));
  assert.equal(reference.config_sha256,receipt.config_sha256);
  await assert.rejects(comparatorFor({...fixed,source:source+" "}),{status:409});
  await assert.rejects(comparatorFor({...fixed,toolchain_image:"untrusted"}),{status:409});
  await assert.rejects(fixedTheorem("a bad name",source,"standard"));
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
