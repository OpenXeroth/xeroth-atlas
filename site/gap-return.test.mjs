import test from "node:test";
import assert from "node:assert/strict";
import {gapReturn,gapReasons} from "./gap-return.mjs";
import {sha,canonical} from "./record.mjs";

test("each supported gap has distinct necessary evidence and its own immutable digest",async()=>{
  const milestone={id:"m1",evidence_kind:"dataset_reference"};
  for(const [reason,definition] of Object.entries(gapReasons)){
    const data={gap_reason:reason};
    for(const k of Object.keys(definition.fields))data["gap_"+k]=["locations","run_url"].includes(k)?"https://data.example/release/1":"Observation for "+k;
    const {sha256,...payload}=await gapReturn(data,milestone,false);
    assert.equal(sha256,await sha(canonical(payload)));
    assert.equal(payload.certificate,"first_verified_gap");
    for(const k of Object.keys(definition.fields))await assert.rejects(gapReturn({...data,["gap_"+k]:""},milestone,false));
    assert.equal((await gapReturn(data,milestone,true)).certificate,"none_for_proving");
    assert.equal((await gapReturn(data,{id:"m1",evidence_kind:"lean_proof"},false)).certificate,"none_for_proving");
  }
  await assert.rejects(gapReturn({gap_reason:"constructor"},milestone,false));
  await assert.rejects(gapReturn({gap_reason:"ambiguous_source",gap_passage:"Quoted passage",gap_first_reading:"Equal",gap_second_reading:"equal"},milestone,false));
});

test("the next person at a step reads what stopped the earlier ones and what is already published",async()=>{
  const {earlierLines}=await import("./missions.mjs"),revision="a".repeat(64);
  const step={faults:[{id:"urn:f",objections:["The base case is wrong."]}],
    gaps:[{id:"urn:g",revision,gap_reason:"missing_material",gap_evidence:{missing:"The table of rates",locations:["https://example.org/a","https://example.org/b"],observations:"Only a figure"}}],
    accepted_evidence:[{id:"urn:e",revision,title:"Upper bound",completed:1}],other_evidence:[{id:"urn:o",revision,title:"Lower bound",completed:0}],
    earlier:[{id:"urn:p",revision,title:"An old bound",completed:1,author_pair:1}]};
  const text=earlierLines(step).join("\n");
  for(const part of ["- The base case is wrong. Full reports:","- Required code or data is unavailable. The table of rates / https://example.org/a / https://example.org/b / Only a figure What would help: locate and verify the required code or data.",
    "“Upper bound”, accepted by two reviewers","“Lower bound”, not yet accepted by reviewers","“An old bound”, accepted only by its author’s own assistants"])assert.ok(text.includes(part),part+"\n"+text);
  assert.deepEqual(earlierLines({}),[]);
});
