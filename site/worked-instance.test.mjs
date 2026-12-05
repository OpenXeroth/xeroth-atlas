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

test("pointwise evidence binds truth, falsity, hypotheses and submitted values independently",async()=>{
  const {conclusionSources,checkedConclusion}=await import("./worked-instance.mjs");
  const {fixedTheorem,comparatorFor}=await import("./mission-theorem.mjs");
  const {sha}=await import("./record.mjs");
  const declaration="theorem anonymous_target (v1 : Int) (v2 : v1 < 0) : v1 * (v1+1) * (v1+2) % 18 = 0";
  const reading={status:"read",declaration,declaration_sha256:await sha(declaration)};
  const src=conclusionSources(declaration,[-3]);
  assert.match(src.challenge,/\(\(-3 : Int\) < 0\)/);
  const named="AtlasWorked.conclusion";
  const target=await fixedTheorem(named,src.challenge);
  const policy=await comparatorFor(target);
  const result={protocol:"atlas.worked-conclusion/1",status:"refuted_at_input",values:[-3],
    declaration_sha256:reading.declaration_sha256,challenge:src.challenge,solution:src.refuted_at_input,
    build:example.worked.build,result_sha256:example.worked.result_sha256,receipt:{...example.worked.receipt,
      theorem:named,config_sha256:policy.config_sha256,challenge_sha256:await sha(src.challenge),solution_sha256:await sha(src.refuted_at_input)}};
  assert.equal((await checkedConclusion(result,reading,[-3])).status,"refuted_at_input");
  for (const update of [{status:"holds"},{values:[3]},{challenge:src.challenge.replace(" < 0"," ≤ 0")},
    {status:"unsupported_values"},{status:"not_established"},{receipt:{...result.receipt,kernels:["Lean"]}}])
    await assert.rejects(checkedConclusion({...result,...update},reading,[-3]),{status:409});
});
