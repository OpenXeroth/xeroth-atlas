import {researcherSession,endResearcherSession} from "./researcher-login.mjs";
import {recoveryGuard,recoverySession} from "./researcher-recovery.mjs";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import {all,first,insist,sha,sql,words} from "./record.mjs";
import {emailLinks,emailEnrolment,createEmailAccount} from "./account-email.mjs";
import {esc,heading,link,page} from "./views.mjs";

const tables=[
  `CREATE TABLE IF NOT EXISTS account_passkeys(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts(id),rp TEXT NOT NULL,
     label TEXT NOT NULL,public_key TEXT NOT NULL,counter INTEGER NOT NULL,created INTEGER NOT NULL,revoked INTEGER)`,
  `CREATE TABLE IF NOT EXISTS passkey_challenges(id TEXT PRIMARY KEY,challenge TEXT NOT NULL,operation TEXT NOT NULL,owner TEXT,
     origin TEXT NOT NULL,browser_hash TEXT NOT NULL,expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS passkey_sessions(digest TEXT PRIMARY KEY,credential TEXT NOT NULL REFERENCES account_passkeys(id),
     created INTEGER NOT NULL,expires INTEGER NOT NULL)`,
];
const prepare=env=>env.DB.batch(tables.map(t=>sql(env,t)));
const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const to64=bytes=>btoa(String.fromCharCode(...bytes));
const from64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
const cookie=(name,value,lifetime)=>name+"="+value+"; Path=/; Max-Age="+lifetime+"; Secure; HttpOnly; SameSite=Strict";
function readCookie(req,name){
  const item=(req.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="));
  return item?.slice(name.length+1);
}
export async function passkeySession(req,env){
  const token=readCookie(req,"__Host-atlas_session");if(!/^[0-9a-f]{64}$/.test(token||"")) return null;
  await prepare(env);
  return first(env,`SELECT a.id,a.credit,a.role,s.created AS passkeySignedAt FROM passkey_sessions s
    JOIN account_passkeys k ON k.id=s.credential JOIN desk_accounts a ON a.id=k.owner
    WHERE s.digest=? AND s.expires>unixepoch() AND k.revoked IS NULL AND k.rp=? AND a.disabled=0`,await sha(token),new URL(req.url).hostname);
}
export async function browserSession(req,env){
  return await passkeySession(req,env) || await researcherSession(req,env);
}
function personal(a){
  insist(a && a.role!=="mission_reader" && !a.agentKey,"Sign in with your own account to manage passkeys",403);
  if(a.signedAt)insist(a.signInMethod!=="password","Use an email link or Google before changing passkeys.",403);
  if(a.passkeySignedAt || a.signedAt) insist((a.passkeySignedAt || a.signedAt)>Math.floor(Date.now()/1000)-300,"Sign in again before changing passkeys",403);
}
async function options(req,env,a,operation){
  const {origin,hostname:rpID}=new URL(req.url);const enrolling=operation==="enroll";
  if (enrolling) personal(a);
  const keys=enrolling ? await all(env,"SELECT id FROM account_passkeys WHERE owner=? AND rp=? AND revoked IS NULL",a.id,rpID):[];
  const options=enrolling ? await generateRegistrationOptions({rpName:"Xeroth Atlas",rpID,userName:a.credit,userDisplayName:a.credit,
    userID:new TextEncoder().encode(a.id),attestationType:"none",excludeCredentials:keys,
    authenticatorSelection:{residentKey:"required",userVerification:"required"}}) : await generateAuthenticationOptions({rpID,userVerification:"required"});
  const id=crypto.randomUUID(),browser=secret();
  await env.DB.batch([
    sql(env,"DELETE FROM passkey_challenges WHERE expires<=unixepoch()"),
    sql(env,"DELETE FROM passkey_sessions WHERE expires<=unixepoch()"),
    sql(env,"INSERT INTO passkey_challenges VALUES(?,?,?,?,?,?,unixepoch()+300)",id,options.challenge,operation,enrolling?a.id:null,origin,await sha(browser)),
  ]);
  return Response.json({id,options},{headers:{"cache-control":"no-store","set-cookie":cookie("__Host-atlas_flow",browser,300)}});
}
async function finish(req,env,a,input){
  const {origin,hostname:rpID}=new URL(req.url);
  const flow=readCookie(req,"__Host-atlas_flow");insist(/^[0-9a-f]{64}$/.test(flow||""),"Passkey interaction expired",409);
  const browser=await sha(flow);
  const usable="SELECT id FROM passkey_challenges WHERE id=? AND origin=? AND browser_hash=? AND expires>unixepoch()";
  const args=[input.id,origin,browser];
  const c=await first(env,"SELECT * FROM passkey_challenges WHERE id IN ("+usable+")",...args);
  insist(c && input.response?.id,"Passkey interaction expired",409);
  const expected={expectedChallenge:c.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,response:input.response};
  const used=sql(env,"DELETE FROM passkey_challenges WHERE id=?",c.id);
  const headers=new Headers({"cache-control":"no-store"});headers.append("set-cookie",cookie("__Host-atlas_flow","",0));
  if(c.operation==="enroll"){
    personal(a);insist(c.owner===a.id,"Passkey account changed",403);
    const label=words(input.label||"Passkey","device label",100);
    const v=await verifyRegistrationResponse(expected).catch(()=>null);insist(v?.verified && v.registrationInfo,"Passkey registration failed",403);
    const k=v.registrationInfo.credential;
    const create=a.enrolment ? createEmailAccount(env,a,usable,args) : [];
    const guard=a.recovery ? " AND EXISTS("+recoveryGuard+")" : "";
    const recoveryArgs=a.recovery?[a.recovery,a.id,rpID]:[];
    const consume=a.recovery?[sql(env,"DELETE FROM researcher_recoveries WHERE owner=? AND digest=? AND EXISTS(SELECT 1 FROM account_passkeys WHERE id=? AND owner=? AND public_key=?)",a.id,a.recovery,k.id,a.id,to64(k.publicKey))]:[];
    const results=await env.DB.batch([...create,sql(env,`INSERT INTO account_passkeys(id,owner,rp,label,public_key,counter,created)
      SELECT ?,?,?,?,?,?,unixepoch() WHERE EXISTS(${usable})${guard} ${a.enrolment || a.recovery ? "" : "ON CONFLICT(id) DO NOTHING"}`,k.id,a.id,rpID,label,to64(k.publicKey),k.counter,...args,...recoveryArgs),...consume,used]);
    insist(results[create.length].meta.changes,"Passkey already registered or interaction expired",409);
    if(a.recovery) headers.append("set-cookie",cookie("__Host-atlas_recovery","",0));
    if(a.enrolment) headers.append("set-cookie",cookie("__Host-atlas_enrol","",0));
    return Response.json({enrolled:true},{headers});
  }
  const k=await first(env,`SELECT k.* FROM account_passkeys k JOIN desk_accounts a ON a.id=k.owner WHERE k.id=? AND k.rp=? AND k.revoked IS NULL AND a.disabled=0`,input.response.id,rpID);
  insist(k,"Unknown or revoked passkey",403);
  insist(c.operation==="signin","Start sign-in again.",403);
  const userHandle=input.response.response?.userHandle;
  const expectedHandle=to64(new TextEncoder().encode(k.owner)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
  insist(userHandle===expectedHandle,"The passkey account handle differs",403);
  const v=await verifyAuthenticationResponse({...expected,credential:{id:k.id,publicKey:from64(k.public_key),counter:k.counter}}).catch(()=>null);
  insist(v?.verified,"Passkey sign-in failed",403);
  const token=secret(),digest=await sha(token);
  const [created]=await env.DB.batch([
    sql(env,`INSERT INTO passkey_sessions(digest,credential,created,expires) SELECT ?,k.id,unixepoch(),unixepoch()+28800
      FROM account_passkeys k JOIN desk_accounts a ON a.id=k.owner WHERE k.id=? AND k.counter=? AND k.revoked IS NULL AND a.disabled=0 AND EXISTS(${usable})`,digest,k.id,k.counter,...args),
    sql(env,"UPDATE account_passkeys SET counter=? WHERE id=? AND EXISTS(SELECT 1 FROM passkey_sessions WHERE digest=?)",v.authenticationInfo.newCounter,k.id,digest),used]);
  insist(created.meta.changes,"Passkey or interaction changed during sign-in",409);
  headers.append("set-cookie",cookie("__Host-atlas_session",token,28800));
  headers.append("set-cookie",cookie("atlas_key","",0));
  return Response.json({signed_in:true},{headers});
}
export async function passkeys(req,env,a){
  const {origin,hostname,pathname}=new URL(req.url);
  insist(origin===env.NATIVE_ORIGIN,"Use the configured Atlas hostname",403);
  await prepare(env);
  if(!a)a=await recoverySession(req,env) || await emailEnrolment(req,env);
  if(req.method==="GET" && pathname==="/account/passkeys"){
    const rows=a?await all(env,"SELECT id,label FROM account_passkeys WHERE owner=? AND rp=? AND revoked IS NULL ORDER BY created",a.id,hostname):[];
    return page("Atlas passkeys",heading("Atlas passkeys")+
      (a?(a.recovery?"<p>Recovery verified. Add a replacement passkey for "+esc(a.credit)+", then sign in.</p>":a.enrolment?"<p>Email verified. Add a passkey for "+esc(a.credit)+", then use it to sign in.</p>":"<p>Signed in as "+esc(a.credit)+".</p>")+
        (a.signInMethod==="password" ? "<p>"+link("/account/email","Verify your email again")+" before adding a passkey.</p>" :
        '<label>Device name<input id="device" maxlength=100 value="My passkey"></label><button data-op="enroll">Add a passkey</button>')+
        rows.map(r=>"<p>"+esc(r.label)+(rows.length>1?' <button data-revoke="'+esc(r.id)+'">Remove sign-in passkey</button>':' · only sign-in passkey')+'</p>' ).join(""):"<p>Use a passkey already registered to your Atlas account. Choose your saved Atlas passkey and confirm with your fingerprint, face or device PIN.</p>")+
      '<button data-op="signin">Sign in with a passkey</button>'+(a?'<button data-op="signout">Sign out</button>':'')+
      '<p id="status" role="status"></p>'+
      (!a ? '<details><summary>Can’t find your passkey?</summary>' +
        '<p>Check your password manager for atlas.xeroth.ai. If you saved the passkey on your phone, choose the option to use another device and scan the QR code with that phone.</p>' +
        (emailLinks(env) ? '<p>' + link("/account/email","Sign in with email") + ' if you have a verified researcher email. Open the link in the same browser.</p>' : '') +
        '</details>' : '<p>'+link("/account/agents","Manage research agent keys")+' · '+link("/contribute","Contribution desk")+'</p>')+'<script type="module" src="/passkey-ui.mjs"></script>',200,
      {"cache-control":"private,no-store","content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'"});}
  insist(req.method==="POST" && req.headers.get("origin")===origin && req.headers.get("content-type")?.split(";")[0]==="application/json","Passkey requests require this Atlas origin",403);
  if(env.INTAKE_LIMIT){const ok=await env.INTAKE_LIMIT.limit({key:"passkey:"+ (req.headers.get("cf-connecting-ip")||"local")});insist(ok.success,"Too many passkey requests",429);}
  const chunks=[];let size=0;for await(const part of req.body||[]){size+=part.byteLength;insist(size<=30000,"Passkey response too large",413);chunks.push(part);}
  let data;
  try{data=JSON.parse(await new Blob(chunks).text());}catch{insist(false,"Invalid passkey request",400);}
  insist(data && typeof data==="object" && !Array.isArray(data),"Invalid passkey request",400);
  if(pathname==="/account/passkeys/options"){insist(["signin","enroll"].includes(data.operation),"Unknown passkey operation");return options(req,env,a,data.operation);}
  if(pathname==="/account/passkeys/verify")return finish(req,env,a,data);
  if(pathname==="/account/passkeys/revoke"){
    personal(a);
    insist(!a.recovery && !a.enrolment,"Sign in before removing a passkey",403);
    const changed=await sql(env,`UPDATE account_passkeys SET revoked=unixepoch() WHERE owner=? AND id=? AND rp=? AND revoked IS NULL
      AND EXISTS(SELECT 1 FROM account_passkeys other WHERE other.owner=? AND other.rp=? AND other.id<>? AND other.revoked IS NULL)`,a.id,data.id,hostname,a.id,hostname,data.id).run();
    insist(changed.meta.changes,"Add another sign-in passkey before removing this one, or check the selected device.",409);
    return Response.json({revoked:true},{headers:{"cache-control":"no-store"}});
  }
  if(pathname==="/account/passkeys/signout"){
    await endResearcherSession(req,env);
    const token=readCookie(req,"__Host-atlas_session");if(token)await sql(env,"DELETE FROM passkey_sessions WHERE digest=?",await sha(token)).run();
    const headers=new Headers({"cache-control":"no-store"});
    for(const name of ["atlas_key","__Host-atlas_start","__Host-atlas_session","__Host-atlas_flow","__Host-atlas_enrol","__Host-atlas_recovery"])
      headers.append("set-cookie",cookie(name,"",0));
    return Response.json({signed_out:true},{headers});
  }
  insist(false,"Unknown passkey operation",404);
}
