import test from "node:test";
import assert from "node:assert/strict";
import {numericalEvidence,checkNumericalArtifact} from "./numerical-evidence.mjs";
test("the retained input, source and conclusion reproduce; changed evidence is refused",async()=>{
 for(const form of [
  {numeric_method:"fisher-exact/v1",numeric_counts:"3 1\n1 3",numeric_reported:"<0.05",numeric_rule:"greater",numeric_expected:"incompatible"},
  {numeric_method:"rounded-pooled-counts/v1",numeric_counts:"10 0.5\n10 0.5",numeric_reported:"0.50",numeric_rule:"either",numeric_expected:"compatible"}
 ]){
  const {file}=await numericalEvidence(form,"https://example.org/paper","Table 1");
  const receipt=JSON.parse(new TextDecoder().decode(file.data));
  assert.doesNotThrow(()=>checkNumericalArtifact(receipt));
  await assert.rejects(numericalEvidence({...form,numeric_expected:form.numeric_expected==="compatible"?"incompatible":"compatible"},"https://example.org/paper","Table 1"),{status:422});
  assert.throws(()=>checkNumericalArtifact({...receipt,output:{}}));
 }
});
