import {first,insist,sql} from "./record.mjs";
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
export function assistantWorkPage(a,enabled){
  const instructions="When I say start, use the signed-in Atlas browser to choose an open milestone and read the mission page, its pinned task pack and accessible original sources. Work through the task. Check your assumptions, sources and examples. Atlas sends your submitted evidence to Gemini on Vertex for a separate science check. Record the models actually used and sources actually inspected. Use the completed-work form on /assistant-work to submit under my saved permission. Repair validation errors and retry. Report once with the mission, milestone, receipt, fixes and unresolved limits. Never invent evidence or claim acceptance from a received receipt.";
  return page("Work with your assistant",heading("Let your assistant submit milestone work")+
    "<p>Use an assistant that can operate the browser where you are signed in, or a connected assistant with a scoped Atlas key. A chat with read-only access can prepare work for you to submit.</p>"+
    (enabled ? form("milestone-consent",hidden("enable","no"),"Turn off delegated submission"):
      '<form id="assist-consent"><label><input required type="checkbox" name="licence" value="yes"> '+esc(licenceConsent)+'</label><button>Allow with my passkey</button><p role="status" id="status"></p></form><script type="module" src="/authorize-milestones.mjs"></script>')+
    (enabled ? "<h2>Start a run</h2><p>Give your assistant these instructions once, then say <strong>start</strong>.</p><textarea readonly rows=7 aria-label='Instructions for your assistant'>"+esc(instructions)+"</textarea>"+
    "<h2>Submit completed milestone work</h2><p>The assistant enters one evidence kind per submission. Use the fields in that milestone’s task pack. Include each file as an attachment field containing its exact text. Include author_models and describe your actual assistance in assistance (up to 1,000 characters).</p>"+
    '<form method="post" enctype="multipart/form-data" action="/actions/assisted-milestone"><label>Completed task (JSON)<textarea required name="submission" rows="5"></textarea></label><button>Submit with saved permission</button></form>' : "")+
    link("/missions","Browse missions"),200,{"cache-control":"private,no-store","content-security-policy":"default-src 'none'; connect-src 'self'; script-src 'self'; form-action 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
export function assistedInput(d){
  if(d.submission){
    try{d=JSON.parse(d.submission);}catch{insist(false,"Completed task must be valid JSON",422);}
  }
  insist(d && !Array.isArray(d) && typeof d==="object" && Object.values(d).every(v=>typeof v==="string"),"Use the named task fields with text values",422);
  insist(/^urn:xeroth-atlas:question:[a-f0-9-]{36}$/.test(d.target) && /^[a-f0-9]{64}$/.test(d.revision) && d.milestone && d.evidence_kind && /^[a-f0-9]{64}$/.test(d.pack_sha256),"Select a fixed mission, milestone, evidence kind and pack digest",422);
  insist(!d.task_type && !d.revise && !d.gap_reason && !d.gap_outcome && (!d.mode || d.mode==="investigation"),"Delegation covers original milestone submissions only",422);
  return d;
}
