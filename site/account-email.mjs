import {first,insist,sha,sql,words} from "./record.mjs";
import {heading,link,page,esc} from "./views.mjs";
import {signIn,googleClient} from "./researcher-login.mjs";
const identities=`CREATE TABLE IF NOT EXISTS account_email_identities(
  subject TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES desk_accounts(id),email TEXT NOT NULL)`;
const pending=`CREATE TABLE IF NOT EXISTS email_enrolments(digest TEXT PRIMARY KEY,subject TEXT NOT NULL,email TEXT NOT NULL,
  account_id TEXT NOT NULL,credit TEXT NOT NULL,expires INTEGER NOT NULL)`;
// Atlas sends its own sign-in link. Open sign-up needs ATLAS_EMAIL_ENROLMENT=open, set when the owner opens Atlas to the public;
// an installation with PREVIEW_KEY, such as the local rehearsal, opens accounts by invitation only.
export const emailLinks=env=>Boolean(env.CLAIM_EMAIL && env.CERTIFICATE_EMAIL_FROM && env.ATLAS_EMAIL_ENROLMENT==="open" && !env.PREVIEW_KEY);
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
// Keep only the public task. Consent resumes separately on the Atlas origin.
export function contributionTask(params){
  const record=params.get("record");
  if(record!=="new" && !/^urn:xeroth-atlas:[a-z_]{1,48}:[a-f0-9-]{36}$/.test(record))return "";
  const task=new URLSearchParams({record});
  for(const [key,pattern] of [["revision",/^[a-f0-9]{64}$/],["milestone",/^[a-zA-Z0-9_-]{1,64}$/],["task_type",/^[0-9]{1,3}$/]]){
    if(!params.has(key))continue;
    if(!pattern.test(params.get(key)))return "";
    task.set(key,params.get(key));
  }
  if (task.get("task_type") === "35" && params.has("metadata_field")) {
    const value = params.get("metadata_field");
    if (params.getAll("metadata_field").length !== 1 ||
        !/^(?:title\.0|(?:author|locator|contributor)\.(?:0|[1-9]\d{0,5}))$/.test(value)) return "";
    task.set("metadata_field", value);
  }
  return task.toString();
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
    {...headers,"content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
  if(req.method==="GET" && pathname==="/account/email")return loginPage(req,env);
  if(req.method==="GET" && pathname==="/account/email/google" && googleClient(env)){
    // Never run the Google library on a page containing a password, email link or consent request.
    // Google validates the embedding origin. Share no path or query. Allow only
    // the widget's two inline styles on this isolated page, never inline scripts.
    return page("Continue with Google",heading("Choose your Google account")+
      '<div id="google-button"></div><p role="status" id="status">Loading Google…</p>'+
      link("/account/email","Use email instead")+'<script src="/google-login.mjs" type="module"></script>',200,
      {...headers,"referrer-policy":"strict-origin","cross-origin-opener-policy":"same-origin-allow-popups",
        "content-security-policy":"default-src 'none'; script-src 'self' https://accounts.google.com/gsi/client; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; style-src 'self' https://accounts.google.com/gsi/style 'sha256-88QphsXJQwxKP9xXR175ZSMzpaq6Swzj9u3QQ+G2Wig='; style-src-attr 'unsafe-hashes' 'sha256-qhuPdMIyitsie5l+rVqi1rLMM5kKX8GH2i6ece7IvkY='; font-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
  }
  insist(req.method==="POST" && req.headers.get("origin")===origin && req.headers.get("content-type")?.split(";")[0]==="application/json","Use this Atlas origin",403);
  const chunks=[];let length=0;for await(const part of req.body||[]){length+=part.length;insist(length<=12288,"Email request too large",413);chunks.push(part);}
  let data;try{data=JSON.parse(await new Blob(chunks).text());}catch{insist(false,"Invalid email request",400);}
  insist(data && typeof data==="object" && !Array.isArray(data),"Invalid email request",400);
  if(!invitation){
    const op=pathname.slice("/account/email/".length);
    await sql(env,identities).run();
    return signIn(req,env,op,data,typeof data.task==="string" && contributionTask(new URLSearchParams(data.task)));
  }
  const email=words(data.email,"email address",254);
  insist(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"Supply an email address",422);
  if(env.INTAKE_LIMIT){for(const key of [req.headers.get("cf-connecting-ip")||"local",await sha(email.toLowerCase())]){
    const check=await env.INTAKE_LIMIT.limit({key:"email:"+key});insist(check.success,"Too many email requests",429);}}
  const credit=words(data.credit,"public credit",100),code=words(data.code,"email sign-in code",1500);
  const hash=await sha(code),address=email.toLowerCase();
  const grant=activeInvite(env,hash,address);
  insist(grant,"The invitation is invalid or has expired.",403);
  const result={localId:"invite:"+hash,email:address};
  const expires=Math.min(Math.floor(Date.now()/1000)+600,grant.expires);
  await prepare(env);
  function complete(result,enrolment){
    const response=Response.json(result,{headers});
    if(enrolment)response.headers.append("set-cookie","__Host-atlas_enrol="+enrolment+"; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Strict");
    return response;
  }
  if(await first(env,"SELECT owner FROM account_email_identities WHERE subject=? OR lower(email)=?",result.localId,result.email.toLowerCase()))
    return complete({existing:true});
  const token=random(),digest=await sha(token);
  await env.DB.batch([sql(env,"DELETE FROM email_enrolments WHERE expires<=unixepoch()"),sql(env,
    "INSERT INTO email_enrolments VALUES(?,?,?,?,?,?)",digest,result.localId,result.email,crypto.randomUUID(),credit,expires)]);
  return complete({enrol:true},token);
}

export function loginPage(req,env,assistant){
  const params=new URL(req.url).searchParams;
  const next=assistant?"/authorize"+new URL(req.url).search:params.get("next");
  const task=assistant?"":contributionTask(params);
  const suffix=task?"?"+task:(next==="/account/agents" || next==="/review-desk" || next?.startsWith("/authorize?"))?"?next="+encodeURIComponent(next):"";
  return page("Sign in to Atlas",'<section class="signin">'+heading("Sign in to Atlas")+
    (assistant?'<p id="assistant-request">Sign in to review the request from <strong>'+esc(assistant)+'</strong>. You choose what to share before connecting.</p>':'')+
    '<p>Read how Atlas uses your <a href="/privacy">account and research data</a> and the <a href="/terms">participation terms</a>.</p>'+
    '<div id="choices">' +(googleClient(env)?'<button id="google" type="button">Continue with Google</button><p>or use your email</p>':'')+
    '<form method="post" id="atlas-email"><label>Email address<input required type="email" name="email" maxlength="254" autocomplete="username"></label>'+
    '<label id="current" hidden>Password<input type="password" name="password" autocomplete="current-password" maxlength="256" disabled></label>'+
    '<button id="continue">Email me a sign-in link</button><button type="button" class="switch" id="toggle">Sign in with a password</button>'+
    '<p id="hint">New here? Use the link to create your account. You can set a password if you like.</p></form>'+
    link("/account/passkeys"+suffix,"Sign in with a passkey")+'</div>'+
    '<form id="finish" method="post" hidden><p id="address"></p>'+
    '<label id="credit">Name to show on your research<input name="credit" maxlength="100" autocomplete="nickname" required></label>'+
    '<div id="setup"><label><input type="checkbox" id="set-password"> <span id="password-label">Set a password</span></label>'+
    '<div id="new" hidden><label>New password<input type="password" autocomplete="new-password" name="newpassword" minlength="15" maxlength="256" disabled></label>'+
    '<p>Use at least 15 characters. A few unrelated words work well.</p><p id="reset" hidden>Changing your password signs out other sessions and disconnects your assistants.</p></div></div>'+
    '<button id="confirm">Continue</button></form>'+
    '<p role="status" id="status"></p><noscript>Enable JavaScript to sign in.</noscript></section>'+
    '<script type="module" src="/account-email.mjs"></script>',200,
    {...headers,"content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
