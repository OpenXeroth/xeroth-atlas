import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {technicalReturn} from "./technical-return.mjs";
import {sha} from "./record.mjs";

test("only a digest-checked mechanical failure on the same draft revision authorises return", async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...p){return {first:()=>db.prepare(q).get(...p)}}}}}};
  const draft={id:"d",nonce:"one"};
  assert.equal(await technicalReturn(env,draft),null);
  db.exec("CREATE TABLE milestone_proof_receipts(draft,revision,body,digest)");
  const insert=db.prepare("INSERT INTO milestone_proof_receipts VALUES(?,?,?,?)");
  const body=JSON.stringify({objections:[{verdict:"challenge_replay_unsuccessful"}]});
  insert.run("d","two",body,await sha(body));insert.run("d","one",body,"wrong");
  assert.equal(await technicalReturn(env,draft),null);
  db.prepare("UPDATE milestone_proof_receipts SET digest=? WHERE revision='one'").run(await sha(body));
  assert.equal((await technicalReturn(env,draft)).digest,await sha(body));
  const good=JSON.stringify({checks:[{}]});
  db.prepare("UPDATE milestone_proof_receipts SET body=?,digest=? WHERE revision='one'").run(good,await sha(good));
  assert.equal(await technicalReturn(env,draft),null);db.close();
});

test("a statement that failed a test may be returned without its reviewers",async()=>{
 const db=new DatabaseSync(":memory:");
 const env={DB:{prepare(q){return {bind(...p){return {first:()=>db.prepare(q).get(...p)}}}}}};
 db.exec("CREATE TABLE mission_proof_openings(draft TEXT,revision TEXT,body TEXT,digest TEXT)");
 const good={theorem:"T",status:"closure_unestablished",worked_instance:{status:"verified"},blind_readback:{status:"read"}},draft={id:"draft",nonce:"rev",proposal:JSON.stringify({mode:"mission"})};
 for(const [change,why] of [[{},null],[{status:"closed"},/Standard automation/],[{status:"unsupported_statement"},/could not read/],[{worked_instance:{status:"unverified"}},/worked example/],[{prior_search:{native_proof:{id:"x"}}},/earlier accepted proof/]]){
   const body=JSON.stringify([good,{...good,...change}]);
   db.exec("DELETE FROM mission_proof_openings");
   db.prepare("INSERT INTO mission_proof_openings VALUES('draft','rev',?,?)").run(body,await sha(body));
   const found=await technicalReturn(env,draft,"closed");
   if(why)assert.match(found.reason,why);else assert.equal(found,null);
 }
 db.close();
});
