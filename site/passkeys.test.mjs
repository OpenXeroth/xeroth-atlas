import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {accountEmail,createEmailAccount,emailEnrolment} from "./account-email.mjs";
import {passkeySession} from "./passkeys.mjs";
import {sha} from "./record.mjs";

function envFor(db){
  return {DB:{prepare(query){return {bind(...args){const s=db.prepare(query);return {first:()=>s.get(...args),run:()=>({meta:s.run(...args)})};}};},batch(stmts){return stmts.map(s=>s.run());}}};
}
test("only a live, host-bound session with an enabled account and active passkey signs in",async()=>{
 const db=new DatabaseSync(":memory:");db.exec("CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,disabled); INSERT INTO desk_accounts VALUES('a','Alice','contributor',0)");
 const env=envFor(db),token="b".repeat(64);
 const req=(host='atlas.example')=>new Request("https://"+host+"/account",{headers:{cookie:"__Host-atlas_session="+token}});
 assert.equal(await passkeySession(req(),env),undefined);
 db.exec("INSERT INTO account_passkeys VALUES('id','a','atlas.example','phone','key',0,0,NULL)");
 db.prepare("INSERT INTO passkey_sessions VALUES(?,'id',unixepoch(),unixepoch()+8000)").run(await sha(token));
 assert.equal((await passkeySession(req(),env)).id,"a");assert.equal(await passkeySession(req("another.example"),env),undefined);
 db.exec("UPDATE desk_accounts SET disabled=1");assert.equal(await passkeySession(req(),env),undefined);
 db.exec("UPDATE desk_accounts SET disabled=0; UPDATE account_passkeys SET revoked=unixepoch()");assert.equal(await passkeySession(req(),env),undefined);
 db.exec("UPDATE account_passkeys SET revoked=NULL; UPDATE passkey_sessions SET expires=unixepoch()-1");assert.equal(await passkeySession(req(),env),undefined);
});
test("a verified email subject cannot open a second account in racing enrolments",()=>{
 const db=new DatabaseSync(":memory:");db.exec(`PRAGMA foreign_keys=ON;CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,key_hash);
 CREATE TABLE account_email_identities(subject PRIMARY KEY,owner UNIQUE REFERENCES desk_accounts(id),email);CREATE TABLE email_enrolments(digest,subject,email,account_id,credit,expires);
 INSERT INTO email_enrolments VALUES('one','subject','test@example.invalid','a','First',9999999999),('two','subject','test@example.invalid','b','Second',9999999999)`);
 const env=envFor(db),submit=(id,digest)=>{db.exec("BEGIN");try{env.DB.batch(createEmailAccount(env,{id,enrolment:digest},"SELECT 1",[]));db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}};
 submit("a","one");assert.throws(()=>submit("b","two"));assert.equal(db.prepare("SELECT COUNT(*) n FROM desk_accounts").get().n,1);
});

test("mailbox invitation is address-bound, expires, and grants only one contributor account",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,key_hash)");
 const origin="https://atlas.example",code="1".repeat(64),email="pilot@example.invalid";
 const grant={email,digest:await sha(code),expires:Math.floor(Date.now()/1000)+600};
 const env={...envFor(db),NATIVE_ORIGIN:origin,ATLAS_RESEARCH_INVITES:JSON.stringify([grant])};
 const redeem=(body={},host=origin)=>accountEmail(new Request(origin+"/account/invite",{method:"POST",
   headers:{origin:host,"content-type":"application/json"},body:JSON.stringify({email,code,credit:"Pilot",role:"editor",...body})}),env);
 await assert.rejects(redeem({email:"other@example.invalid"}),/invalid or has expired/);
 await assert.rejects(redeem({code:"invalid"}),/invalid or has expired/);
 await assert.rejects(redeem({},"https://elsewhere.example"),/origin/);
 const receipt=await redeem({email:email.toUpperCase()});
 const req=new Request(origin+"/account/passkeys",{headers:{cookie:receipt.headers.get("set-cookie").split(";")[0]}});
 const a=await emailEnrolment(req,env);
 assert.ok(a?.enrolment);
 env.ATLAS_RESEARCH_INVITES=JSON.stringify([{...grant,expires:1}]);
 await assert.rejects(redeem(),/expired/);
 assert.equal(await emailEnrolment(req,env),null);
 env.ATLAS_RESEARCH_INVITES=JSON.stringify([grant]);
 env.DB.batch(createEmailAccount(env,a,"SELECT 1",[]));
 assert.equal(db.prepare("SELECT role FROM desk_accounts").get().role,"contributor");
 assert.deepEqual(await (await redeem()).json(),{existing:true});
 assert.equal(await emailEnrolment(req,env),null);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM desk_accounts").get().n,1);
 await assert.rejects(accountEmail(new Request(origin+"/account/email"),env),/closed/);
});

test("locked-out researcher recovery binds the email, account and exposed key and protects the last passkey",async()=>{
 const {issueRecovery,recoveryPage,recoverySession}=await import("./researcher-recovery.mjs");
 const {passkeys}=await import("./passkeys.mjs");
 const db=new DatabaseSync(":memory:"), origin="https://atlas.example", email="pilot@example.invalid", code="c".repeat(64);
 db.exec(`CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,disabled); INSERT INTO desk_accounts VALUES('a','Pilot','contributor',0);
 CREATE TABLE account_email_identities(owner,email); INSERT INTO account_email_identities VALUES('a','pilot@example.invalid');
 CREATE TABLE contributor_agent_keys(id,owner,revoked_at); INSERT INTO contributor_agent_keys VALUES('exposed','a',NULL),('other','a',NULL)`);
 const env=envFor(db);env.NATIVE_ORIGIN=origin;env.NATIVE_STATE="active";

 const blank=new Request(origin+"/account");
 // The session helper creates the tables when called with a well-formed session cookie.
 await passkeySession(new Request(blank,{headers:{cookie:"__Host-atlas_session="+code}}),env);
 const grant={owner:"a",email,agent_id:"exposed",digest:await sha(code)};
 await assert.rejects(issueRecovery(env,{...grant,email:"other@example.invalid"}),/did not match/);
 await issueRecovery(env,grant);
 assert.ok(db.prepare("SELECT revoked_at FROM contributor_agent_keys WHERE id='exposed'").get().revoked_at);
 assert.equal(db.prepare("SELECT revoked_at FROM contributor_agent_keys WHERE id='other'").get().revoked_at,null);
 const redeem=(address,secret)=>recoveryPage(new Request(origin+"/account/recover",{method:"POST",headers:{origin},body:new URLSearchParams({email:address,code:secret})}),env);
 await assert.rejects(redeem(email,"d".repeat(64)),/Invalid/);
 await assert.rejects(redeem("other@example.invalid",code),/Invalid/);
 const result=await redeem(email,code);assert.equal(result.status,303);
 const cookie=result.headers.get("set-cookie").split(";")[0];
 const recovered=await recoverySession(new Request(blank,{headers:{cookie}}),env);assert.equal(recovered.id,"a");
 const signout=await passkeys(new Request(origin+"/account/passkeys/signout",{
   method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:"{}",
 }),env);
 assert.equal(signout.status,200);
 const cleared=signout.headers.getSetCookie();
 for(const name of ["__Host-atlas_session","__Host-atlas_recovery","__Host-atlas_enrol","__Host-atlas_flow","atlas_key"])
   assert.ok(cleared.includes(name+"=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict"),name);
 const remaining=cleared.some(line=>line.startsWith(cookie.split("=")[0]+"=; Path=/; Max-Age=0;"))?"":cookie;
 assert.equal(await recoverySession(new Request(blank,{headers:{cookie:remaining}}),env),undefined);
 // Leaving this browser does not cancel the contributor's separate recovery code.
 assert.equal((await redeem(email,code)).status,303);
 db.exec("INSERT INTO account_passkeys VALUES('one','a','atlas.example','phone','key',0,0,NULL)");
 await assert.rejects(redeem(email,code),/Invalid/);
 const remove=id=>passkeys(new Request(origin+"/account/passkeys/revoke",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({id})}),env,{id:"a",role:"contributor"});
 await assert.rejects(remove("one"),/another sign-in passkey/);
 db.exec("INSERT INTO account_passkeys VALUES('two','a','atlas.example','second','key2',0,0,NULL)");
 assert.equal((await remove("one")).status,200);await assert.rejects(remove("two"),/another sign-in passkey/);
});

test("one-time links bind the verified browser and address and issue a session without a passkey",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,key_hash,disabled DEFAULT 0)");
 const origin="https://atlas.example",email="new@example.edu",sent=[];
 const env={...envFor(db),NATIVE_ORIGIN:origin,ATLAS_EMAIL_ENROLMENT:"open",CERTIFICATE_EMAIL_FROM:"atlas@example",CLAIM_EMAIL:{async send(m){sent.push(m);return {messageId:"m"};}}};
 const post=(op,body,cookie="")=>accountEmail(new Request(origin+"/account/email/"+op,{method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(body)}),env);
 assert.equal((await accountEmail(new Request(origin+"/account/email"),env)).status,200);
 const response=await post("send",{email,next:"//example.org"});
 assert.deepEqual(await response.json(),{sent:true});
 assert.equal(sent[0].to[0],email);
 const cookie=response.headers.get("set-cookie").split(";")[0];
 const code=/#oobCode=([a-f0-9]{64})/.exec(sent[0].text)[1];
 await assert.rejects(post("verify",{email,code,credit:"New"}),/latest link/);
 const ok=await post("verify",{email:"other@example.edu",code,credit:"New researcher",role:"editor"},cookie);
 assert.deepEqual(await ok.json(),{next:"/account"});
 assert.match(ok.headers.get("set-cookie"),/__Host-atlas_session=r_/);
 await assert.rejects(post("verify",{email,code,credit:"Again"},cookie),/latest link/);
 assert.equal(db.prepare("SELECT email FROM account_email_identities").get().email,email);
 assert.equal(db.prepare("SELECT role FROM desk_accounts").get().role,"contributor");
 assert.equal(db.prepare("SELECT credit FROM desk_accounts").get().credit,"New researcher");
});

test("account delivery logs exclude sign-in links, addresses and provider echoes on both outcomes", async () => {
  const db = new DatabaseSync(":memory:");
  const email = "sensitive@example.invalid", origin = "https://atlas.example";
  const messages = [];
  const env = {...envFor(db), NATIVE_ORIGIN:origin, ATLAS_EMAIL_ENROLMENT:"open",
    CERTIFICATE_EMAIL_FROM:"atlas@example.invalid", CLAIM_EMAIL:{async send(message) {
      messages.push(message);
      if (messages.length === 2) throw Error(message.text);
      return {messageId:message.text};
    }}};
  const send = () => accountEmail(new Request(origin+"/account/email/send", {
    method:"POST", headers:{origin,"content-type":"application/json"}, body:JSON.stringify({email}),
  }), env);
  assert.equal((await send()).status, 200);
  await assert.rejects(send(), {message:"Sign-in email delivery failed"});
  const rows = db.prepare("SELECT * FROM admin_mail ORDER BY id").all();
  assert.deepEqual(rows.map(r => r.error), [null, "Delivery failed"]);
  const log = JSON.stringify(rows);
  assert.ok(!log.includes(email) && !log.includes("oobCode"));
  for (const message of messages) {
    const token = /oobCode=([a-f0-9]{64})/.exec(message.text)[1];
    assert.ok(!log.includes(token));
  }
});

test("a new tab resumes only the public task paired with its verified email link",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,key_hash,disabled DEFAULT 0)");
  const origin="https://atlas.example",email="pilot@example.invalid",messages=[];
  const env={...envFor(db),NATIVE_ORIGIN:origin,ATLAS_EMAIL_ENROLMENT:"open",CERTIFICATE_EMAIL_FROM:"atlas@example.invalid",
    CLAIM_EMAIL:{async send(m){messages.push(m);return {messageId:"local"};}}};
  const post=(op,body,cookie="")=>accountEmail(new Request(origin+"/account/email/"+op,{method:"POST",
    headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify({email,...body})}),env);
  const record="urn:xeroth-atlas:question:12ad386b-88eb-847f-a527-f4807decdac5",revision="a".repeat(64);
  const task=new URLSearchParams({record,revision,milestone:"m1"}).toString();
  const send=async()=>{
    const r=await post("send",{task:task+"&next=https://example.invalid&revise=private"});
    const message=messages.at(-1).text;
    assert.ok(!message.includes(revision) && !message.includes("milestone"));
    const cookie=r.headers.get("set-cookie");
    assert.match(cookie,/Path=\/; Max-Age=1800; Secure; HttpOnly; SameSite=Strict/);
    const code=/oobCode=([a-f0-9]{64})/.exec(message)[1];
    assert.ok(!cookie.includes(code) && !cookie.includes(email));
    return {cookie:cookie.split(";")[0],code};
  };
  const first=await send(),second=await send();
  const verify=async(code,cookie)=>(await post("verify",{code,credit:"Pilot"},cookie)).json();
  await assert.rejects(verify(first.code,second.cookie),/latest link/);
  assert.deepEqual(await verify(second.code,second.cookie),{next:"/contribute?"+task});
  const last=await send();
  await assert.rejects(verify(last.code,last.cookie+"a"),/latest link/);
  db.close();
});

test("passkey help only offers email setup when registration is open",async()=>{
  const {passkeys}=await import("./passkeys.mjs");
  const db=new DatabaseSync(":memory:");
  const origin="https://atlas.example";
  const env={...envFor(db),NATIVE_ORIGIN:origin,ATLAS_EMAIL_ENROLMENT:"open",CERTIFICATE_EMAIL_FROM:"test@example.invalid",CLAIM_EMAIL:{}};
  for (const preview of [false,true]) {
    const r=await passkeys(new Request(origin+"/account/passkeys"),{...env,PREVIEW_KEY:preview?"test":undefined});
    const page=await r.text();
    assert.match(page,/Sign in with a passkey/);
    assert.match(page,/another device/);
    assert.equal(page.includes('href="/account/email"'),!preview);
    assert.match(r.headers.get("content-security-policy"),/img-src 'self'/);
    assert.match(r.headers.get("cache-control"),/no-store/);
  }
  db.close();
});
