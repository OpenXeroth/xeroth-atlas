import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {accountEmail,createEmailAccount,emailEnrolment} from "./account-email.mjs";
import {passkeySession} from "./passkeys.mjs";
import {sha} from "./record.mjs";

function envFor(db){
  return {DB:{prepare(query){return {bind(...args){const s=db.prepare(query);return {first:()=>s.get(...args),run:()=>s.run(...args)};}};},batch(stmts){return stmts.map(s=>s.run());}}};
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
