import {all,first,insist,sha,sql,words} from "./record.mjs";
import {esc,form,heading,hidden,link,page} from "./views.mjs";

export const agentSchema=`CREATE TABLE IF NOT EXISTS contributor_agent_keys(
  id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts(id),label TEXT NOT NULL,
  target TEXT NOT NULL,key_hash TEXT NOT NULL UNIQUE,issued_at TEXT NOT NULL,revoked_at TEXT)`;
const writes=new Set(["/actions/preview","/actions/submit","/actions/mission-preview","/actions/mission-submit"]);
export function isAgentRequest(req) {
  return req.headers.get("authorization")?.startsWith("Bearer atlas_agent_");
}
export function checkAgentRoute(req) {
  if (isAgentRequest(req)) insist(req.method==="POST" && writes.has(new URL(req.url).pathname),
    "Agent keys may only preview and submit research. Read public material without a key.",403);
}
export async function agentAccount(req,env) {
  const token=req.headers.get("authorization").slice(7);
  insist(/^atlas_agent_[a-f0-9]{64}$/.test(token),"Invalid agent key",403);
  await sql(env,agentSchema).run();
  const account=await first(env,`SELECT a.id,a.credit,'contributor' AS role,k.id AS agentKey,k.target AS agentTarget,
    (k.label NOT LIKE 'Connector (%' AND k.issued_at<'2026-12-22') AS legacyProducer
    FROM contributor_agent_keys k JOIN desk_accounts a ON a.id=k.owner WHERE k.key_hash=? AND k.revoked_at IS NULL
    AND a.disabled=0 AND a.id<>?`,await sha(token),env.MISSION_READER_ACCOUNT||"");
  insist(account,"Invalid or revoked agent key",403);
  return account;
}
// Recheck the grant inside the same SQLite write that records the contribution.
export const agentGrant="EXISTS(SELECT 1 FROM contributor_agent_keys k JOIN desk_accounts a ON a.id=k.owner WHERE k.id=? AND a.id=? AND a.disabled=0 AND k.revoked_at IS NULL AND (k.target='*' OR k.target=?))";
function personal(account) {
  insist(account && !account.agentKey && account.role!=="mission_reader","Sign in with your personal account",403);
}
export async function agentAction(env,account,path,data) {
  personal(account);
  await sql(env,agentSchema).run();
  if(path==="revoke-agent"){
    const changed=await sql(env,`UPDATE contributor_agent_keys SET revoked_at=COALESCE(revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=? AND owner=?`,data.agent_id,account.id).run();
    insist(changed.meta.changes,"Unknown agent key",404);
    return {id:data.agent_id,revoked:true};
  }
  const label=words(data.agent_label,"agent name",100),target=words(data.agent_target,"permitted research target",230);
  insist(target==="*" || target==="none" || target==="new" || /^urn:xeroth-atlas:[a-z_]+:[a-zA-Z0-9_.:-]+$/.test(target),"Choose all research contributions, new sources, or an Atlas record ID",422);
  const id=data.issue_request || crypto.randomUUID();
  insist(typeof id==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id),"Invalid key request ID",422);
  const token="atlas_agent_"+[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,"0")).join("");
  const issued=await sql(env,`INSERT INTO contributor_agent_keys(id,owner,label,target,key_hash,issued_at)
    VALUES(?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(id) DO NOTHING`,id,account.id,label,target,await sha(token)).run();
  if (!issued.meta.changes) {
    const prior=await first(env,"SELECT owner,label,target FROM contributor_agent_keys WHERE id=?",id);
    insist(prior?.owner===account.id && prior.label===label && prior.target===target,"This key request ID has already been used",409);
    return {id,label,target,issued_previously:true,message:"This key was already issued. If you did not retain it, revoke it and create a replacement."};
  }
  return {id,label,target,agent_key:token};
}
// A short label from the approval UUID. Never use any part of the credential.
export const connectionReference = id => "AT-" + id.slice(0,8).toUpperCase();

export async function agentPage(env,account) {
  personal(account);await sql(env,agentSchema).run();
  const keys=await all(env,"SELECT id,label,target,issued_at,revoked_at FROM contributor_agent_keys WHERE owner=? ORDER BY issued_at DESC",account.id);
  const current = keys.filter(k => !k.revoked_at);
  const previous = keys.filter(k => k.revoked_at);
  const show = k => {
    const connector = /^Connector \((drafts|submissions)( \+ reviews)?\): (.+)$/.exec(k.label);
    const permission = connector ? (connector[1] === "drafts" ? "Drafts" : "Submissions") +
      (connector[2] ? " and confidential reviews" : "") :
      k.target === "*" ? "All research targets" : k.target === "none" ? "No research submissions" : k.target;
    return '<article class=guide><h3>' + esc(connector?.[3] || k.label) + '</h3><p>' + esc(permission) +
      ' · Approved ' + esc(k.issued_at.slice(0,10)) + '</p>' +
      (k.revoked_at ? '<p>Disconnected ' + esc(k.revoked_at.slice(0,10)) + '</p>' :
        '<p>Connection reference <code>' + esc(connectionReference(k.id)) + '</code></p>' + form("revoke-agent",hidden("agent_id",k.id),"Disconnect assistant")) + '</article>';
  };
  return page("Manage connections", heading("Manage connections") +
    '<p>Signed in as <strong>' + esc(account.credit) + '</strong></p>' +
    (current.length ? '<p>These apps have your approval. Ask your assistant to run only <code>atlas_connection</code>. Match its reference, public name and permissions here before sharing work. Disconnecting stops future access and keeps previous submissions.</p>' + current.map(show).join("") :
      '<p>No assistants have access. Connect one to read public tasks and prepare drafts in chat.</p>') +
    '<p><a class=button href=/assistants>Connect an AI assistant</a></p>' +
    (previous.length ? '<details><summary>Past connections</summary>' + previous.map(show).join("") + '</details>' : '') +
    link("/account","Your account"),200,{"cache-control":"private,no-store"});
}
