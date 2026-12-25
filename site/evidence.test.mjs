import assert from "node:assert/strict";
import {test} from "node:test";
import {claimStatus,checkStatus,sourceLink,artifactName,evidenceIndex,evidenceKind} from "./evidence.mjs";
import {contributionTask} from "./account-email.mjs";
import {notPython} from "./calculation-replay.mjs";

test("a missing method cannot credit a gap, including compound gap identifiers",()=>{
  for(const suffix of ["024","039c","1c035"]) for(const type of ["measurement","comparison","calculation","proof"]){
    const r={kind:type,key:"results/g"+suffix,fields:{claim:"c1",type,reason:"Missing"}};
    assert.equal(evidenceKind(r),"gap");
    assert.equal(checkStatus(r,"Proved")[0],"gap");
    assert.equal(r.kind,type);
  }
});
test("multi-claim evidence and mixed output keep every real link exactly once",()=>{
  const r={key:"results/o1",fields:{claim:"c1 c2, c1 none named"},evidence:[{key:"results/o1.check"}]};
  const output={key:"results/o1.check",fields:{},check_output:"A: REPRODUCED\nB: NOT REPRODUCED"};
  const index=evidenceIndex([r,output,...["c1","c2"].map(id=>({kind:"claim",key:"claims/"+id,fields:{}}))]);
  assert.equal(index.tests.size,2);
  for(const rows of index.tests.values()) assert.deepEqual(rows,[r]);
  assert.match(checkStatus(r,null,index)[1],/Mixed results/);
  assert.deepEqual(index.files(output),[r]);
  assert.equal(artifactName(output),"Check output");
  assert.equal(artifactName({key:"results/o1.py"}),"Python source");
  assert.equal(sourceLink({slug:"zenodo-123"},true)[0],"https://zenodo.org/records/123");
});
test("a proof that two checkers accepted says so, unless its target was disproved",()=>{
  const r={kind:"proof",key:"results/p1",fields:{type:"proof"},checked_by:{kernels:["Lean","Nanoda"],checked_at:"2026-12-25"}},index=evidenceIndex([r]);
  for(const proof of ["Proved",undefined])assert.deepEqual(checkStatus(r,proof,index),["proved","Proved in Lean · accepted by two checkers, Lean and Nanoda"]);
  assert.equal(checkStatus(r,"Disproved",index)[0],"error");
  assert.deepEqual(checkStatus({...r,checked_by:undefined},"Proved",index),["proved","Formal target marked proved"]);
});
test("only the selected public metadata field resumes, Python comments are harmless",()=>{
  const params=new URLSearchParams("record=new&task_type=35&metadata_field=locator.0&contact=private");
  assert.equal(contributionTask(params),"record=new&task_type=35&metadata_field=locator.0");
  params.append("metadata_field","title.0");
  assert.equal(contributionTask(params),"");
  assert.equal(notPython('# weight function w(x)\n"""\nfunction sample(x)\n"""\nprint(1)',false),null);
});

test("withdrawing a result does not withdraw the claim or hide an active check",()=>{
  const claim={fields:{}}, withdrawn=checkStatus({fields:{withdrawal:"Replaced"}}), gap=["gap","Could not check"];
  assert.deepEqual(claimStatus(claim,0,[withdrawn]),["none","No current check · prior checks withdrawn"]);
  assert.deepEqual(claimStatus(claim,0,[withdrawn,gap]),gap);
  assert.equal(claimStatus(claim,1,[withdrawn])[0],"error");
  assert.equal(claimStatus({fields:{withdrawal:"Superseded"}},0,[gap])[0],"withdrawn");
});
