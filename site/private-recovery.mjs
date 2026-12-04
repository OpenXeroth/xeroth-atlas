import { requireGoogleJob } from "./google-job.mjs";
import { immutable } from "./publication.mjs";
import { insist, sha } from "./record.mjs";

export async function privateRecovery(req, env, resource) {
  const audience = env.NATIVE_ORIGIN + "/internal/recovery";
  await requireGoogleJob(req, env.PRIVATE_RECOVERY_GOOGLE_SUB, audience);
  insist(env.NATIVE_STATE === "active", "Native desk unavailable", 409);
  const headers = {"cache-control":"private,no-store","content-type":"application/octet-stream"};
  if (resource === "writer" || resource === "cases") {
    insist(req.method === "POST", "Use POST to create a recovery copy", 405);
    const source = resource === "writer" ? env.NATIVE_WRITER.getByName("atlas-native-science") :
      env.CASE_WRITER.getByName("atlas-scientific-cases");
    const data = JSON.stringify(await source.snapshot());
    const hash = await sha(data);
    const key = "backups/native/" + resource + "/" + hash + ".json";
    await immutable(env.STAGING, key, data);
    const copy = await env.STAGING.get(key);
    insist(copy, "Private recovery copy unavailable", 503);
    return new Response(copy.body, {headers:{...headers,"x-atlas-sha256":hash}});
  }
  const file = /^files\/([a-zA-Z0-9_-]{1,128})\/([a-f0-9]{64})$/.exec(resource);
  insist(req.method === "GET" && file, "Unknown recovery resource", 404);
  const obj = await env.STAGING.get("drafts/" + file[1] + "/" + file[2]);
  insist(obj, "Referenced evidence missing", 404);
  return new Response(obj.body, {headers:{...headers,"x-atlas-sha256":file[2]}});
}
