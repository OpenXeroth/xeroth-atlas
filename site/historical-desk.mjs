import { insist } from "./record.mjs";

// The read-only case index the corpus job copies; retired with the case desk.
export function caseService(env) {
  const service = env.PREVIEW_KEY ? env.CASE_PREVIEW_DESK : env.CASE_DESK;
  insist(service, "Case desk unavailable", 503);
  return service;
}
