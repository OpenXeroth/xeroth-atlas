import { insist, demand, Failure } from "./record.mjs";

// The browser shows the message; the connector returns the fixed code, field and limit.
function rule(ok, message, code, field, extra) {
  if (!ok) throw new Failure(422, message, { code, field, limit: null, ...extra });
}

// Provider aliases and model variants within a family cannot be used as two independent readings.
const families = [
  ["OpenAI GPT", /^(?:(?:openai|chatgpt)[/: ])?(?:gpt|codex|o[134])(?:$|[-. 0-9])/i],
  ["Anthropic Claude", /^(?:anthropic[/: ])?claude(?:$|[-. 0-9])/i],
  ["Google Gemini", /^(?:(?:google|vertex)[/: ])?gemini(?:$|[-. 0-9])/i],
  ["Google Gemma", /^(?:google[/: ])?gemma(?:$|[-. 0-9])/i],
  ["Meta Llama", /^(?:(?:meta|meta-llama)[/: ])?llama(?:$|[-. 0-9])/i],
  ["DeepSeek", /^(?:deepseek-ai\/)?deepseek(?:$|[-. 0-9])/i],
  ["Qwen", /^(?:qwen\/)?qwen(?:$|[-. 0-9])/i],
];
export function declaredModels(value) {
  if (value == null || value === "") return null;
  demand(typeof value === "string", "author_models_invalid", "author_models", null);
  demand(value.length <= 720, "author_models_too_long", "author_models", 720);
  if (value.trim().toLowerCase() === "none") return [];
  const names = value.trim().split(/\r?\n/).map(name=>name.trim());
  demand(names.length <= 8, "author_models_too_many", "author_models", 8);
  demand(names.every(name=>/^[a-z0-9][a-z0-9 ._:/-]{0,89}$/i.test(name) && name.toLowerCase() !== "none"), "author_models_invalid", "author_models", 90);
  return [...new Set(names)];
}

function familyOf(name, field = "reviewer_models") {
  const family=families.find(([,pattern])=>pattern.test(name));
  rule(family,"Atlas cannot establish the model family of "+name+". A referee can review the evidence without a model.","model_family_unknown",field);
  // A name containing a second family could be a fine-tune or a combined reading.
  const words=name.split(/[ /:_-]+/).slice(1);
  rule(!families.some(([other,pattern])=>other!==family[0] && words.some(word=>pattern.test(word))),
    "Ambiguous model family. Record each model separately.","model_family_ambiguous",field);
  return family[0];
}
export function independentReview(proposal, form) {
  insist(form.basis==="independent_person" || form.basis==="second_model",
    "An assigned referee must independently inspect the evidence",422);
  insist(form.independence==="yes" && typeof form.disclosure==="string" && form.disclosure.trim(),
    "Confirm personal independence and disclose assistance or prior exposure",422);
  const authors=proposal.author_models ?? null;
  const reviewers=declaredModels(form.reviewer_models);
  if (form.basis==="independent_person") {
    insist(!reviewers?.length,"Select a model-assisted assessment when you used a model",422);
    return {author_models:authors,reviewer_models:[],basis:form.basis};
  }
  rule(Array.isArray(authors),"The author has not declared the models used for this revision. Review it directly or request a revised declaration.","author_models_undeclared","author_models");
  rule(reviewers?.length,"Identify each model used for this review","reviewer_models_required","reviewer_models");
  const used=new Set(authors.map(name=>familyOf(name,"author_models")));
  for(const reviewer of reviewers){
    const family=familyOf(reviewer);
    rule(!used.has(family),"The reviewer used "+reviewer+" and the author declared a model from the same model family, "+family,"model_family_conflict","models",{family});
  }
  return {author_models:authors,reviewer_models:reviewers,basis:form.basis};
}
