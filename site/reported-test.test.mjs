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

test("Two-sided t probabilities enclose both printed Welch degrees and statistic",()=>{
  const broad=reportedTest("t 1.1 -2.00000000","<.28");
  const narrow=reportedTest("t 1.10 2.00000000","<.28");
  assert(broad.probability_range[0]<narrow.probability_range[0]);
  assert(broad.probability_range[1]>narrow.probability_range[1]);
  const near=reportedTest("t 12.30 0.00000000",">.99");
  assert(near.probability_range[0]<1 && near.probability_range[1]===1);
  assert.throws(()=>reportedTest("f 1.5 23 1.23","<.05"));
  assert.throws(()=>reportedTest("t 1000.01 2.0","<.05"));
});
