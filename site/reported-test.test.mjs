import { test } from "node:test";
import assert from "node:assert/strict";
import { reportedTest } from "./reported-test.mjs";
import { calculate } from "./numerical-evidence.mjs";

test("Printed precision and tail convention survive the evidence path",()=>{
  assert.equal(reportedTest("t 28 2.0","<.05").conclusion,"compatible");
  assert.equal(reportedTest("t 28 2.00","<.05").conclusion,"incompatible");
  assert.equal(reportedTest("t 28 -2.00","<.05").conclusion,"incompatible");
  assert.equal(reportedTest("f 2 56 1.203","<.001").conclusion,"incompatible");
  assert.equal(reportedTest("chi2 1 6.53","=.011").conclusion,"compatible");
  assert.equal(reportedTest("r 46 .34","=.03").tail,"two-sided");
  assert.throws(()=>reportedTest("r 46 1.01","=.03"));
  assert.throws(()=>reportedTest("F 0 30 8.1","<.05"));
  assert.throws(()=>reportedTest("z 2.1", "=.01junk"));
  const input={counts:"t 28 2.0",reported:"<.05",method:"reported-significance/v1",rule:"conventional-tails",expected:"compatible"};
  assert.deepEqual(calculate(input).output,{conclusion:"compatible",tail:"two-sided"});
  assert.throws(()=>calculate({...input,expected:"incompatible"}));
});
