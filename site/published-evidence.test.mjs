import test from "node:test";
import assert from "node:assert/strict";
import {earlierVersion} from "./published-evidence.mjs";

test("a review offered before Atlas kept what became of the earlier version keeps the sentence it was opened with",()=>{
  assert.equal(earlierVersion({id:"r",revision:"v",type:"explores"}).pack,"This result is already on the public record, and no referee has accepted it. Hold it to the same test as new work.");
});
