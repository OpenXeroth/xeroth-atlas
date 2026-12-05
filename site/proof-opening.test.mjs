import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {openingForAcceptance,receiveOpening} from "./proof-opening.mjs";
import receipt from "../examples/benford-replay/receipt.json" with {type:"json"};

test("an authenticated check is bound to every fixed milestone before the editor can open it",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...args){return {
    first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)}}}}}};
  db.exec("CREATE TABLE assessments(draft TEXT,proposal_sha TEXT); CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce TEXT,proposal TEXT,status TEXT)");
  const proposal={mode:"mission",milestones:[{id:"m1",task:"https://atlas.xeroth.ai/checks/lean/challenges/"+receipt.challenge_sha256,done_when:"Check the theorem"}]};
  const nonce="a".repeat(64),draft={id:"d",nonce};
  db.prepare("INSERT INTO drafts VALUES(?,?,?,'review')").run("d",nonce,JSON.stringify(proposal));
  await assert.rejects(openingForAcceptance(env,draft,proposal),/awaits/);
  const input={draft:"d",revision:nonce,results:[{milestone:"m1",theorem:receipt.theorem,challenge_sha256:receipt.challenge_sha256,toolchain_image:receipt.toolchain_image,
    status:"closure_unestablished",build:"00000000-0000-4000-8000-000000000000",result_sha256:"1".repeat(64),challenge_export_sha256:receipt.challenge_export_sha256,candidate_sha256:"2".repeat(64)}]};
  await assert.rejects(receiveOpening(env,{...input,results:[]}),/all fixed/);
  await assert.rejects(receiveOpening(env,{...input,results:[{...input.results[0],theorem:"Wrong"}]}),/differs/);
  await assert.rejects(receiveOpening(env,{...input,results:[{...input.results[0],status:"closed",source:"-- not a proof",receipt}]}),/does not match/);
  await assert.rejects(receiveOpening(env,{...input,results:[{...input.results[0],challenge_export_sha256:null}]}),/exact Lean declaration/);
  const ok=await receiveOpening(env,input);
  assert.deepEqual(await receiveOpening(env,input),ok);
  const opened=await openingForAcceptance(env,draft,proposal);
  assert.equal(opened.sha256,ok.digest);
  assert.equal(opened.checks[0].status,"closure_unestablished");
  const legacy=opened.checks.map(({challenge_export_sha256,...rest})=>rest);
  const {canonical,sha}=await import("./record.mjs");
  const legacyBody=canonical(legacy);
  db.prepare("UPDATE mission_proof_openings SET body=?,digest=?").run(legacyBody,await sha(legacyBody));
  await assert.rejects(openingForAcceptance(env,draft,proposal),/verified Lean export/);
  db.prepare("INSERT INTO assessments VALUES(?,?)").run("d",nonce);
  await assert.rejects(receiveOpening(env,input),/preflight changed/);
  db.prepare("DELETE FROM assessments").run();
  assert.deepEqual(await receiveOpening(env,input),ok);
  await assert.rejects(receiveOpening(env,{...input,revision:"0".repeat(64)}),/changed/);
  assert.equal(await openingForAcceptance(env,draft,{mode:"mission",milestones:[]}),null);
  db.close();
});

test("the kernel queue includes planted fixed statements and withholds the paper, accounts and expected verdict",async()=>{
  const {proofOpeningQueue}=await import("./proof-opening.mjs");
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...args){return {
    all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)
  }}}}}};
  db.exec("CREATE TABLE assessments(draft TEXT,proposal_sha TEXT); CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce TEXT,proposal TEXT,status TEXT); CREATE TABLE review_controls(revision TEXT,expected TEXT)");
  const fixed={theorem:"Example.count",source:"theorem count : True := by sorry",profile:"standard",worked_values:[3]};
  const proposal={mode:"mission",credit:"private author",milestones:[{id:"m1",formal_challenge:fixed,source_fidelity:{quote:"private passage"}}]};
  db.prepare("INSERT INTO drafts VALUES(?,?,?,'review')").run("test","rev",JSON.stringify(proposal));
  db.prepare("INSERT INTO review_controls VALUES(?,?)").run("rev","reject");
  assert.deepEqual(await proofOpeningQueue(env),{items:[{id:"test",nonce:"rev",proposal:{mode:"mission",milestones:[{id:"m1",formal_challenge:fixed}]}}],next:null});
  db.prepare("INSERT INTO mission_proof_openings VALUES(?,?,?,?)").run("test","rev","[]","hash");
  assert.deepEqual(await proofOpeningQueue(env),{items:[],next:null});
  await assert.rejects(proofOpeningQueue(env,-1),{status:400});
  db.close();
});
