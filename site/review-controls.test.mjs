import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { registerControl } from "./review-controls.mjs";
import { drawRounds, sealReview } from "./referee-round.mjs";
import { appointField, prepareCertificates } from "./contribution-certificates.mjs";
import { sha } from "./record.mjs";

test("a missed private control freezes assignments until a fresh ten-item field check passes",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"owner-fixture",DB:{
    prepare(query){return {bind(...args){return {first:()=>db.prepare(query).get(...args),all:()=>({results:db.prepare(query).all(...args)}),run:()=>db.prepare(query).run(...args)};}};},
    batch(statements){db.exec("BEGIN");try{const result=statements.map(s=>s.all());db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}
  }};
  db.exec(`CREATE TABLE desk_accounts(id PRIMARY KEY,key_hash,role,disabled DEFAULT 0);
    CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,status,proposal);
    CREATE TABLE revisions(id,revision,body);
    CREATE TABLE assessments(id PRIMARY KEY,draft,reviewer,proposal_sha,body);
    INSERT INTO desk_accounts(id,role) VALUES('reader','reviewer'),('peer','reviewer');`);
  const ownerKey="a".repeat(64), field="Optics";
  db.prepare("INSERT INTO desk_accounts(id,key_hash,role) VALUES('author',?,'contributor')").run(await sha(ownerKey));
  await prepareCertificates(env);
  for(const reviewer of ["reader","peer"]){
    db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES (?,'test',?,'2020')").run(reviewer,reviewer);
    await appointField(env,{reviewer,field,standing:"Prior field evidence"});
  }
  const active=()=>db.prepare("SELECT COUNT(*) n FROM review_holds WHERE cleared_score IS NULL").get().n;
  async function draft(id,kind,expected) {
    const nonce=await sha(id), input={owner_key:ownerKey,revision:nonce,field,kind,expected,evidence:"Reference calculation for "+id};
    if(kind) await registerControl(env,input);
    db.prepare("INSERT INTO drafts VALUES(?,'author',?,'received',?)").run(id,nonce,JSON.stringify({field}));
    if(kind) await assert.rejects(registerControl(env,{...input,expected:expected==="accept"?"reject":"accept"}),{status:409});
    await drawRounds(env,id);
    return {id,nonce,status:"received"};
  }
  async function pair(item,first,other) {
    const a=await sealReview(env,item,{id:"reader"},{basis:"independent_person"},first);
    const count=active();
    assert.equal((await sealReview(env,item,{id:"reader"},{basis:"independent_person"},first)).data.assessment,a.data.assessment);
    assert.equal(active(),count);
    return sealReview(env,item,{id:"peer"},{basis:"independent_person"},other);
  }
  const sentinel=await draft("contradicted","monitor","reject");
  await pair(sentinel,"accept","reject");
  assert.equal(active(),1);
  assert.throws(()=>db.exec("UPDATE drafts SET status='accepted' WHERE id='contradicted'"),/Training submission|verdicts conflict/);
  assert.throws(()=>db.exec("UPDATE drafts SET nonce='changed' WHERE id='contradicted'"),/frozen/);
  const ordinary=await draft("normal");
  const assignments=()=>db.prepare("SELECT count(*) n FROM referee_assignments WHERE draft='normal'").get().n;
  assert.equal(assignments(),0);
  for(let i=0;i<10;i++){
    const verdict=i%2?"reject":"accept";
    const item=await draft("failed-recheck-"+i,"requalification",verdict);
    await pair(item,"accept",verdict);
  }
  assert.equal(active(),1);
  for(let i=0;i<10;i++){
    const verdict=i%2?"accept":"reject";
    const item=await draft("recheck-"+i,"requalification",verdict);
    await pair(item,i===0?"accept":verdict,verdict);
    assert.equal(active(),i<9?1:0);
  }
  await drawRounds(env,ordinary.id);
  assert.equal(assignments(),2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM control_scores WHERE reviewer='reader'").get().n,21);
  db.close();
});
