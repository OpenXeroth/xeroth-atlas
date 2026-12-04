import test from "node:test";
import assert from "node:assert/strict";
import {missionReviewInput,missionReviewPack} from "./mission-review.mjs";
const input={mode:"mission",field:"Physics",target:{id:"source",revision:"1"},body:"Question",milestones:[{id:"m1",done_when:"Compare explicit intervals."}],
  proposal_pack_sha256:"pack",mission_referee_pack:1,opportunity:{prior_work_search:{sources:["published source"],queries:["specific query"]}}};
const review={review_input_pack:"pack",review_milestone:"m1",review_prior_source:"published source",review_prior_query:"specific query",
  review_independent_check:"I recalculated the two intervals from the unrounded input.",review_observation:"Only the second pair overlaps."};
test("proposal and evidence referee services bind an actual milestone and pack",async()=>{
  const a=await missionReviewInput(input,review);
  assert.equal(a.test.criterion,input.milestones[0].done_when);
  assert.equal(a.source.target,undefined);
  assert.equal((await missionReviewInput({...input,title:"Renamed"},review)).source.subject,a.source.subject);
  for(const change of [{review_milestone:"m3"},{review_input_pack:"old"},{review_prior_source:"different"},{review_prior_query:"unrun"}])
    await assert.rejects(missionReviewInput(input,{...review,...change}),{status:409});
  await assert.rejects(missionReviewInput(input,{...review,review_observation:""}),{status:422});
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
