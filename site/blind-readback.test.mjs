import {test} from "node:test";
import assert from "node:assert/strict";
import {sha} from "./record.mjs";
import {checkedReadback,needsComparison} from "./blind-readback.mjs";

test("only an anonymous arithmetic declaration can carry a complete blind reading",async()=>{
  const declaration="theorem anonymous_target (v1 : Nat) : v1 ^ 5 % 5 = v1 % 5";
  const input={declaration,protocol:"atlas.blind-arithmetic-readback/1",model:"gemini-4-hydrogen",
    status:"read",declaration_sha256:await sha(declaration),instructions_sha256:'7ef062044a8b9a949ee2ddf42226f0f8a4299103a0a6ecf8d194b6cdf30c24aa',
    report:{reading:"For every natural number.",assumptions:"A natural number.",conclusion:"Equal residues.",limits:"Modulus five."}};
  assert.deepEqual(await checkedReadback(input),input);
  assert.equal(needsComparison([{blind_readback:input}]),true);
  await assert.rejects(checkedReadback({...input,declaration:declaration.replaceAll("v1","paperName")}),/Invalid blinded/);
  await assert.rejects(checkedReadback({...input,report:{reading:"Only part of the result"}}),/Incomplete/);
});

test("renaming preserves domains, assumptions, argument order and the original conclusion",async()=>{
  const {anonymousDeclaration}=await import("./anonymous-declaration.mjs");
  const source="import Std.Tactic\nnamespace Test\ntheorem estimate (a b : Int) (h : a < b) : a + 2 ≤ b := by sorry\nend Test\n";
  const expected="theorem anonymous_target (v1 v2 : Int) (v3 : v1 < v2) : v1 + 2 ≤ v2";
  assert.equal(anonymousDeclaration(source,"Test.estimate"),expected);
  for(const [before,after] of [["Int","Nat"],["a < b","a ≤ b"],["a + 2","b + 2"],["2 ≤","3 ≤"],["a b","b a"]])
    assert.notEqual(anonymousDeclaration(source.replace(before,after),"Test.estimate"),expected);
  assert.equal(anonymousDeclaration(source,"Unknown.estimate"),null);
  assert.equal(anonymousDeclaration(source.replace("a + 2","missing + 2"),"Test.estimate"),null);
});
