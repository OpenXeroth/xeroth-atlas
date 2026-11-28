import reference from "../examples/formalpedia-reference.json" with { type: "json" };
import { catalogueControl, first } from "./record.mjs";
export function hostedReference(env) {
  return env.REFERENCE_MODE === "upstream" ? reference : null;
}
export async function currentLibrary(env) {
  const r = hostedReference(env);
  if (r)
    return {
      snapshot: r.snapshot,
      generated: r.manifest.generated_at,
      observed_at: r.observed_at,
      manifest: JSON.stringify(r.manifest),
    };
  return first(catalogueControl(env), "SELECT * FROM library_current");
}
