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
