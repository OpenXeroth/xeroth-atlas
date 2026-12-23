import {all} from "./record.mjs";
import {interfaceText} from "./calculation-replay.mjs";

// Match only submissions by this contributor to this exact milestone revision.
// These references are navigation, never additional evidence or an access grant.
export async function companions(env,id,p){
  if(!p.milestone?.evidence_kind || !p.milestone.id || p.gap || !p.target?.id || !p.target.revision)return [];
  return all(env,`SELECT other.id,other.nonce AS revision,
      json_extract(other.proposal,'$.milestone.evidence_kind') AS kind
    FROM drafts d JOIN drafts other ON other.owner=d.owner AND other.id<>d.id
    WHERE d.id=? AND json_extract(other.proposal,'$.target.id')=?
      AND json_extract(other.proposal,'$.target.revision')=?
      AND json_extract(other.proposal,'$.milestone.id')=?
      AND json_extract(other.proposal,'$.milestone.evidence_kind')<>?
      AND json_type(other.proposal,'$.gap') IS NULL
    ORDER BY other.id`,id,p.target.id,p.target.revision,p.milestone.id,p.milestone.evidence_kind);
}

export function fixedTerms(p){
  const body=p.milestone?.pack?.body;
  if(!body || p.gap)return "";
  const spec=body.calculation_interface;
  return [
    "Use the task and completion test saved with this submission. A current task page can have different requirements.",
    "Assess the submitted evidence and its claims. Another evidence kind can be submitted separately. A companion's existence alone never satisfies a required step. Acceptance requires the whole completion test.",
    spec ? interfaceText(spec) : p.calculation_replay ?
      "The saved submission also specifies this input replay: "+JSON.stringify({inputs:p.calculation_replay.inputs,reference:p.calculation_replay.reference,tolerance:p.calculation_replay.tolerance}) :
      p.artifacts?.some(a=>a.purpose==="calculation") || p.milestone.evidence_kind==="calculation" ?
        "No additional callable function or changed input is prescribed by this pack. Apply any requirements written in the saved task itself." : ""
  ].filter(Boolean).join("\n");
}
