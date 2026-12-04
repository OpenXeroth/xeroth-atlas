import {test} from "node:test";
import assert from "node:assert/strict";
import {checkedWorked} from "./worked-instance.mjs";
import example from "../tests/fixtures/arithmetic-instance.json" with {type:"json"};

test("worked arithmetic is bound to every premise, mission input and the fixed kernel policy",async()=>{
  const {reading,worked}=example;
  const result=await checkedWorked(worked,reading,[3]);
  assert.equal(result.status,"verified");
  await assert.rejects(checkedWorked(worked,reading,[0]),{status:409});
  await assert.rejects(checkedWorked({...worked,challenge:worked.challenge.replace("(2 ≤ v1) ∧ ","")},reading,[3]),{status:409});
  await assert.rejects(checkedWorked({...worked,solution:worked.solution.replace("candidate","unrelated")},reading,[3]),{status:409});
  await assert.rejects(checkedWorked({...worked,receipt:{...worked.receipt,config_sha256:"0".repeat(64)}},reading,[3]),{status:409});
});
