import { test } from "node:test";
import assert from "node:assert/strict";
import { readMilestones, milestonesOf, missionBrief, submittedMilestone } from "./missions.mjs";

const opportunity = {
  importance: "Why",
  known_results: ["Known"],
  prior_work_search: {
    searched_at: "2026-11-29T00:00:00Z",
    sources: ["https://a.example"],
    queries: ["q"],
    scope: "s",
    conclusion: "c",
  },
  first_action: "First",
  distinguishing_result: "Change",
  prerequisites: ["p"],
  resources: "CPU",
  deliverable: "Deliver",
  review_criteria: "Check",
  limits: "Limits",
};
const question = (mission) => ({
  kind: "question",
  content: { opportunity, ...(mission ? { mission } : {}) },
});

test("questions without milestones use their first action and deliverable", () => {
  const m = milestonesOf(question());
  assert.deepEqual(
    m.map((x) => [x.id, x.task, x.done_when]),
    [
      ["m1", "First", "Change"],
      ["m2", "Deliver", "Check"],
    ],
  );
});

test("milestone submissions must name a milestone and an evidence kind it accepts", () => {
  const q = question({
    milestones: [
      {
        id: "m1",
        title: "T",
        task: "t",
        evidence: ["lean_proof"],
        done_when: "d",
      },
    ],
    proposed_by: { name: "n", kind: "person" },
    origin: "proposal",
  });
  assert.equal(submittedMilestone(q, {}), null);
  assert.deepEqual(
    submittedMilestone(q, { milestone: "m1", evidence_kind: "lean_proof" }),
    { id: "m1", evidence_kind: "lean_proof" },
  );
  assert.throws(() =>
    submittedMilestone(q, { milestone: "m1", evidence_kind: "argument" }),
  );
  assert.throws(() =>
    submittedMilestone(q, { milestone: "m2", evidence_kind: "lean_proof" }),
  );
  assert.throws(() =>
    submittedMilestone(
      { kind: "statement", content: {} },
      { milestone: "m1", evidence_kind: "lean_proof" },
    ),
  );
});

test("the brief states every milestone with its completion test", () => {
  const text = missionBrief({
    id: "urn:x",
    revision: "r",
    title: "Q",
    statement: "S",
    disposition: "available",
    opportunity,
    milestones: [
      {
        id: "m1",
        title: "T",
        task: "t",
        evidence: ["argument"],
        done_when: "proof",
        state: "open",
        depends_on: [],
      },
    ],
    mission_url: "https://atlas.xeroth.ai/missions/x",
  });
  assert.match(text, /### m1\. T \(open\)/);
  assert.match(text, /Done when: proof/);
});

test("a mission can reach every milestone even with forward references",async()=>{
  const form={};
  for(let i=1;i<=3;i++){
    for(const [key,value] of Object.entries({title:"Stage "+i,task:"Inspect the source",evidence:"argument",done:"Evidence reviewed"}))form["milestone"+i+"_"+key]=value;
  }
  const graph={...form,milestone1_after:"3",milestone2_after:"1,3"};
  assert.deepEqual((await readMilestones(graph)).map(m=>m.depends_on||[]),[["m3"],["m1","m3"],[]]);
  await assert.rejects(readMilestones({...graph,milestone3_after:"2"}),/cycle/);
  await assert.rejects(readMilestones({...form,milestone1_evidence:"constructor"}),/evidence kinds/);
});
