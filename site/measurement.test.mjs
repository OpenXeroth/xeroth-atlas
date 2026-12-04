import {test} from "node:test";
import assert from "node:assert/strict";
import {intervalOutcome} from "./measurement.mjs";

test("Comparison retains all eighteen decimal places and both signed boundaries",()=>{
  assert.equal(intervalOutcome("1","0.999998","1.000044"),"inside_reported_interval");
  assert.equal(intervalOutcome("-999999999999999999.999999999999999998","-999999999999999999.999999999999999999","-999999999999999999.999999999999999998"),"inside_reported_interval");
  assert.equal(intervalOutcome("1.000000000000000002","1","1.000000000000000001"),"outside_reported_interval");
  assert.throws(()=>intervalOutcome("0","-.1","0.1"));
  assert.throws(()=>intervalOutcome("0","0","0"));
});
