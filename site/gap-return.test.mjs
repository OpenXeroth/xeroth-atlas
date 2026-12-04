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
