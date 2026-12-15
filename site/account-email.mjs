import {first,insist,sha,sql,words} from "./record.mjs";
import {heading,link,page} from "./views.mjs";
const identities=`CREATE TABLE IF NOT EXISTS account_email_identities(
  subject TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES desk_accounts(id),email TEXT NOT NULL)`;
const pending=`CREATE TABLE IF NOT EXISTS email_enrolments(digest TEXT PRIMARY KEY,subject TEXT NOT NULL,email TEXT NOT NULL,
  account_id TEXT NOT NULL,credit TEXT NOT NULL,expires INTEGER NOT NULL)`;
// The restricted preview opens accounts by invitation only, never by open email link.
export const emailLinks=env=>Boolean(env.ATLAS_EMAIL_AUTH_KEY && !env.PREVIEW_KEY);
const random=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,"0")).join("");
const headers={"cache-control":"private,no-store","referrer-policy":"no-referrer"};
async function prepare(env){await env.DB.batch([sql(env,identities),sql(env,pending)]);}
export async function emailEnrolment(req,env){
  const token=/(?:^|;\s*)__Host-atlas_enrol=([a-f0-9]{64})(?:;|$)/.exec(req.headers.get("cookie")||"")?.[1];
  if(!token || !(emailLinks(env) || env.ATLAS_RESEARCH_INVITES))return null;
  await prepare(env);
  const row=await first(env,"SELECT account_id AS id,credit,digest AS enrolment,subject,email FROM email_enrolments WHERE digest=? AND expires>unixepoch()",await sha(token));
  if(row?.subject.startsWith("invite:")){
    if(!activeInvite(env,row.subject.slice(7),row.email))return null;
  }else if(!emailLinks(env))return null;
  return row;
}
export function createEmailAccount(env,a,flowGuard,flowArgs){
  // Both the verified email and passkey challenge must still be live in the atomic write.
  const eligible=`SELECT e.* FROM email_enrolments e WHERE e.digest=? AND e.account_id=? AND e.expires>unixepoch()
    AND NOT EXISTS(SELECT 1 FROM account_email_identities old WHERE old.subject=e.subject OR lower(old.email)=lower(e.email)) AND EXISTS(${flowGuard})`;
  return [
    sql(env,`INSERT INTO desk_accounts(id,credit,role,key_hash) SELECT e.account_id,e.credit,'contributor',NULLIF(?, '') FROM (${eligible}) e`,random(),a.enrolment,a.id,...flowArgs),
    sql(env,`INSERT INTO account_email_identities(subject,owner,email)
      SELECT subject,account_id,email FROM email_enrolments WHERE digest=? AND account_id=?`,a.enrolment,a.id),
    sql(env,"DELETE FROM email_enrolments WHERE digest=?",a.enrolment),
  ];
}
async function google(env,method,body) {
  const res=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:"+method+"?key="+encodeURIComponent(env.ATLAS_EMAIL_AUTH_KEY),
    {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!res.ok){await res.body?.cancel();insist(false,method==="signInWithEmailLink"?"The email link has expired, was used, or belongs to a different address.":"The email provider could not send a sign-in link.",res.status===429?429:method==="signInWithEmailLink"?403:503);}
  return res.json();
}
function activeInvite(env,digest,email){
  const grants=JSON.parse(env.ATLAS_RESEARCH_INVITES || "[]");
  return grants.find(grant=>grant.digest===digest && grant.email===email &&
    Number.isSafeInteger(grant.expires) && grant.expires>Math.floor(Date.now()/1000));
}
export async function accountEmail(req,env){
  const invitation=new URL(req.url).pathname==="/account/invite";
  insist(invitation ? env.ATLAS_RESEARCH_INVITES : emailLinks(env),"Email enrolment is closed on this installation",404);
  const {origin,pathname}=new URL(req.url);insist(origin===env.NATIVE_ORIGIN,"Use your Atlas hostname",403);
  if(invitation && req.method==="GET")return page("Researcher invitation",heading("Accept your researcher invitation")+
    '<form id="atlas-invite"><label>Invited email address<input type="email" name="email" required></label><label>Invitation code<input name="code" required autocomplete="off" maxlength="64"></label><label>Public credit<input name="credit" required maxlength="100"></label><button>Continue to passkey registration</button></form><p role="status" id="status"></p><script src="/account-email.mjs" type="module"></script>',200,
    {...headers,"content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
  if(pathname==="/account/email" && req.method==="GET")return page("Register with email",heading("Register with email")+
    '<form id="atlas-email"><label>Email address<input required type="email" name="email" autocomplete=email></label><label id="credit">Public credit<input name="credit" maxlength=100></label><button>Send sign-in link</button></form><p id="status" role="status"></p>'+
    link("/account/passkeys","Sign in with an existing passkey")+'<script src="/account-email.mjs" type="module"></script>',200,
    {...headers,"content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'"}); 
  insist(req.method==="POST" && req.headers.get("origin")===origin && req.headers.get("content-type")?.split(";")[0]==="application/json","Use this Atlas origin",403);
  insist(invitation || pathname==="/account/email/send" || pathname==="/account/email/verify","Unknown email operation",404);
  const chunks=[];let length=0;for await(const part of req.body||[]){length+=part.length;insist(length<=4096,"Email request too large",413);chunks.push(part);}
  let data;try{data=JSON.parse(await new Blob(chunks).text());}catch{insist(false,"Invalid email request",400);}
  insist(data && typeof data==="object" && !Array.isArray(data),"Invalid email request",400);
  const email=words(data.email,"email address",254);
  insist(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"Supply an email address",422);
  if(env.INTAKE_LIMIT){for(const key of [req.headers.get("cf-connecting-ip")||"local",await sha(email.toLowerCase())]){
    const check=await env.INTAKE_LIMIT.limit({key:"email:"+key});insist(check.success,"Too many email requests",429);}}
  if(pathname.endsWith("/send")){
    await google(env,"sendOobCode",{requestType:"EMAIL_SIGNIN",email,continueUrl:origin+"/account/email",canHandleCodeInApp:true});
    return Response.json({sent:true},{headers});
  }
  const credit=words(data.credit,"public credit",100),code=words(data.code,"email sign-in code",1500);
  let result;
  let expires=Math.floor(Date.now()/1000)+600;
  if(invitation){
    const digest=await sha(code),address=email.toLowerCase();
    const grant=activeInvite(env,digest,address);
    insist(grant,"The invitation is invalid or has expired.",403);
    result={localId:"invite:"+digest,email:address};
    expires=Math.min(expires,grant.expires);
  }else result=await google(env,"signInWithEmailLink",{email,oobCode:code});
  insist(result.localId && result.email?.toLowerCase()===email.toLowerCase(),"Email verification failed",403);
  await prepare(env);
  if(await first(env,"SELECT owner FROM account_email_identities WHERE subject=? OR lower(email)=?",result.localId,result.email.toLowerCase()))
    return Response.json({existing:true},{headers});
  const token=random(),digest=await sha(token);
  await env.DB.batch([sql(env,"DELETE FROM email_enrolments WHERE expires<=unixepoch()"),sql(env,
    "INSERT INTO email_enrolments VALUES(?,?,?,?,?,?)",digest,result.localId,result.email,crypto.randomUUID(),credit,expires)]);
  return Response.json({enrol:true},{headers:{...headers,"set-cookie":"__Host-atlas_enrol="+token+"; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Strict"}});
}
