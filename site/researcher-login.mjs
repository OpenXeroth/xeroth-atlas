import {argon2id} from "@noble/hashes/argon2.js";
import {bytesToHex,hexToBytes} from "@noble/hashes/utils.js";
import {createRemoteJWKSet,jwtVerify} from "jose";
import {first,insist,sha,sql,words} from "./record.mjs";
import {sendMail} from "./mail.mjs";

const schema=[
  "CREATE TABLE IF NOT EXISTS researcher_passwords(owner TEXT PRIMARY KEY REFERENCES desk_accounts(id),salt TEXT NOT NULL,argon2id_v1 TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS researcher_google(subject TEXT PRIMARY KEY,owner TEXT NOT NULL UNIQUE REFERENCES desk_accounts(id))",
  "CREATE TABLE IF NOT EXISTS researcher_sessions(digest TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts(id),origin TEXT NOT NULL,method TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS signin_requests(browser TEXT PRIMARY KEY,proof TEXT NOT NULL,email TEXT NOT NULL,subject TEXT,destination TEXT NOT NULL,expires INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS signin_limits(bucket TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires INTEGER NOT NULL)"
];
const prepare=env=>env.DB.batch(schema.map(q=>sql(env,q)));
const random=()=>bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
const cookie=(name,value,seconds)=>name+"="+value+"; Path=/; Max-Age="+seconds+"; Secure; HttpOnly; SameSite=Strict";
const sessionName="__Host-atlas_session", startName="__Host-atlas_start";
const read=(req,name)=>(req.headers.get("cookie")||"").split(";").map(c=>c.trim()).find(c=>c.startsWith(name+"="))?.slice(name.length+1);
const headers={"cache-control":"private,no-store","referrer-policy":"no-referrer"};
const allowed=(env,id)=>id && id!==env.MISSION_READER_ACCOUNT && !String(env.ADMIN_ACCOUNTS||"").split(",").some(x=>x.trim()===id);
const response=(data,cookies=[])=>{
  const h=new Headers(headers);
  for(const c of cookies)h.append("set-cookie",c);
  return Response.json(data,{headers:h});
};

export async function researcherSession(req,env){
  const t=read(req,sessionName);
  if(!t || !/^r_[a-f0-9]{64}$/.test(t) || new URL(req.url).origin!==env.NATIVE_ORIGIN)return null;
  await sql(env,schema[2]).run();
  const row=await first(env,`SELECT a.id,a.credit,a.role,s.created AS signedAt,s.method AS signInMethod FROM researcher_sessions s
    JOIN desk_accounts a ON a.id=s.owner WHERE s.digest=? AND s.origin=? AND s.expires>unixepoch()
    AND a.disabled=0 AND a.role='contributor'`,await sha(t),env.NATIVE_ORIGIN);
  return allowed(env,row?.id)?row:null;
}
export async function endResearcherSession(req,env){
  await env.DB.batch([sql(env,schema[2]),sql(env,schema[3])]);
  await env.DB.batch([
    sql(env,"DELETE FROM researcher_sessions WHERE digest=?",await sha(read(req,sessionName)||"")),
    sql(env,"DELETE FROM signin_requests WHERE browser=?",await sha(read(req,startName)||""))]);
}
function address(value){
  const email=words(value,"email address",254).toLowerCase();
  insist(/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email),"Enter a valid email address.");
  return email;
}
// The only destinations are account pages, a filtered public task, or a fresh
// request to Atlas's own consent endpoint. Never follow a client's redirect here.
function destination(input,task){
  if(task)return "/contribute?"+task;
  const next=input.next;
  if(next==="/account/agents" || next==="/review-desk")return next;
  if(typeof next==="string" && next.startsWith("/authorize?") && next.length<=4096 && !/[#\x00-\x1f]/.test(next))return next;
  return "/account";
}
async function throttle(req,env,kind,email,max){
  const ip=req.headers.get("cf-connecting-ip")||"local";
  const keys=["ip:"+ip,...(email?["email:"+email]:[])];
  for(const key of keys){
    const bucket=await sha(kind+":"+key);
    if(env.INTAKE_LIMIT)insist((await env.INTAKE_LIMIT.limit({key:"login:"+bucket})).success,"Try again in a few minutes.",429);
    const limit=key.startsWith("ip:")?max*4:max;
    const row=await first(env,`INSERT INTO signin_limits VALUES(?,1,unixepoch()+600)
      ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<? RETURNING attempts`,bucket,limit);
    insist(row,"Too many attempts. Try again in ten minutes.",429);
  }
}
const lookup=(env,email)=>first(env,`SELECT a.id,a.credit,a.role,a.disabled,g.subject FROM account_email_identities i
  JOIN desk_accounts a ON a.id=i.owner LEFT JOIN researcher_google g ON g.owner=a.id WHERE lower(i.email)=?`,email);
function check(env,user){
  insist(user?.role==="contributor" && !user.disabled && allowed(env,user.id),"This account cannot sign in here. Use your original sign-in method.",403);
}
const googleKeys=createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
export const googleClient=env=>/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_WEB_CLIENT_ID||"")?env.GOOGLE_WEB_CLIENT_ID:null;
export async function googleIdentity(token,nonce,client,keys=googleKeys){
  const verified=await jwtVerify(token,keys,{algorithms:["RS256"],issuer:["https://accounts.google.com","accounts.google.com"],
    audience:client,requiredClaims:["sub","email","exp","iat","nonce"],maxTokenAge:"10m"}).catch(()=>null);
  const p=verified?.payload;
  insist(p && p.nonce===nonce && p.aud===client && (!p.azp || p.azp===client) && p.email_verified===true &&
    typeof p.sub==="string" && p.sub.length>0 && p.sub.length<=255,"Google could not verify this sign-in. Try again.",403);
  const email=address(p.email);
  // A Google account registered with a third-party mailbox may no longer control it.
  insist(email.endsWith("@gmail.com") || (typeof p.hd==="string" && p.hd.length>0),"Use an email link to confirm this address.",403);
  return {email,subject:p.sub};
}
// Fixed Argon2id v1 parameters, 19 MiB, two passes, one lane. Keep synchronous
// memory-hard work bounded to a single derivation at a time per isolate.
function verifier(value,salt){
  insist(typeof value==="string" && value.length<=256 && value.isWellFormed(),"Use a password of up to 256 characters.");
  return argon2id(value.normalize("NFC"),hexToBytes(salt),{m:19456,t:2,p:1,dkLen:32});
}
async function issue(env,owner,method,next,guard,args){
  const token="r_"+random();
  const [inserted]=await env.DB.batch([sql(env,`INSERT INTO researcher_sessions
    SELECT ?,id,?,?,unixepoch(),unixepoch()+28800 FROM desk_accounts
    WHERE id=? AND role='contributor' AND disabled=0 AND EXISTS(${guard})`,await sha(token),env.NATIVE_ORIGIN,method,owner,...args),
    sql(env,"DELETE FROM researcher_sessions WHERE expires<=unixepoch()")]);
  insist(inserted.meta.changes,"Sign-in changed. Please try again.",409);
  return response({next},[cookie(sessionName,token,28800),...[startName,"atlas_key","__Host-atlas_recovery","__Host-atlas_enrol","__Host-atlas_flow"].map(n=>cookie(n,"",0))]);
}
async function passwordLogin(req,env,data,next){
  const email=address(data.email);
  await throttle(req,env,"password",email,6);
  const user=await lookup(env,email);
  const row=await first(env,"SELECT * FROM researcher_passwords WHERE owner=?",user?.id||"");
  const key=verifier(data.password,row?.salt||random());
  const expected=hexToBytes(row?.argon2id_v1||"0".repeat(64));
  const matches=crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(key,expected) :
    key.reduce((diff,b,i)=>diff|(b^expected[i]),0)===0;
  insist(matches && row,"Check your email and password, or request a sign-in link.",403);
  check(env,user);
  return issue(env,user.id,"password",next,"SELECT 1 FROM researcher_passwords WHERE owner=? AND salt=?",[user.id,row.salt]);
}
async function start(req,env,data,next,google){
  const email=google?"":address(data.email);
  if(google)insist(googleClient(env),"Google sign-in is unavailable.",404);
  await throttle(req,env,google?"google":"send",email,google?6:3);
  const browser=random(),code=random();
  await sql(env,"INSERT INTO signin_requests VALUES(?,?,?,NULL,?,unixepoch()+1800)",await sha(browser),google?code:await sha(code),email,next).run();
  if(!google)await sendMail(env,{signIn:true,to:email,subject:"Your Atlas sign-in link",
    text:"Open this link in the browser where you requested it. It works once within 30 minutes. Never forward it.\n\n"+
      env.NATIVE_ORIGIN+"/account/email#oobCode="+code+"\n\nIf you did not request this, ignore this email.\n\nAtlas\nXeroth AI Limited, company number 15994337"});
  return response(google?{nonce:code,client:googleClient(env)}:{sent:true},[cookie(startName,browser,1800)]);
}
const expired="Open the latest link in the browser where you requested it, or request a new link.";
async function finish(req,env,data,op){
  const browser=await sha(read(req,startName)||"");
  const request=await first(env,"SELECT * FROM signin_requests WHERE browser=? AND expires>unixepoch()",browser);
  insist(request,expired,403);
  if(op==="google"){
    insist(!request.email && googleClient(env),"Start Google sign-in again.",403);
    const {email,subject}=await googleIdentity(data.credential,request.proof,googleClient(env));
    const code=random();
    const changed=await sql(env,`UPDATE signin_requests SET email=?,subject=?,proof=?,expires=unixepoch()+300
      WHERE browser=? AND email='' AND expires>unixepoch()`,email,subject,await sha(code),browser).run();
    insist(changed.meta.changes,expired,403);
    return response({code});
  }
  const {email,subject,proof}=request;
  insist(email && typeof data.code==="string" && await sha(data.code)===proof,expired,403);
  const user=await lookup(env,email);
  if(user)check(env,user);
  if(subject){
    const linked=await first(env,"SELECT owner FROM researcher_google WHERE subject=?",subject);
    insist((!linked || linked.owner===user?.id) && (!user?.subject || user.subject===subject),"Use your original Google account or an email link.",403);
  }
  if(op==="check")return response({email,google:Boolean(subject),existing:Boolean(user)});
  const id=user?.id||crypto.randomUUID();
  const credit=user?user.credit:words(data.credit,"public name",100);
  const password=data.password;
  if(password!==undefined){
    insist(!subject && typeof password==="string" && [...password.trim()].length>=15,"Choose at least 15 characters. A few unrelated words work well.");
  }
  // Burn the one-time proof before changing any credential. A racing request
  // cannot write, and no failed setup can be resumed with a consumed link.
  const consumed=await first(env,"DELETE FROM signin_requests WHERE browser=? AND proof=? AND expires>unixepoch() RETURNING browser",browser,proof);
  insist(consumed,expired,403);
  const writes=[];
  if(!user){
    writes.push(sql(env,`INSERT INTO desk_accounts(id,credit,role,key_hash) SELECT ?,?,'contributor',?
      WHERE NOT EXISTS(SELECT 1 FROM account_email_identities WHERE lower(email)=?)`,id,credit,random(),email),
      sql(env,"INSERT INTO account_email_identities(subject,owner,email) VALUES(?,?,?)","email:"+email,id,email));
  }
  if(subject && !user?.subject)writes.push(sql(env,"INSERT INTO researcher_google VALUES(?,?)",subject,id));
  if(password!==undefined){
    const salt=random();
    writes.push(sql(env,`INSERT INTO researcher_passwords VALUES(?,?,?) ON CONFLICT(owner)
      DO UPDATE SET salt=excluded.salt,argon2id_v1=excluded.argon2id_v1`,id,salt,bytesToHex(verifier(password,salt))),
      sql(env,"DELETE FROM signin_requests WHERE email=?",email),
      sql(env,"DELETE FROM researcher_sessions WHERE owner=?",id));
    if(user){
      for(const [table,q] of [["passkey_sessions","DELETE FROM passkey_sessions WHERE credential IN (SELECT id FROM account_passkeys WHERE owner=?)"],
        ["contributor_agent_keys","UPDATE contributor_agent_keys SET revoked_at=datetime('now') WHERE owner=? AND revoked_at IS NULL"]]){
        if(await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table))writes.push(sql(env,q,id));
      }
    }
  }
  if(writes.length)await env.DB.batch(writes);
  return issue(env,id,subject?"google":"email",request.destination,"SELECT 1 FROM account_email_identities WHERE owner=? AND lower(email)=?",[id,email]);
}
export async function signIn(req,env,op,data,task){
  await prepare(env);
  await env.DB.batch([sql(env,"DELETE FROM signin_limits WHERE expires<=unixepoch()"),sql(env,"DELETE FROM signin_requests WHERE expires<=unixepoch()")]);
  const next=destination(data,task);
  if(op==="password")return passwordLogin(req,env,data,next);
  if(op==="send" || op==="begin-google")return start(req,env,data,next,op==="begin-google");
  insist(["check","verify","google"].includes(op),"Unknown sign-in request.",404);
  return finish(req,env,data,op);
}
