import test from "node:test";
import assert from "node:assert/strict";
import {missionReviewInput,missionReviewPack} from "./mission-review.mjs";
const input={mode:"mission",field:"Physics",target:{id:"source",revision:"1"},body:"Question",milestones:[{id:"m1",done_when:"Compare explicit intervals."}],
  proposal_pack_sha256:"pack",mission_referee_pack:1,opportunity:{prior_work_search:{sources:["published source"],queries:["specific query"]}}};
const review={review_input_pack:"pack",review_milestone:"m1",review_prior_source:"published source",review_prior_query:"specific query"};
test("proposal and evidence referee services bind an actual milestone and pack",async()=>{
  const a=await missionReviewInput(input,review);
  assert.equal(a.test.criterion,input.milestones[0].done_when);
  assert.equal(a.source.target,undefined);
  assert.equal((await missionReviewInput({...input,title:"Renamed"},review)).source.subject,a.source.subject);
  for(const change of [{review_milestone:"m3"},{review_input_pack:"old"},{review_prior_source:"different"},{review_prior_query:"unrun"}])
    await assert.rejects(missionReviewInput(input,{...review,...change}),{status:409});
  const p={mode:"investigation",target:input.target,field:"Physics",body:"Difference",method:"Summation",source:"source",locator:"table 1",artifacts:[{sha256:"evidence1"}],
    mission_referee_pack:1,milestone:{id:"m1",evidence_kind:"argument",pack:{sha256:"pack",body:{completion_test:"Compare both groups"}}}};
  const b=await missionReviewInput(p,review);
  assert.equal(b.test.task_type,26);
  assert.deepEqual(b.source.target,p.target);
  assert.notEqual((await missionReviewInput({...p,artifacts:[{sha256:"evidence2"}]},review)).source.subject,b.source.subject);
  assert.equal(await missionReviewInput({...input,mission_referee_pack:undefined},{}),null);
  assert.equal(await missionReviewInput({...p,gap:{}},review),null);
  assert.notEqual((await missionReviewPack(24)).sha256,(await missionReviewPack(26)).sha256);
});

test("a fidelity service binds the source, the statement, the blind reading and the mission assessment",async()=>{
  const p=structuredClone(input);
  const milestone=p.milestones[0], hash="c".repeat(64);
  milestone.source_fidelity={paper:"2002.05709v3",sha256:"a".repeat(64)};
  milestone.formal_challenge={sha256:hash};
  const opening={sha256:"b".repeat(64),checks:[{milestone:"m1",challenge_sha256:hash,status:"closure_unestablished",challenge_export_sha256:"e".repeat(64),
    worked_instance:{status:"verified"},prior_search:{},blind_readback:{status:"read",declaration_sha256:"d".repeat(64)}}]};
  const form={...review,fidelity_pack:(await missionReviewPack(7)).sha256,fidelity_milestone:"m1",
    readback_sha256:opening.sha256,source_comparison:"The per-anchor count is preserved.",
    fidelity_conclusion:"The count is directed for a fixed anchor.",fidelity_assumptions:"Each input has two views."};
  const result=await missionReviewInput(p,form,opening);
  assert.equal(result.test.task_type,7);
  assert.equal(result.test.mission_assessment.task_type,24);
  assert.equal(result.source.reference.challenge_sha256,hash);
  for(const change of [{readback_sha256:"changed"},{fidelity_milestone:"m2"},{review_input_pack:"changed"},{fidelity_pack:"old"}])
    await assert.rejects(missionReviewInput(p,{...form,...change},opening),{status:409});
  await assert.rejects(missionReviewInput(p,{...form,fidelity_conclusion:""},opening),{status:422});
  // The statement of a mission step is compared with the words of the step.
  const claim={id:"mission",revision:"f".repeat(64)},step={mode:"investigation",field:"Physics",target:claim,formal_statement:{claim,claim_sha256:"9".repeat(64),target:{id:"m1",formal_challenge:{sha256:hash}}}};
  const {reference}=(await missionReviewInput(step,form,opening)).source;
  assert.deepEqual([reference.mission,reference.milestone,reference.words_sha256,reference.paper],[claim,"m1","9".repeat(64),undefined]);
  await assert.rejects(missionReviewInput(step,{...form,fidelity_milestone:undefined,verdict:"accept"},opening),/Compare the fixed statement/);
});
