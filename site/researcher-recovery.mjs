import {fields,first,insist,sha,sql} from "./record.mjs";
import {heading,page} from "./views.mjs";

const schema=`CREATE TABLE IF NOT EXISTS researcher_recoveries(
 owner TEXT PRIMARY KEY REFERENCES desk_accounts(id), digest TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL)`;
const locked=`a.disabled=0 AND a.role='contributor' AND NOT EXISTS
 (SELECT 1 FROM account_passkeys k WHERE k.owner=a.id AND k.rp=? AND k.revoked IS NULL)`;
export const recoveryGuard=`SELECT 1 FROM researcher_recoveries r JOIN desk_accounts a ON a.id=r.owner
 WHERE r.digest=? AND r.owner=? AND r.expires>unixepoch() AND ${locked}`;
const headers={"cache-control":"private,no-store","referrer-policy":"no-referrer"};

export async function issueRecovery(env,{owner,email,agent_id,digest}){
  insist(typeof digest==="string" && /^[0-9a-f]{64}$/.test(digest) && [owner,email,agent_id].every(x=>typeof x==="string" && x.length>0),"Invalid recovery request",400);
  const rp=new URL(env.NATIVE_ORIGIN).hostname;
  await sql(env,schema).run();
  const eligible=`SELECT a.id FROM desk_accounts a JOIN account_email_identities i ON i.owner=a.id
    JOIN contributor_agent_keys g ON g.owner=a.id WHERE a.id=? AND lower(i.email)=lower(?) AND g.id=? AND ${locked}`;
  const args=[owner,email,agent_id,rp];
  const [grant]=await env.DB.batch([
    sql(env,`INSERT INTO researcher_recoveries(owner,digest,expires) SELECT id,?,unixepoch()+86400 FROM (${eligible})
      WHERE 1 ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest,expires=excluded.expires`,digest,...args),
    sql(env,`UPDATE contributor_agent_keys SET revoked_at=COALESCE(revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      WHERE id=? AND owner IN (${eligible})`,agent_id,...args),
  ]);
  insist(grant.meta.changes,"Account, assistant key or lockout did not match",409);
  return {owner,agent_id,revoked:true};
}

async function lookup(env,digest,rp){
  await sql(env,schema).run();
  return first(env,`SELECT a.id,a.credit,i.email,r.digest AS recovery FROM researcher_recoveries r
    JOIN desk_accounts a ON a.id=r.owner JOIN account_email_identities i ON i.owner=a.id
    WHERE r.digest=? AND r.expires>unixepoch() AND ${locked}`,digest,rp);
}
export async function recoverySession(req,env){
  const token=/(?:^|;\s*)__Host-atlas_recovery=([0-9a-f]{64})(?:;|$)/.exec(req.headers.get("cookie")||"")?.[1];
  return token && lookup(env,await sha(token),new URL(req.url).hostname);
}
export async function recoveryPage(req,env){
  const {origin,hostname}=new URL(req.url);
  insist(origin===env.NATIVE_ORIGIN && env.NATIVE_STATE==="active","Use the Atlas account hostname",403);
  if(req.method==="GET")return page("Recover researcher access",heading("Recover your researcher account")+
    '<form method="post"><label>Account email<input name="email" type="email" required></label><label>Recovery code<input name="code" type="password" autocomplete="off" required maxlength="64"></label><button>Continue to replacement passkey</button></form>',200,headers);
  insist(req.method==="POST" && req.headers.get("origin")===origin,"Use the Atlas recovery form",403);
  if(env.INTAKE_LIMIT)insist((await env.INTAKE_LIMIT.limit({key:"recovery:"+(req.headers.get("cf-connecting-ip")||"local")})).success,"Too many requests",429);
  const {email,code}=await fields(req);
  insist(typeof code==="string" && /^[0-9a-f]{64}$/.test(code),"Invalid recovery code",403);
  const a=await lookup(env,await sha(code),hostname);
  insist(a && typeof email==="string" && a.email.toLowerCase()===email.trim().toLowerCase(),"Invalid or expired recovery code",403);
  return new Response(null,{status:303,headers:{...headers,location:"/account/passkeys","set-cookie":"__Host-atlas_recovery="+code+"; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Strict"}});
}
