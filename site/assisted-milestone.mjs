import {demand,first,insist,sql} from "./record.mjs";
import {form,heading,hidden,link,page,esc} from "./views.mjs";

const consentSchema="CREATE TABLE IF NOT EXISTS milestone_submission_consent(owner TEXT PRIMARY KEY REFERENCES desk_accounts(id),grant_id TEXT NOT NULL,enabled INTEGER NOT NULL,changed TEXT NOT NULL)";
export async function milestoneConsent(env,owner){
  await sql(env,consentSchema).run();
  return first(env,"SELECT grant_id,enabled FROM milestone_submission_consent WHERE owner=?",owner);
}
export async function setMilestoneConsent(env,account,d){
  insist(account?.role==="contributor" && !account.agentKey,"Sign in with your researcher account",403);
  insist(d.enable==="no" || (d.enable==="yes" && d.licence==="yes"),"Confirm the submission authority and licences",422);
  await sql(env,consentSchema).run();
  await sql(env,`INSERT INTO milestone_submission_consent VALUES(?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ON CONFLICT(owner) DO UPDATE SET grant_id=excluded.grant_id,enabled=excluded.enabled,changed=excluded.changed`,
    account.id,crypto.randomUUID(),Number(d.enable==="yes")).run();
}
export const licenceConsent="I authorize my assistant to submit milestone research under my name and to confirm on my behalf that I may share the submitted prose under CC BY 4.0 and code and proofs under Apache-2.0. I can turn this off here.";
// The limits every milestone submission field is held to. The task text shows these and the desk enforces them.
export const fieldLimits={title:180,finding:8000,method:8000,limits:8000,next:8000,locator:500,assistance:1000,author_models:720};
export const attachmentLimits={count:6,bytes:2*1024**2,purposes:["proof","calculation","explanation"]};
export function assistantWorkPage(a,enabled){
  return page("Work with your assistant",heading("Let your assistant submit milestone work")+
    (enabled ? "<p>Your assistant may submit milestone research under your name. Add <code>https://atlas.xeroth.ai/mcp</code> to Claude or Codex as a connector, approve it with your passkey, then say <strong>start</strong>.</p>"+form("milestone-consent",hidden("enable","no"),"Turn off delegated submission"):
      '<form id="assist-consent"><label><input required type="checkbox" name="licence" value="yes"> '+esc(licenceConsent)+'</label><button>Allow with my passkey</button><p role="status" id="status"></p></form><script type="module" src="/authorize-milestones.mjs"></script>')+
    link("/missions","Browse missions"),200,{"cache-control":"private,no-store","content-security-policy":"default-src 'none'; connect-src 'self'; script-src 'self'; form-action 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
// Delegated work covers milestone submissions. The revise tool names the submission it corrects itself, so a caller cannot send these fields. Every field is text.
export function assistedInput(d){
  demand(d && !Array.isArray(d) && typeof d==="object","fields_invalid","submission",null);
  for(const [k,v] of Object.entries(d))demand(typeof v==="string",k+"_not_text",k,null);
  demand(/^urn:xeroth-atlas:question:[a-f0-9-]{36}$/.test(d.target),"target_invalid","target",null);
  demand(/^[a-f0-9]{64}$/.test(d.revision),"revision_invalid","revision",64);
  demand(d.milestone,"milestone_required","milestone",null);
  demand(d.evidence_kind,"evidence_kind_required","evidence_kind",null);
  demand(/^[a-f0-9]{64}$/.test(d.pack_sha256),"pack_sha256_invalid","pack_sha256",64);
  for(const k of ["task_type","revise","gap_reason","gap_outcome"])demand(!d[k],"delegation_original_only",k,null);
  demand(!d.mode || d.mode==="investigation","delegation_original_only","mode",null);
  return d;
}
