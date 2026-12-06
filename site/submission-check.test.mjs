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
