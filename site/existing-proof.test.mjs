import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {proofSearch,checkSearch} from "./existing-proof.mjs";

test("prior lookup binds two indexes and finds a proved alpha-renamed target",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,kind,seq,body)");
  const env={DB:{batch:async rows=>rows.map(r=>r.run()),prepare(q){return {bind(...p){return {first:()=>db.prepare(q).get(...p),run:()=>db.prepare(q).run(...p)}}}}}};
  const check={theorem:"One.example",challenge_sha256:"a".repeat(64),blind_readback:{declaration_sha256:"b".repeat(64)}};
  const lookup=async(_,query)=>({snapshot:"c".repeat(40),more:false,results:query==="related"?[{id:"i",name:query,status:"Proved",environment:"e"}]:[]});
  const search=await proofSearch(env,check,["related"],lookup);
  assert.deepEqual(search.results.map(r=>r.query),["One.example","example","related"]);
  checkSearch(search);
  assert.throws(()=>checkSearch({...search,results:[{more:true}]}),/Narrow/);
  const insert=db.prepare("INSERT INTO revisions VALUES(?,?,'review_decision',?,?)");
  db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run("mission","v","question",1,"{}");
  insert.run("first","x",1,JSON.stringify({content:{target:{id:"mission",revision:"v"},referee_round:{proof_opening:{checks:[{milestone:"m1",blind_readback:check.blind_readback}]}}}}));
  insert.run("proof","z",2,JSON.stringify({content:{referee_round:{verdict:"accept",kernel_replay:{target:{id:"mission",revision:"v"},milestone:"m1",checks:[{challenge_sha256:"other"}]}}}}));
  const blocked=await proofSearch(env,check,[],lookup);
  assert.deepEqual(blocked.native_proof,{id:"proof",revision:"z"});
  assert.throws(()=>checkSearch(blocked),/already has a checked proof/);
  db.close();
});
