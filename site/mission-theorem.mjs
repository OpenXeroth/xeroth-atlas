import {canonical,hex,insist,sha} from "./record.mjs";
import {readStatement} from "./lean-statement.mjs";
// The pinned images of each environment, the newest first. A statement keeps the one under which it was fixed.
import environments from "../scripts/lean-replay/environments.json" with {type:"json"};

export const images={standard:environments.standard[0],mathlib:environments.mathlib[0]};
const name=/^[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*$/;
const fits=(text,limit)=>typeof text==="string" && text.trim() && !text.includes("\0") && new TextEncoder().encode(text).length<=limit;

// A statement whose exact text is fixed. The example is the author's proof that every assumption can hold at once.
export async function fixedTheorem(theorem,source,profile="standard",example){
  insist(typeof theorem==="string" && theorem.length<=240 && name.test(theorem),"Supply the fully qualified Lean theorem name");
  insist(Object.hasOwn(images,profile),"Unknown Lean proof environment");
  insist(fits(source,16384),"The fixed Lean statement must fit in 16 KiB");
  const last=readStatement(source).theorem;
  insist(last===theorem,"The Lean statement ends with "+last+", and not with "+theorem);
  insist(example===undefined || fits(example,8192),"Supply the worked example: a Lean proof, of at most 8 KiB, that every assumption can hold at once");
  return {theorem,source,profile,toolchain_image:images[profile],sha256:await sha(source),...(example===undefined?{}:{example:example.trim()})};
}

// What a receipt for this text has to name.
export async function comparatorFor(fixed){
  insist(await sha(fixed.source)===fixed.sha256 && environments[fixed.profile]?.includes(fixed.toolchain_image),"The published Lean target has changed",409);
  const config={challenge_module:"Challenge",solution_module:"Solution",theorem_names:[fixed.theorem],definition_names:[],
    permitted_axioms:["propext","Quot.sound","Classical.choice"],external_kernels:{nanoda:["/opt/lean/bin/nanoda_bin"]}};
  return {theorem:fixed.theorem,toolchain_image:fixed.toolchain_image,challenge_sha256:fixed.sha256,
    config_sha256:await sha(JSON.stringify(config)+"\n"),trusted_module_sha256:null};
}
// Both checkers accepted a proof of exactly this statement in this environment.
export const passed=(r,target)=>r?.state==="checked" && r.theorem===target.theorem && r.toolchain_image===target.toolchain_image && r.challenge_sha256===target.challenge_sha256 &&
  r.config_sha256===target.config_sha256 && (r.trusted_module_sha256??null)===(target.trusted_module_sha256??null) && hex(r.solution_sha256) && hex(r.solution_export_sha256) &&
  hex(r.challenge_export_sha256) && (!target.challenge_export_sha256 || r.challenge_export_sha256===target.challenge_export_sha256) && canonical(r.kernels)===canonical(["Lean","Nanoda"]);
const kept=["state","theorem","kernels","toolchain_image","challenge_sha256","solution_sha256","challenge_export_sha256","solution_export_sha256","config_sha256"];
export const receiptOf=r=>({...Object.fromEntries(kept.map(k=>[k,r[k]])),trusted_module_sha256:r.trusted_module_sha256??null});
