import { gapReasons } from "./gap-return.mjs";
import { demand, Failure } from "./record.mjs";
import { page } from "./views.mjs";

export const licenceConsent="I authorize my assistant to submit milestone research under my name and to confirm on my behalf that I may share the submitted prose under CC BY 4.0 and code and proofs under Apache-2.0. I can withdraw it by revoking the assistant on my account page.";
// The limits every milestone submission field is held to. The task text shows these and the desk enforces them.
import {learnedHelp} from "./open-question.mjs";
export const fieldLimits={learned:600,sources_opened:4000,title:180,finding:8000,method:8000,limits:8000,next:8000,locator:500,assistance:1000,author_models:720,effort:720};
export const attachmentLimits={count:6,bytes:2*1024**2,purposes:["proof","calculation","explanation","output"]};
// Delegated work covers milestone submissions. The revise tool names the submission it corrects itself, so a caller cannot send these fields. Every field is text.
export function assistedInput(d){
  demand(d && !Array.isArray(d) && typeof d==="object","fields_invalid","submission",null);
  for(const [k,v] of Object.entries(d))demand(typeof v==="string",k+"_not_text",k,null);
  demand(/^urn:xeroth-atlas:question:[a-f0-9-]{36}$/.test(d.target),"target_invalid","target",null);
  demand(/^[a-f0-9]{64}$/.test(d.revision),"revision_invalid","revision",64);
  demand(d.milestone,"milestone_required","milestone",null);
  demand(d.evidence_kind,"evidence_kind_required","evidence_kind",null);
  demand(/^[a-f0-9]{64}$/.test(d.pack_sha256),"pack_sha256_invalid","pack_sha256",64);
  for(const k of ["task_type","revise","gap_outcome"])demand(!d[k],"delegation_original_only",k,null);
  if(d.gap_reason){
    demand(Object.hasOwn(gapReasons,d.gap_reason),"gap_reason_invalid","gap_reason",null);
    for(const key of Object.keys(gapReasons[d.gap_reason].fields)){
      const field="gap_"+key;
      demand(d[field]?.trim(),"gap_evidence_required",field,null);
    }
  }
  else if(!d.learned?.trim())throw new Failure(422,"learned_required",{code:"learned_required",field:"learned",limit:fieldLimits.learned,explanation:learnedHelp});
  demand(!d.mode || d.mode==="investigation","delegation_original_only","mode",null);
  return d;
}
