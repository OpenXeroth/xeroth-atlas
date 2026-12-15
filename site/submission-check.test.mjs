import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {advanceCheck,checkReceipt} from "./submission-check.mjs";

test("a received milestone drives a leased check and only its exact revision shows the report",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...a){const stmt=db.prepare(q);return {
    all:()=>({results:stmt.all(...a)}),first:()=>stmt.get(...a),run:()=>({meta:stmt.run(...a)})};}};}}};
  db.exec("CREATE TABLE drafts(id,nonce,owner,status,proposal);CREATE TABLE revisions(id,revision,body)");
  const p={target:{id:"mission",revision:"pin"},milestone:{id:"m1"},author_models:["Claude"]};
  db.prepare("INSERT INTO drafts VALUES('d','n','owner','received',?)").run(JSON.stringify(p));
  db.prepare("INSERT INTO revisions VALUES('mission','pin',?)").run(JSON.stringify({content:{body:"Check the inequality"}}));
  const claim=()=>advanceCheck(env,{action:"claim"});
  db.prepare("INSERT INTO drafts VALUES('companion','n2','owner','accepted',?)").run(JSON.stringify({...p,milestone:{id:"m1",evidence_kind:"calculation"}}));
  const job=await claim();
  assert.equal(job.packet.companions[0].id,"companion");
  assert.equal(job.packet.mission,"Check the inequality");
  assert.deepEqual(await claim(),{});
  const save={...job,action:"save",status:"running",interaction:"v-1"};
  await assert.rejects(advanceCheck(env,{...save,lease:"stale"}),{status:409});
  await advanceCheck(env,save);
  db.exec("UPDATE submission_checks_v2 SET due=0");
  const poll=await claim();
  assert.equal(poll.interaction,"v-1");
  await advanceCheck(env,{...poll,action:"save",status:"completed",verdict:"corrections_needed",report:"x must be positive"});
  assert.deepEqual(await claim(),{});
  assert.match(await checkReceipt(env,{id:"d",nonce:"n",status:"received"},p),/x must be positive/);
  assert.doesNotMatch(await checkReceipt(env,{id:"d",nonce:"revised",status:"received"},p),/x must be positive/);
});

test("a finished Vertex interaction without an assessment is retried with a fresh interaction and counted",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...a){const stmt=db.prepare(q);return {
    all:()=>({results:stmt.all(...a)}),first:()=>stmt.get(...a),run:()=>({meta:stmt.run(...a)})};}};}}};
  db.exec("CREATE TABLE drafts(id,nonce,owner,status,proposal);CREATE TABLE revisions(id,revision,body)");
  const p={target:{id:"mission",revision:"pin"},milestone:{id:"m1"}};
  db.prepare("INSERT INTO drafts VALUES('d','n','owner','received',?)").run(JSON.stringify(p));
  db.prepare("INSERT INTO revisions VALUES('mission','pin',?)").run(JSON.stringify({content:{body:"Check it"}}));
  const claim=()=>advanceCheck(env,{action:"claim"});
  const job=await claim();
  assert.equal(job.attempts,0);
  await advanceCheck(env,{...job,action:"save",status:"running",interaction:"v-1"});
  db.exec("UPDATE submission_checks_v2 SET due=0");
  const poll=await claim();
  assert.equal(poll.interaction,"v-1");
  await advanceCheck(env,{...poll,action:"save",status:"retry",fresh:true,report:"Vertex ended the check with status failed"});
  db.exec("UPDATE submission_checks_v2 SET due=0");
  const again=await claim();
  assert.equal(again.interaction,null,"the finished interaction is dropped so a new one starts");
  assert.ok(again.packet,"the packet is sent again for the new interaction");
  assert.equal(again.attempts,1);
  // An ordinary retry (Vertex briefly unavailable) keeps the interaction and does not count.
  await advanceCheck(env,{...again,action:"save",status:"running",interaction:"v-2"});
  db.exec("UPDATE submission_checks_v2 SET due=0");
  const third=await claim();
  await advanceCheck(env,{...third,action:"save",status:"retry"});
  db.exec("UPDATE submission_checks_v2 SET due=0");
  const kept=await claim();
  assert.equal(kept.interaction,"v-2");assert.equal(kept.attempts,1);
  await advanceCheck(env,{...kept,action:"save",status:"failed",interaction:"v-2",report:"Vertex ended the check with status failed. Atlas tried 3 times."});
  assert.match(await checkReceipt(env,{id:"d",nonce:"n",status:"received"},p),/Vertex ended the check with status failed/);
});
