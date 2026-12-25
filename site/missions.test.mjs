import { test } from "node:test";
import assert from "node:assert/strict";
import {statements} from "./lean-statement.fixture.mjs";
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
        formal_challenge:{theorem:"Atlas.example"},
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
  const graph={...form,milestone1_after:"3",milestone1_task:"Inspect the source found in milestone 3",milestone2_after:"1,3",milestone2_task:"Compare milestones 1 and 3",milestone3_task:"Inspect the source. Uses m2"};
  assert.deepEqual((await readMilestones(graph)).map(m=>m.depends_on||[]),[["m3"],["m1","m3"],[]]);
  await assert.rejects(readMilestones({...graph,milestone3_after:"2"}),/cycle/);
  await assert.rejects(readMilestones({...form,milestone1_evidence:"constructor"}),/evidence kinds/);
});

test("a step waits for another only when it says what it uses from it",async()=>{
  const form={milestone1_title:"Bound",milestone1_task:"Prove the bound.",milestone1_evidence:"argument",milestone1_done:"Every step follows.",
    milestone2_title:"Counterexample",milestone2_task:"Look for a counterexample in dimension 1.",milestone2_evidence:"counterexample",milestone2_done:"It meets every condition.",milestone2_after:"1"};
  await assert.rejects(readMilestones(form),e=>e.code==="lock_without_use" && e.field==="milestone2_after" && /does not say what it uses/.test(e.message));
  const [,second]=await readMilestones({...form,milestone2_task:"Show that the bound is attained. Uses milestone 1: the constant of the bound."});
  assert.deepEqual(second.depends_on,["m1"]);
  const [,open]=await readMilestones({...form,milestone2_after:""});
  assert.equal(open.depends_on,undefined);
});

test("a step that Atlas has unlocked no longer waits, and says so",async()=>{
  const {default:{steps}}=await import("../schemas/freed-steps-v1.json",{with:{type:"json"}});
  const x=steps.find(s=>s.step==="m3"),mission={milestones:["m1","m2","m3"].map((id,i,all)=>({id,title:id,task:"t",evidence:["argument"],done_when:"d",...(i?{depends_on:all.slice(0,i)}:{})}))};
  const held=milestonesOf({id:x.mission,revision:x.revision,content:{opportunity,mission}});
  assert.deepEqual(held.map(m=>m.depends_on||[]),[[],["m1"],["m1"]]);
  assert.deepEqual(held[2].freed,{from:["m2"],date:x.date,why:x.why});
  assert.deepEqual(milestonesOf({id:x.mission,revision:"f".repeat(64),content:{opportunity,mission}})[2].depends_on,["m1","m2"],"another version of the mission keeps its locks");
  const text=missionBrief({id:x.mission,revision:x.revision,title:"Q",statement:"S",disposition:"available",opportunity,milestones:[{...held[2],state:"open"}],mission_url:"https://atlas.xeroth.ai/missions/x"});
  assert.match(text,/Atlas unlocked this step on 2026-12-25\. It no longer waits for m2\./);
});

test("a step that accepts a Lean proof can name the records whose definitions the proof links, before anybody has stated it",async()=>{
  const form={milestone2_title:"Compare",milestone2_task:"Compare them",milestone2_evidence:"argument",milestone2_done:"Reviewed"};
  const statement="namespace Atlas.Scout\ntheorem same (n : Nat) : n + 0 = n := by sorry\nend Atlas.Scout\n";
  const lean={milestone1_title:"Prove the link",milestone1_task:"Prove it",milestone1_evidence:"lean_proof",milestone1_done:"The proof checks",
    milestone1_challenge:statement,milestone1_theorem:"Atlas.Scout.same",milestone1_example:"fun h => h 0"};
  const id="urn:xeroth-atlas:source:532bfc19-041c-f875-6953-05277e71e210";
  const [m]=await readMilestones({...form,...lean,milestone1_links:"equivalent_to "+id+"\nreduces_to "+id});
  assert.deepEqual(m.links,[{type:"equivalent_to",id},{type:"reduces_to",id}]);
  await assert.rejects(readMilestones({...form,...lean,milestone1_links:"same_as "+id}),/linked record is a line/);
  const [later]=await readMilestones({...form,...lean,milestone1_challenge:"",milestone1_theorem:"",milestone1_example:"",milestone1_links:"equivalent_to "+id});
  assert.deepEqual([later.links,later.formal_challenge],[[{type:"equivalent_to",id}],undefined]);
  await assert.rejects(readMilestones({...form,milestone1_title:"Argue",milestone1_task:"Argue it",milestone1_evidence:"argument",milestone1_done:"Read",milestone1_links:"equivalent_to "+id}),/accepts a Lean proof/);
});

// Every field the server insists on is a visible, labelled control: not a hidden input and not inside a closed details block.
test("the proposal page renders every required field visibly with a label", async () => {
  const { proposePage } = await import("./missions.mjs");
  const html = await (await proposePage({ id: "a" }, null)).text();
  const required = ["source", "locator", "field", "title", "question", "importance", "known", "classification_basis", "prior_queries", "prior_sources",
    "prior_scope", "prior_conclusion", "first_action", "distinguishing", "deliverable", "review_criteria", "prerequisites", "resources", "limits", "assistance",
    "milestone1_title", "milestone2_title",
    ...[1, 2].flatMap(n => ["task", "evidence", "done"].map(k => "milestone" + n + "_" + k))];
  const controls = new Map(), labelled = new Set(), open = [];
  for (const m of html.matchAll(/<(\/?)(details|label|input|textarea|select)\b([^>]*)>/g)) {
    const [, close, tag, attrs] = m;
    if (tag === "details") { close ? open.pop() : open.push(true); continue; }
    const name = /name="?([\w]+)"?/.exec(attrs)?.[1];
    if (tag === "label" && !close) { const f = /for="([^"]+)"/.exec(attrs)?.[1]; if (f) labelled.add(f); continue; }
    if (close || tag === "label") continue;
    if (name) controls.set(name, { hidden: /type=["']?hidden/.test(attrs), closed: open.length > 0, id: /\bid="([^"]+)"/.exec(attrs)?.[1], attrs });
  }
  const wrapped = n => new RegExp("<label>[^<]*(?:<span[^>]*>[^<]*</span>)?<(?:input|textarea|select)[^>]*name=\"?" + n + "\\b").test(html);
  for (const name of required) {
    const c = controls.get(name);
    assert.ok(c, name + " has a control");
    assert.ok(!c.hidden, name + " is not a hidden input");
    assert.ok(!c.closed, name + " is not inside a closed details block");
    assert.ok(/\brequired\b/.test(c.attrs), name + " is marked required");
    if (name === "resources") assert.ok(c.attrs !== undefined && /<textarea[^>]*name="resources"/.test(html), "resources is a multi-line field");
    assert.ok((c.id && labelled.has(c.id)) || wrapped(name), name + " has a label");
  }
});

test("a step that accepts a Lean proof is open for one when its statement is fixed, without editing a published mission",async()=>{
  const {milestonePack}=await import("./milestone-pack.mjs"),{square}=statements;
  const raw={id:"m1",title:"Check",task:"Prove the result",done_when:"Checked",evidence:["argument","lean_proof"]};
  const q={...question({milestones:[raw]}),id:"q",revision:"b".repeat(64)};
  q.content.sources=[];
  assert.ok(milestonesOf(question()).every(m=>!m.evidence.includes("lean_proof")));
  assert.deepEqual([milestonesOf(q)[0].evidence,milestonesOf(q)[0].unstated],[["argument"],true]);
  assert.deepEqual(raw.evidence,["argument","lean_proof"]);
  const proof={milestone:"m1",evidence_kind:"lean_proof"};
  assert.throws(()=>submittedMilestone(q,proof),{code:"statement_not_fixed"});
  await assert.rejects(milestonePack(q,"m1","lean_proof"),{code:"statement_not_fixed"});
  await assert.rejects(milestonePack(q,"m1","calculation"),{code:"evidence_kind_not_accepted"});
  // The statement is accepted on its own.
  const statement={id:"urn:s",revision:"c".repeat(64)},accepted=new Map([["m1",{formal_challenge:square.formal_challenge,statement}]]);
  assert.deepEqual(submittedMilestone(q,proof,accepted),{id:"m1",evidence_kind:"lean_proof"});
  const {body}=await milestonePack(q,"m1","lean_proof",[],accepted);
  assert.deepEqual([body.fixed_theorem.sha256,body.statement],[square.formal_challenge.sha256,statement]);
  assert.match(body.checks.join(" "),/published without a reviewer/);
  // Or it was fixed with the mission.
  raw.formal_challenge=square.formal_challenge;
  assert.deepEqual(submittedMilestone(q,proof),{id:"m1",evidence_kind:"lean_proof"});
});
