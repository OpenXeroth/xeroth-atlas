import { prepareControls } from "./review-controls.mjs";
import { assigned } from "./referee-round.mjs";
import { missionEvidence } from "./review-queue.mjs";
import { allowedText } from "./import-publication.mjs";
import { sha, bytes, insist, first, demand } from "./record.mjs";
import { immutable } from "./publication.mjs";
import {isReferee} from "./referee-fields.mjs";
import {validateSource} from "./python-source.mjs";
import {notPython} from "./calculation-replay.mjs";
export async function attachments(d) {
  const result = [];
  for (const k of Object.keys(d).filter((k) =>
    /^attachment\d+_text$/.test(k),
  )) {
    const n = Number(k.match(/\d+/)[0]);
    demand(n >= 1 && n <= 6, "attachments_too_many", "attachment", 6);
    const text = d[k];
    if (!text) continue;
    const purpose = d["attachment" + n + "_purpose"];
    demand(["proof", "explanation", "calculation", "output"].includes(purpose), "attachment_purpose_invalid", "attachment" + n + "_purpose", null);
    const data = bytes(text);
    demand(data.length <= 2 * 1024 ** 2, "attachment_too_large", "attachment" + n + "_text", 2 * 1024 ** 2, 413);
    await allowedText(purpose, text);
    // Atlas reruns Python 3 only, so a calculation in another language is refused before it is stored.
    if (purpose === "calculation") {
      const field="attachment"+n+"_text";
      demand(!notPython(text,false),"calculation_not_python",field,null);
      validateSource(text,field);
    }
    const h = await sha(data);
    demand(!result.some((x) => x.meta.sha256 === h), "attachment_duplicate", "attachment" + n + "_text", null);
    result.push({
      data, field:k,
      meta: {
        purpose,
        media_type: purpose === "explanation" ? "text/markdown" : "text/plain",
        bytes: data.length,
        sha256: h,
        license: purpose === "explanation" ? "CC-BY-4.0" : "Apache-2.0",
        url:
          "https://archive.atlas.xeroth.ai/objects/sha256/" +
          h.slice(0, 2) +
          "/" +
          h,
      },
    });
  }
  return result;
}
// A Lean file that Atlas built from what the author sent.
export async function proofFile(text) {
  const data=bytes(text), sha256=await sha(data);
  await allowedText("proof",text);
  return {data,meta:{purpose:"proof",media_type:"text/plain",bytes:data.length,sha256,license:"Apache-2.0",url:"https://archive.atlas.xeroth.ai/objects/sha256/"+sha256.slice(0,2)+"/"+sha256}};
}
// What a program printed when Atlas ran it, whole. Null when it was too long, was not text, or holds a dataset.
export const outputMeta=(sha256,size)=>({purpose:"output",media_type:"text/plain",bytes:size,sha256,license:"Apache-2.0",url:"https://archive.atlas.xeroth.ai/objects/sha256/"+sha256.slice(0,2)+"/"+sha256});
export async function outputFile(text,sha256,size) {
  if(typeof text!=="string" || !size || size>1_000_000)return null;
  const data=bytes(text);
  if(data.length!==size || await sha(data)!==sha256)return null;
  try{allowedText("output",text);}catch{return null;}
  return {data,meta:outputMeta(sha256,size)};
}
const staged = (owner, hash) => "drafts/" + owner + "/" + hash;
export async function stage(env, owner, files) {
  for (const f of files)
    await immutable(env.STAGING, staged(owner, f.meta.sha256), f.data);
}
export async function stagedAttachment(env,owner,a) {
  const object = await env.STAGING.get(staged(owner, a.sha256));
  insist(object, "Private evidence missing", 503);
  const data = await object.arrayBuffer();
  insist(
    data.byteLength === a.bytes && (await sha(data)) === a.sha256,
    "Evidence changed",
    409,
  );
  return data;
}
export async function admit(env, owner, files) {
  for (const a of files) {
    const data = await stagedAttachment(env,owner,a);
    await allowedText(
      a.purpose,
      new TextDecoder("utf-8", { fatal: true }).decode(data),
    );
    await immutable(
      env.STAGING,
      "objects/sha256/" + a.sha256.slice(0, 2) + "/" + a.sha256,
      data,
    );
  }
}
export async function privateFile(env, a, id, h) {
  const d = await first(
    env,
    "SELECT owner,status,proposal,nonce FROM drafts WHERE id=?",
    id,
  );
  const proposal = d && JSON.parse(d.proposal);
  if (a?.role==="mission_reader" && d) {
    await prepareControls(env);
    insist(!await first(env,"SELECT 1 FROM review_controls WHERE owner=? AND revision=?",d.owner,d.nonce),"Unknown draft file",404);
  }
  insist(
    a && d &&
      (a.id === d.owner || a.role === "editor" ||
        (isReferee(a) && ["received","screening","review"].includes(d.status) && await assigned(env,id,d.nonce,a.id)) ||
        (a.role === "mission_reader" && missionEvidence({ status: d.status, proposal }))) &&
      proposal.artifacts?.some((x) => x.sha256 === h),
    "Unknown draft file",
    404,
  );
  const obj = await env.STAGING.get(staged(d.owner, h));
  insist(obj, "Missing draft file", 404);
  return new Response(obj.body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "private,no-store",
      "content-security-policy": "default-src 'none'",
      "x-content-type-options": "nosniff",
    },
  });
}
