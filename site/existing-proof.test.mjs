import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {proofSearch,checkSearch} from "./existing-proof.mjs";

test("prior lookup binds two indexes and finds a proved statement under another name",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,kind,seq,body)");
  const env={DB:{batch:async rows=>rows.map(r=>r.run()),prepare(q){return {bind(...p){return {first:()=>db.prepare(q).get(...p),run:()=>db.prepare(q).run(...p)}}}}}};
  const check={theorem:"One.example",challenge_sha256:"a".repeat(64),blind_readback:{declaration_sha256:"b".repeat(64)}};
  const lookup=async(_,query)=>({snapshot:"c".repeat(40),more:false,results:query==="related"?[{id:"i",name:query,status:"Proved",environment:"e"}]:[]});
  const search=await proofSearch(env,check,["related"],lookup);
  assert.deepEqual(search.results.map(r=>r.query),["One.example","example","related"]);
  checkSearch(search);
  assert.throws(()=>checkSearch({...search,results:[{more:true}]}),/Narrow/);
  db.prepare("INSERT INTO revisions VALUES('proof','z','review_decision',2,?)").run(JSON.stringify({content:{referee_round:{verdict:"accept",
    prior_proof_qualification:{declaration_sha256:check.blind_readback.declaration_sha256},kernel_replay:{checks:[{challenge_sha256:"other"}]}}}}));
  const blocked=await proofSearch(env,check,[],lookup);
  assert.deepEqual(blocked.native_proof,{id:"proof",revision:"z"});
  assert.throws(()=>checkSearch(blocked),/already has a checked proof/);
  db.close();
});
