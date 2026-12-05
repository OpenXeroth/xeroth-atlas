import { insist, sha } from "./record.mjs";
import benford from "../examples/benford-replay/receipt.json" with {type:"json"};
import heavy from "../examples/g2-mathlib-replay/receipt.json" with {type:"json"};

const images = {standard:benford.toolchain_image, mathlib:heavy.toolchain_image};
const name = /^[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*$/;

export async function fixedTheorem(theorem,source,profile="standard") {
  insist(typeof theorem==="string" && theorem.length<=240 && name.test(theorem),"Supply the fully qualified Lean theorem name");
  insist(Object.hasOwn(images,profile),"Unknown Lean proof environment");
  insist(typeof source==="string" && source.trim() && !source.includes("\0") && new TextEncoder().encode(source).length<=16384,"The fixed Lean statement must fit in 16 KiB");
  return {theorem,source,profile,toolchain_image:images[profile],sha256:await sha(source)};
}

export async function comparatorFor(fixed) {
  const frozen=await fixedTheorem(fixed.theorem,fixed.source,fixed.profile);
  insist(frozen.sha256===fixed.sha256 && frozen.toolchain_image===fixed.toolchain_image,"The published Lean target has changed",409);
  const config={challenge_module:"Challenge",solution_module:"Solution",theorem_names:[fixed.theorem],definition_names:[],
    permitted_axioms:["propext","Quot.sound","Classical.choice"],external_kernels:{nanoda:["/opt/lean/bin/nanoda_bin"]}};
  return {theorem:fixed.theorem,toolchain_image:fixed.toolchain_image,challenge_sha256:fixed.sha256,
    config_sha256:await sha(JSON.stringify(config)+"\n"),trusted_module_sha256:null};
}

export function workedValues(input) {
  const raw=String(input||"").trim();
  insist(/^-?\d{1,7}(?:\s*,\s*-?\d{1,7}){0,11}$/.test(raw),"Supply at most twelve comma-separated whole numbers for the worked example");
  const values=raw.split(",").map(Number);
  insist(values.every(v=>Math.abs(v)<=1000000),"Worked values must be between −1,000,000 and 1,000,000");
  return values;
}
