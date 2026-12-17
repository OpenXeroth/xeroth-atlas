import assert from "node:assert/strict";
import test from "node:test";
import {declaredModels, independentReview} from "./review-independence.mjs";
import {field} from "./views.mjs";

test("an assigned review records the models on both sides, and its basis is whether the referee used one",()=>{
  const author={author_models:declaredModels("GPT-5.6\nGoogle/Gemini-4")};
  assert.deepEqual(independentReview(author,{reviewer_models:"claude-opus-4\nGPT-6"}),
    {author_models:["GPT-5.6","Google/Gemini-4"],reviewer_models:["claude-opus-4","GPT-6"],basis:"second_model"});
  for(const none of ["","none",undefined])
    assert.deepEqual(independentReview(author,{reviewer_models:none}).basis,"independent_person");
  assert.equal(independentReview({},{reviewer_models:"o3"}).author_models,null);
  assert.throws(()=>declaredModels("none\nGemini"));
  assert.throws(()=>independentReview(author,{reviewer_models:"bad;name"}),{code:"reviewer_models_invalid",field:"reviewer_models"});
});
test("form fields preserve browser validation only where the control is required",()=>{
  assert.match(field("field","Research field"),/ required /);
  assert.doesNotMatch(field("source_passage","Optional passage",true,"",false),/ required /);
});
