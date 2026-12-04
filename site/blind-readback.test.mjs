import {test} from "node:test";
import assert from "node:assert/strict";
import {sha} from "./record.mjs";
import {checkedReadback,needsComparison} from "./blind-readback.mjs";

test("only an anonymous arithmetic declaration can carry a complete blind reading",async()=>{
  const declaration="theorem anonymous_target (v1 : Nat) : v1 ^ 5 % 5 = v1 % 5";
  const input={declaration,protocol:"atlas.blind-arithmetic-readback/1",model:"gemini-4-hydrogen",
    status:"read",declaration_sha256:await sha(declaration),instructions_sha256:"a".repeat(64),
    report:{reading:"For every natural number.",assumptions:"A natural number.",conclusion:"Equal residues.",limits:"Modulus five."}};
  assert.deepEqual(await checkedReadback(input),input);
  assert.equal(needsComparison([{blind_readback:input}]),true);
  await assert.rejects(checkedReadback({...input,declaration:declaration.replaceAll("v1","paperName")}),/Invalid blinded/);
  await assert.rejects(checkedReadback({...input,report:{reading:"Only part of the result"}}),/Incomplete/);
});
