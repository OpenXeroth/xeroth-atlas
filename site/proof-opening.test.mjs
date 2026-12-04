import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {openingForAcceptance,receiveOpening} from "./proof-opening.mjs";
import receipt from "../examples/benford-replay/receipt.json" with {type:"json"};

test("an authenticated check is bound to every fixed milestone before the editor can open it",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...args){return {
    first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)}}}}}};
  db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce TEXT,proposal TEXT,status TEXT)");
  const proposal={mode:"mission",milestones:[{id:"m1",task:"https://atlas.xeroth.ai/checks/lean/challenges/"+receipt.challenge_sha256,done_when:"Check the theorem"}]};
  const nonce="a".repeat(64),draft={id:"d",nonce};
  db.prepare("INSERT INTO drafts VALUES(?,?,?,'review')").run("d",nonce,JSON.stringify(proposal));
  await assert.rejects(openingForAcceptance(env,draft,proposal),/awaits/);
  const input={draft:"d",revision:nonce,results:[{milestone:"m1",theorem:receipt.theorem,challenge_sha256:receipt.challenge_sha256,toolchain_image:receipt.toolchain_image,
    status:"closure_unestablished",build:"00000000-0000-4000-8000-000000000000",result_sha256:"1".repeat(64),candidate_sha256:"2".repeat(64)}]};
  await assert.rejects(receiveOpening(env,{...input,results:[]}),/all fixed/);
  await assert.rejects(receiveOpening(env,{...input,results:[{...input.results[0],theorem:"Wrong"}]}),/differs/);
  await assert.rejects(receiveOpening(env,{...input,results:[{...input.results[0],status:"closed",source:"-- not a proof",receipt}]}),/does not match/);
  const ok=await receiveOpening(env,input);
  assert.deepEqual(await receiveOpening(env,input),ok);
  const opened=await openingForAcceptance(env,draft,proposal);
  assert.equal(opened.sha256,ok.digest);
  assert.equal(opened.checks[0].status,"closure_unestablished");
  await assert.rejects(receiveOpening(env,{...input,revision:"0".repeat(64)}),/changed/);
  assert.equal(await openingForAcceptance(env,draft,{mode:"mission",milestones:[]}),null);
  db.close();
});
