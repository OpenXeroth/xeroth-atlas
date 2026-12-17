import { insist, demand } from "./record.mjs";

export function declaredModels(value, field = "author_models") {
  if (value == null || value === "") return null;
  demand(typeof value === "string", field + "_invalid", field, null);
  demand(value.length <= 720, field + "_too_long", field, 720);
  if (value.trim().toLowerCase() === "none") return [];
  const names = value.trim().split(/\r?\n/).map(name=>name.trim());
  demand(names.length <= 8, field + "_too_many", field, 8);
  demand(names.every(name=>/^[a-z0-9][a-z0-9 ._:/-]{0,89}$/i.test(name) && name.toLowerCase() !== "none"), field + "_invalid", field, 90);
  return [...new Set(names)];
}

export function independentReview(proposal, form) {
  insist(form.basis==="independent_person" || form.basis==="second_model",
    "An assigned referee must independently inspect the evidence",422);
  insist(form.independence==="yes" && typeof form.disclosure==="string" && form.disclosure.trim(),
    "Confirm personal independence and disclose assistance or prior exposure",422);
  const authors=proposal.author_models ?? null;
  const reviewers=declaredModels(form.reviewer_models, "reviewer_models");
  if (form.basis==="independent_person") {
    insist(!reviewers?.length,"Select a model-assisted assessment when you used a model",422);
    return {author_models:authors,reviewer_models:[],basis:form.basis};
  }
  demand(reviewers?.length,"reviewer_models_required","reviewer_models",null);
  return {author_models:authors,reviewer_models:reviewers,basis:form.basis};
}
