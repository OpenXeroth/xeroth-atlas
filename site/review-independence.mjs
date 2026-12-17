import { demand } from "./record.mjs";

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

// A referee is independent because Atlas assigned a different verified person. The basis records whether a model helped.
export function independentReview(proposal, form) {
  const reviewers=declaredModels(form.reviewer_models, "reviewer_models") ?? [];
  return {author_models:proposal.author_models ?? null,reviewer_models:reviewers,basis:reviewers.length ? "second_model" : "independent_person"};
}
