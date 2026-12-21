import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {SignJWT,generateKeyPair} from "jose";
import {accountEmail} from "./account-email.mjs";
import {googleIdentity,researcherSession} from "./researcher-login.mjs";
import {passkeys,passkeySession} from "./passkeys.mjs";
import {agentAction} from "./agent-keys.mjs";

const origin="https://atlas.example",email="a@example.invalid",password="synthetic test fixture only";
const client="123-example.apps.googleusercontent.com";
function fixture(){
  const db=new DatabaseSync(":memory:"),sent=[];
  db.exec(readFileSync(new URL("../migrations/desk.sql",import.meta.url),"utf8"));
  const env={NATIVE_ORIGIN:origin,ATLAS_EMAIL_ENROLMENT:"open",CERTIFICATE_EMAIL_FROM:"a@example.invalid",
    CLAIM_EMAIL:{async send(mail){sent.push(mail);return {messageId:"local"};}},
    DB:{prepare(query){return {bind(...args){return {first:()=>db.prepare(query).get(...args),
      run:()=>({meta:db.prepare(query).run(...args)})};}};},
    batch(rows){db.exec("BEGIN");try{const data=rows.map(row=>row.run());db.exec("COMMIT");return data;}
      catch(error){db.exec("ROLLBACK");throw error;}}}};
  const post=(op,body,cookie="",from=origin)=>accountEmail(new Request(origin+"/account/email/"+op,
    {method:"POST",headers:{origin:from,cookie,"content-type":"application/json"},body:JSON.stringify(body)}),env);
  const link=async(next="/account")=>{
    const receipt=await post("send",{email,next});
    const code=/#oobCode=([a-f0-9]{64})/.exec(sent.at(-1).text)[1];
    const cookie=receipt.headers.get("set-cookie").split(";")[0];
    return {cookie,code,finish:(data={})=>post("verify",{code,...data},cookie)};
  };
  return {db,env,post,link};
}
const browser=r=>new Request(origin+"/account",{headers:{cookie:r.headers.get("set-cookie").split(";")[0]}});
test("email, password, reset and sign-out stay independent of Google and passkeys",async()=>{
  const {db,env,post,link}=fixture();
  await assert.rejects(post("send",{email},"","https://other.example"),{status:403});
  const start=await link("https://elsewhere.example");
  await assert.rejects(start.finish({credit:"Pilot",password:"short"}),/15 characters/);
  const created=await start.finish({credit:"Pilot",password});
  assert.equal((await created.json()).next,"/account");
  const session=browser(created),a=await researcherSession(session,env);
  assert.equal(a.signInMethod,"email");
  assert.equal(await passkeySession(session,env),null,"owner access requires its own credential");
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM researcher_passwords").get()).includes(password));
  const login=p=>post("password",{email:email.toUpperCase(),password:p,next:"/authorize?state=local"});
  await assert.rejects(login("wrong"),{status:403});
  const signed=await login(password);
  assert.equal((await signed.json()).next,"/authorize?state=local");
  assert.equal((await researcherSession(browser(signed),env)).id,a.id);
  await agentAction(env,a,"issue-agent",{agent_label:"Local",agent_target:"none"});
  const stale=await link();
  const updated=await (await link()).finish({password:password+" changed",credit:"Changed"});
  await assert.rejects(stale.finish(),/latest link/);
  assert.equal(await researcherSession(session,env),null);
  assert.equal(await researcherSession(browser(signed),env),null);
  assert.ok(db.prepare("SELECT revoked_at FROM contributor_agent_keys").get().revoked_at);
  await assert.rejects(login(password),{status:403});
  assert.equal((await researcherSession(browser(updated),env)).credit,"Pilot");
  const fresh=browser(await login(password+" changed"));
  const headers={origin,cookie:fresh.headers.get("cookie"),"content-type":"application/json"};
  await passkeys(new Request(origin+"/account/passkeys/signout",{method:"POST",headers,body:"{}"}),env);
  assert.equal(await researcherSession(fresh,env),null);
  env.ADMIN_ACCOUNTS=a.id;
  assert.equal(await researcherSession(browser(updated),env),null);
  await assert.rejects(login(password+" changed"),{status:403});
  env.ADMIN_ACCOUNTS="";
  db.exec("UPDATE desk_accounts SET disabled=1");
  assert.equal(await researcherSession(browser(updated),env),null);
  await assert.rejects(login(password+" changed"),{status:403});
});
test("links expire, email delivery is throttled and a disabled Google option is absent",async()=>{
  const {db,env,post,link}=fixture();
  const check=async()=> (await accountEmail(new Request(origin+"/account/email"),env)).text();
  assert.doesNotMatch(await check(),/Continue with Google/);
  await assert.rejects(post("begin-google",{}),{status:404});
  env.GOOGLE_WEB_CLIENT_ID=client;
  assert.match(await check(),/Continue with Google/);
  const first=await link();
  db.exec("UPDATE signin_requests SET expires=0");
  await assert.rejects(first.finish({credit:"Nobody"}),{status:403});
  await link();await link();
  await assert.rejects(link(),{status:429});
  assert.equal(db.prepare("SELECT count(*) n FROM desk_accounts").get().n,0);
});
test("Google checks the signature, intended client, time, nonce and control of the mailbox",async()=>{
  const {publicKey,privateKey}=await generateKeyPair("RS256");
  const now=Math.floor(Date.now()/1000);
  const claims={email,email_verified:true,hd:"example.invalid",iss:"https://accounts.google.com",iat:now,exp:now+60,
    aud:client,sub:"123456",nonce:"browser"};
  const verify=async(changes,keys=publicKey)=>googleIdentity(await new SignJWT({...claims,...changes})
    .setProtectedHeader({alg:"RS256"}).sign(privateKey),"browser",client,keys);
  assert.deepEqual(await verify({}),{email,subject:claims.sub});
  assert.equal((await verify({email:"fixture@gmail.com",hd:undefined})).subject,claims.sub);
  for(const change of [{email_verified:false},{hd:undefined},{aud:"other"},{azp:"other"},{nonce:"wrong"},{exp:now-1},{iss:"other"}])
    await assert.rejects(verify(change),{status:403});
  await assert.rejects(verify({},(await generateKeyPair("RS256")).publicKey),{status:403});
});

test("only the isolated Google button page shares the site origin with Google",async()=>{
  const {env,post}=fixture();
  const page=path=>accountEmail(new Request(origin+path),env);
  const route="/account/email/google";
  await assert.rejects(page(route),{status:403});
  env.GOOGLE_WEB_CLIENT_ID=client;
  const login=await page("/account/email");
  assert.equal(login.headers.get("referrer-policy"),"no-referrer");
  assert.doesNotMatch(login.headers.get("content-security-policy"),/google\.com/);
  const start=await post("begin-google",{next:"/authorize?state=private"});
  const data=await start.json();
  assert.equal(data.client,client);
  assert.match(data.nonce,/^[0-9a-f]{64}$/);
  const widget=await page(route);
  assert.equal(widget.headers.get("referrer-policy"),"strict-origin");
  assert.equal(widget.headers.get("cross-origin-opener-policy"),"same-origin-allow-popups");
  const policy=widget.headers.get("content-security-policy");
  assert.match(policy,/script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/);
  assert.doesNotMatch(policy,/unsafe-inline|unsafe-eval/);
  const html=await widget.text();
  assert.match(html,/google-login\.mjs/);
  assert.doesNotMatch(html,/password|state=private|oobCode|<form/);
});
