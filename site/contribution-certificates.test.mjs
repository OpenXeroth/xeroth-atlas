import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { appointField, contributionAward, coveredFields, myCertificates, prepareCertificates } from "./contribution-certificates.mjs";
import { proposePage } from "./missions.mjs";

test("only independently qualified work creates an entitlement for the submitting account",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"isolated owner fixture",DB:{
    prepare(query){return {bind(...args){return {first:()=>db.prepare(query).get(...args), all:()=>({results:db.prepare(query).all(...args)}),run:()=>db.prepare(query).run(...args)};}};},
    batch(stmts){db.exec("BEGIN");try{const results=stmts.map(s=>s.all());db.exec("COMMIT");return results;}catch(err){db.exec("ROLLBACK");throw err;}}
  }};
  db.exec(`CREATE TABLE desk_accounts(id PRIMARY KEY,role,disabled);
    CREATE TABLE publications(id PRIMARY KEY);
    CREATE TABLE revisions(id,revision,body,seq,kind);
    CREATE TABLE drafts(id PRIMARY KEY,nonce,owner,status,publication);
    CREATE TABLE referee_assignments(draft,revision,reviewer,commitment,body,assigned_at);
    CREATE TABLE senior_reviews(draft,revision,reviewer,commitment,body,assigned_at);
    INSERT INTO desk_accounts VALUES ('author','contributor',0),('first','reviewer',0),('second','reviewer',0);
    INSERT INTO publications VALUES ('publication');
    INSERT INTO drafts VALUES ('draft','draft-revision','author','accepted','publication');
    INSERT INTO referee_assignments VALUES ('draft','draft-revision','first','one','{"basis":"independent_person"}','9999'),('draft','draft-revision','second','two','{"basis":"independent_person"}','9999');`);
  await prepareCertificates(env);
  for(const reviewer of ["first","second"]){
    const application={reviewer,field:"Optics",standing:"Recorded field qualification"};
    await assert.rejects(appointField(env,application),{status:409});
    db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES (?,'test',?,'2020')").run(reviewer,reviewer);
    await assert.rejects(appointField({...env,STRIPE_IDENTITY_MODE:"live"},application),{status:409});
    await appointField(env,application);
  }
  assert.deepEqual(await coveredFields(env),[],"a label outside the list is no field that a proposer can choose");
  await appointField(env,{reviewer:"first",field:"Statistics: multiple testing",standing:"Recorded field qualification"});
  assert.deepEqual([await coveredFields(env),await coveredFields({...env,STRIPE_IDENTITY_MODE:"live"})],[["Statistics"],[]]);
  assert.match(await (await proposePage({id:"a"},null,null,null,await coveredFields(env))).text(),/Research field\. Referees cover Statistics\. Add detail after a colon/,"the form names the fields that have a referee now");
  const draft={id:"draft",nonce:"draft-revision",proposal:"{}"}, record={id:"result",revision:"result-revision",content:{field:"Optics"}};
  const author={id:"author",role:"contributor"};
  async function publish(target=record,round={revision:draft.nonce}){await env.DB.batch((await contributionAward(env,draft,target,round)).write("publication"));}
  await publish({...record,content:{field:"Chemistry"}});
  await publish(record,null);
  db.exec("UPDATE desk_accounts SET disabled=1 WHERE id='first'");
  await publish();
  assert.deepEqual(await myCertificates(env,author),[]);
  db.exec("UPDATE desk_accounts SET disabled=0 WHERE id='first'");
  db.exec("UPDATE referee_assignments SET assigned_at='2000' WHERE reviewer='first'");
  await publish();
  assert.deepEqual(await myCertificates(env,author),[]);
  db.exec("UPDATE referee_assignments SET assigned_at='9999' WHERE reviewer='first'");
  const human={...env,STRIPE_IDENTITY_MODE:undefined,REFEREE_HUMAN_PREVIEW:"yes"};
  assert.equal((await contributionAward(human,draft,record,{})).qualified,false);
  db.exec("UPDATE referee_identity SET mode='human'; UPDATE reviewer_fields SET mode='human'");
  const decision=await contributionAward(human,draft,record,{revision:draft.nonce});
  assert.ok(decision.qualified);
  assert.equal(decision.contribution,null);
  db.exec("UPDATE desk_accounts SET disabled=1 WHERE id='second'");
  assert.throws(()=>env.DB.batch(decision.write("publication")),/NOT NULL/);
  db.exec("UPDATE desk_accounts SET disabled=0 WHERE id='second'");
  await env.DB.batch(decision.write("publication"));
  assert.deepEqual(await myCertificates(human,author),[]);
  assert.equal(db.prepare("SELECT researcher FROM independent_publications").get().researcher,"author");
  db.exec("UPDATE referee_identity SET mode='test'; UPDATE reviewer_fields SET mode='test'");
  const withheld=await contributionAward(env,draft,record,{revision:draft.nonce,plan_approval:{}});
  assert.equal(withheld.qualified,true);
  assert.equal(withheld.contribution,null);
  db.exec("UPDATE desk_accounts SET disabled=1 WHERE id='first'");
  assert.throws(()=>env.DB.batch(withheld.write("publication")),/NOT NULL/);
  db.exec("UPDATE desk_accounts SET disabled=0 WHERE id='first'");
  env.DB.batch(withheld.write("publication"));
  assert.equal(db.prepare("SELECT reason FROM reviewed_proof_awards").get().reason,"approved_plan_target_open");
  assert.deepEqual(await myCertificates(env,author),[]);
  const gap=await contributionAward(env,draft,record,{revision:draft.nonce,gap_return:{sha256:"a".repeat(64),certificate:"none_for_proving"}});
  assert.equal(gap.qualified,true);
  assert.equal(gap.contribution,null);
  await env.DB.batch(gap.write("publication"));
  assert.equal(db.prepare("SELECT evidence FROM reviewed_proving_gaps").get().evidence,"a".repeat(64));
  assert.deepEqual(await myCertificates(env,author),[]);
  const ready=await contributionAward(env,draft,record,{revision:draft.nonce});
  db.exec("UPDATE desk_accounts SET disabled=1 WHERE id='first'");
  assert.throws(()=>env.DB.batch(ready.write("publication")),/NOT NULL/);
  db.exec("UPDATE desk_accounts SET disabled=0 WHERE id='first'");
  await publish();
  const [owed]=await myCertificates(env,author);
  assert.equal(owed.revision,record.revision);
  assert.equal(owed.mode,"test");
  assert.deepEqual(await myCertificates(env,{id:"first",role:"reviewer"}),[]);
  await assert.rejects(myCertificates(env,{id:"machine",role:"mission_reader"}),{status:401});
  db.close();
});

test("a certificate hold lifts only for the decision on the same scientific revision and publication",async()=>{
  const {proofOnHoldSQL}=await import("./contribution-certificates.mjs");
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,seq,kind,body)");
  const put=db.prepare("INSERT INTO revisions VALUES (?,?,?,?,?)");
  put.run("result","v1",4,"investigation",JSON.stringify({content:{milestone:{evidence_kind:"lean_proof"}}}));
  const check=()=>db.prepare(`SELECT ${proofOnHoldSQL} AS held FROM revisions r WHERE r.kind='investigation'`).get().held;
  const decision=(seq,revision)=>put.run("decision","d",seq,"review_decision",JSON.stringify({content:{target:{id:"result",revision},referee_round:{decided_by:"proof_checkers"}}}));
  assert.equal(check(),1);
  decision(5,"v1");decision(4,"v2");assert.equal(check(),1);
  decision(4,"v1");assert.equal(check(),0);
  db.close();
});
