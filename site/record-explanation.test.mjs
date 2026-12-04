import {test} from "node:test";
import assert from "node:assert/strict";
import {anchorParagraphs,readExplanation} from "./record-explanation.mjs";
test("Explanation checks bind every paragraph to a unique extract and byte offset",()=>{
  const source={body:"An α particle has two protons.",limits:"Only the stated isotope."};
  const anchors=anchorParagraphs("There are two protons.\nThe statement has a limited scope.","body | two protons\nlimits | stated isotope",source);
  assert.equal(anchors[0].offset,Buffer.byteLength("An α particle has "));
  assert.throws(()=>anchorParagraphs("A.\nB.","body | two protons",source));
  assert.throws(()=>anchorParagraphs("A.","body | Two protons",source));
  assert.throws(()=>anchorParagraphs("A.","body | xyz",{body:"xyz and xyz"}));
  assert.throws(()=>readExplanation({sha256:"a",anchors},{explanation_sha256:"a",explanation_comparisons:"First only",explanation_scope:"Bounded"}));
});
