import assert from "node:assert/strict";
import test from "node:test";
import {declaredModels, independentReview} from "./review-independence.mjs";
import {field} from "./views.mjs";

test("assigned reviews record the author's declared models and all of the referee's models, whatever the family",()=>{
  const author={author_models:declaredModels("GPT-5.6\nGoogle/Gemini-4")};
  const review={basis:"second_model",reviewer_models:"claude-opus-4",independence:"yes",disclosure:"I inspected the original data."};
  assert.deepEqual(independentReview(author,review).reviewer_models,["claude-opus-4"]);
  for(const model of ["Codex-5","o3","vertex/gemini-4","Claude-4\nGPT-6","unlisted-1"])
    assert.deepEqual(independentReview(author,{...review,reviewer_models:model}).reviewer_models,model.split("\n"));
  for(const model of ["none",""])
    assert.throws(()=>independentReview(author,{...review,reviewer_models:model}),{code:"reviewer_models_required"});
  assert.equal(independentReview({},review).author_models,null);
  assert.throws(()=>independentReview(author,{...review,independence:"no"}));
  assert.deepEqual(independentReview({}, {...review,basis:"independent_person",reviewer_models:""}).reviewer_models,[]);
  assert.throws(()=>independentReview(author,{...review,basis:"independent_person"}));
  for(const basis of ["unknown","self","operator"]) assert.throws(()=>independentReview(author,{...review,basis}));
  assert.deepEqual(independentReview({author_models:[]},review).author_models,[]);
  assert.throws(()=>declaredModels("none\nGemini"));
  assert.throws(()=>independentReview(author,{...review,reviewer_models:"bad;name"}),{code:"reviewer_models_invalid",field:"reviewer_models"});
});
test("form fields preserve browser validation only where the control is required",()=>{
  assert.match(field("field","Research field"),/ required /);
  assert.doesNotMatch(field("source_passage","Optional passage",true,"",false),/ required /);
});
