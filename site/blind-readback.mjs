import { canonical, hex, insist, sha } from "./record.mjs";

export async function checkedReadback(reading) {
  if (!reading) return null;
  const {protocol,model,status,declaration,instructions_sha256,declaration_sha256,report}=reading;
  insist(protocol==="atlas.blind-arithmetic-readback/1" && model==="gemini-4-hydrogen" &&
    ["read","unusable_response"].includes(status) && typeof declaration==="string" &&
    declaration.length<=16384 && /^theorem anonymous_target [\s\S]+$/.test(declaration) &&
    !/\b(?!theorem\b|anonymous_target\b|v[1-9][0-9]*\b|Nat\b|Int\b|True\b|False\b)[A-Za-z_]/.test(declaration) &&
    hex(instructions_sha256) && declaration_sha256===await sha(declaration),"Invalid blinded declaration or reader identity",409);
  const summary={protocol,model,status,declaration,declaration_sha256,instructions_sha256};
  if (status==="read") {
    insist(report && canonical(Object.keys(report).sort())===canonical(["assumptions","conclusion","limits","reading"]) &&
      Object.values(report).every(v=>typeof v==="string" && v.trim() && v.length<=2400),"Incomplete blinded reading",409);
    summary.report=report;
  }
  return summary;
}

export function needsComparison(checks) {
  return checks?.some(c=>c.blind_readback?.status==="read");
}
