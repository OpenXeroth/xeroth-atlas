import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {blindWork,drawBlindWork,submitBlindReading,selectedBlindReading} from "./blind-contributor.mjs";
import {sha} from "./record.mjs";

test("the contributor sees only an anonymous statement and cannot amend a translation after sealing it",async()=>{
 const db=new DatabaseSync(":memory:");
 const env={DB:{prepare(query){return {bind(...args){return {
  first:()=>db.prepare(query).get(...args),run:()=>db.prepare(query).run(...args),all:()=>({results:db.prepare(query).all(...args)})
 }}}}}};
 db.exec("CREATE TABLE desk_accounts(id PRIMARY KEY); CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,proposal,status,publication); CREATE TABLE publications(id PRIMARY KEY,seq); CREATE TABLE revisions(id,revision,seq); CREATE TABLE referee_assignments(draft,revision,reviewer,commitment); CREATE TABLE mission_proof_openings(draft,revision,body);");
 for(const name of ["author","reader"])db.prepare("INSERT INTO desk_accounts VALUES(?)").run(name);
 const declaration="theorem anonymous_target (v1 : Int) : v1 % 6 = 0",hash=await sha(declaration);
 db.prepare("INSERT INTO drafts VALUES('private','author','rev',?,'received',NULL)").run(JSON.stringify({source:"source locator",formal_statement:{claim:{id:"claim",revision:"pin"}},author_models:["GPT-6"]}));
 db.prepare("INSERT INTO mission_proof_openings VALUES('private','rev',?)").run(JSON.stringify([{milestone:"claim",status:"closure_unestablished",challenge_export_sha256:"1".repeat(64),worked_instance:{status:"verified"},blind_readback:{status:"read",declaration,declaration_sha256:hash,report:{reading:"hidden automated reading"}}}]));
 const actor=id=>({id,role:"contributor"}),reader=actor("reader");
 assert.equal((await drawBlindWork(env,actor("author"))).assignment,null);
 await assert.rejects(drawBlindWork(env,{id:"ref",role:"reviewer"}),{status:403});
 const a=(await drawBlindWork(env,reader)).assignment;
 assert.deepEqual(Object.keys(a).sort(),["declaration","declaration_sha","token"]);
 assert.deepEqual((await drawBlindWork(env,reader)).assignment,a);
 const form={token:a.token,unseen:"yes",licence:"yes",declaration_sha:hash,basis:"second_model",reviewer_models:"GPT-6",independence:"yes",
  disclosure:"Test disclosure",reading:"Every integer is divisible by six.",assumptions:"The input is an integer.",conclusion:"Its remainder is zero.",limits:"There is no restriction on the input."};
 await assert.rejects(submitBlindReading(env,reader,form),/same model family/);
 await assert.rejects(submitBlindReading(env,actor("author"),form),/unavailable/);
 form.reviewer_models="Gemini 4";
 const result=await submitBlindReading(env,reader,form);
 assert.deepEqual(await submitBlindReading(env,reader,form),result);
 await assert.rejects(submitBlindReading(env,reader,{...form,conclusion:"Changed conclusion"}),/changed/);
 assert.equal((await blindWork(env,reader)).assignment,null);
 const check={blind_readback:{declaration_sha256:hash}};
 assert.equal(await selectedBlindReading(env,{id:"private",nonce:"rev"},"referee",result.digest,check),result.digest);
 await assert.rejects(selectedBlindReading(env,{id:"private",nonce:"rev"},"reader",result.digest,check),/exact declaration/);
 db.close();
});
