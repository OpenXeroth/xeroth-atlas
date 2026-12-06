import {all,first,insist,sha,sql,words} from "./record.mjs";
import {esc,form,heading,hidden,link,page} from "./views.mjs";

const schema=`CREATE TABLE IF NOT EXISTS contributor_agent_keys(
  id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts(id),label TEXT NOT NULL,
  target TEXT NOT NULL,key_hash TEXT NOT NULL UNIQUE,issued_at TEXT NOT NULL,revoked_at TEXT)`;
const writes=new Set(["/actions/assisted-milestone","/actions/preview","/actions/submit","/actions/mission-preview","/actions/mission-submit"]);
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
  await sql(env,schema).run();
  const account=await first(env,`SELECT a.id,a.credit,'contributor' AS role,k.id AS agentKey,k.target AS agentTarget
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
  await sql(env,schema).run();
  if(path==="revoke-agent"){
    const changed=await sql(env,`UPDATE contributor_agent_keys SET revoked_at=COALESCE(revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=? AND owner=?`,data.agent_id,account.id).run();
    insist(changed.meta.changes,"Unknown agent key",404);
    return {id:data.agent_id,revoked:true};
  }
  const label=words(data.agent_label,"agent name",100),target=words(data.agent_target,"permitted research target",230);
  insist(target==="*" || target==="new" || /^urn:xeroth-atlas:[a-z_]+:[a-zA-Z0-9_.:-]+$/.test(target),"Choose all research contributions, new sources, or an Atlas record ID",422);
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
export async function agentPage(env,account) {
  personal(account);await sql(env,schema).run();
  const keys=await all(env,"SELECT id,label,target,issued_at,revoked_at FROM contributor_agent_keys WHERE owner=? ORDER BY issued_at DESC",account.id);
  return page("Research agent keys",heading("Research agent keys")+
    "<p>Your assistant can preview and submit research under your public credit. If an assistant key appears in chat, revoke it here and issue a replacement. Your sign-in passkey stays on your device.</p>"+
    form("issue-agent",hidden("issue_request",crypto.randomUUID())+'<label>Assistant name<input name="agent_label" maxlength=100 required></label><label>Permitted work<input name="agent_target" value="new" required></label><p>Enter an Atlas record ID, <code>new</code> for new sources, or <code>*</code> for all research contributions.</p>',"Create agent key")+
    keys.map(k=>"<section><h2>"+esc(k.label)+"</h2><p>"+esc(k.target)+" · issued "+esc(k.issued_at)+"</p>"+
      (k.revoked_at?"<p>Revoked "+esc(k.revoked_at)+"</p>":form("revoke-agent",hidden("agent_id",k.id),"Revoke assistant key"))+"</section>").join("")+
    link("/contribute","Contribution desk"),200,{"cache-control":"private,no-store"});
}
