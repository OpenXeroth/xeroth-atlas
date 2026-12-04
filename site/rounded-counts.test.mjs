import test from "node:test";
import assert from "node:assert/strict";
import { checkTable, roundedRange } from "./rounded-counts.mjs";

test("bounded enumeration agrees with each endpoint under both rules", () => {
  for (const n of [1,2,5,8,19,50,123,999]) for (const s of [1,10,100]) {
    for (let p=0; p<=s; p++) for (const rule of ["up","either"]) {
      const counts=Array.from({length:n+1},(_,k)=>k).filter(k=>{
        const error=2*(s*k-p*n);
        return error>=-n && (rule==="up" ? error<n : error<=n);
      });
      const [a,b]=roundedRange(n,p,s,rule);
      assert.deepEqual(a>b ? [] : [a,b],counts.length ? [counts[0],counts.at(-1)] : []);
    }
  }
});
test("published digit-three table has disjoint integer totals even when either tie is allowed", () => {
  const groups="1644 0.125\n2155 0.113\n294 0.122\n1485 0.143\n5671 0.127";
  assert.deepEqual(checkTable(groups,"0.125","either"),{size:11249,impossible:[],
    subgroups:[1414,1422],pooled:[1401,1411],common:null});
  assert.deepEqual(checkTable("3 0.5\n4 0.5","0.5","up").impossible,[1]);
  assert.deepEqual(checkTable("2 0.50\n2 0.50","0.50","up").common,[2,2]);
  assert.throws(()=>checkTable("100000000 0.5\n2 0.50","0.5","up"));
});
