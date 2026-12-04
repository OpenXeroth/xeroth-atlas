import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {createEmailAccount} from "./account-email.mjs";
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
