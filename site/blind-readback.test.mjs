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
