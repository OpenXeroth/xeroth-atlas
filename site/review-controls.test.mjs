import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { controlTables, registerControl, scoreControls } from "./review-controls.mjs";
import { drawRounds, sealReview } from "./referee-round.mjs";
import { appointField, prepareCertificates } from "./contribution-certificates.mjs";
import {adjudicate} from "./senior-review.mjs";
import {readingReviewed,publishReadingCredits} from "./reading-review.mjs";
import {passageSources} from "./source-passage.mjs";
import { sha } from "./record.mjs";

test("a missed private control freezes assignments until a fresh ten-item field check passes",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"owner-fixture",DB:{
    prepare(query){return {bind(...args){return {first:()=>db.prepare(query).get(...args),all:()=>({results:db.prepare(query).all(...args)}),run:()=>db.prepare(query).run(...args)};}};},
    batch(statements){db.exec("BEGIN");try{const result=statements.map(s=>s.all());db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}
  }};
  db.exec(`CREATE TABLE desk_accounts(id PRIMARY KEY,key_hash,role,disabled DEFAULT 0);
    CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,status,proposal,publication);
    CREATE TABLE revisions(id,revision,body);
    CREATE TABLE publications(id PRIMARY KEY);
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
    db.prepare("INSERT INTO drafts VALUES(?,'author',?,'received',?,NULL)").run(id,nonce,JSON.stringify({field}));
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
  // These assignments already existed when the reviewer missed a different control.
  const pending=await draft("already-assigned"), delivered=await draft("already-sealed");
  const peerReport=await sealReview(env,pending,{id:"peer"},{basis:"independent_person"},"accept");
  const readerReport=await sealReview(env,delivered,{id:"reader"},{basis:"independent_person"},"reject");
  const senior=await draft("pending-senior");
  db.prepare("INSERT INTO senior_reviews(draft,revision,reviewer,field,standing,assigned_at) VALUES(?,?,'reader',?,'fixture','2000-01-01')").run(senior.id,senior.nonce,field);
  const sentinel=await draft("contradicted","monitor","reject");
  const [file,entry]=Object.entries(passageSources)[0];
  const gap={file_sha256:file,paper:entry.paper,offset:1,quote:"α",sha256:await sha("fixture gap")};
  const assessment={basis:"independent_person",reading_gap_test:{sha256:gap.sha256}};
  const source=readingReviewed({reading_gap:gap,field},assessment);
  assert.equal(source.length,2);
  assert.equal(source.reading,"gap");
  assert.throws(()=>readingReviewed({reading_gap:gap,field},{claim_test:assessment.reading_gap_test}));
  await sealReview(env,sentinel,{id:"reader"},assessment,"accept",source);
  await publishReadingCredits(env,sentinel.id);
  const credit=()=>db.prepare("SELECT state FROM reading_review_credits WHERE draft=? AND reviewer='reader'").get(sentinel.id).state;
  assert.equal(credit(),"sealed");
  await sealReview(env,sentinel,{id:"peer"},{basis:"independent_person"},"reject");
  await publishReadingCredits(env,sentinel.id);
  assert.equal(credit(),"missed_control");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM contribution_certificates").get().n,0);
  assert.equal(active(),1);
  const retained=db.prepare("SELECT reviewer,commitment FROM referee_assignments WHERE draft=? ORDER BY reviewer").all(pending.id);
  assert.deepEqual(retained.map(r=>[r.reviewer,r.commitment]),[["peer",peerReport.data.assessment]]);
  assert.equal(db.prepare("SELECT commitment FROM referee_assignments WHERE draft=? AND reviewer='reader'").get(delivered.id).commitment,readerReport.data.assessment);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM senior_reviews WHERE draft=?").get(senior.id).n,0);
  await assert.rejects(sealReview(env,pending,{id:"reader"},{basis:"independent_person"},"accept"),{status:403});
  await assert.rejects(adjudicate(env,senior,{id:"reader"},{basis:"independent_person",disclosure:"fixture"},"accept"),{status:409});

  assert.throws(()=>db.exec("UPDATE drafts SET status='accepted' WHERE id='contradicted'"),/Training submission|verdicts conflict/);
  assert.throws(()=>db.exec("UPDATE drafts SET nonce='changed' WHERE id='contradicted'"),/frozen/);
  const ordinary=await draft("normal");
  const assignments=()=>db.prepare("SELECT count(*) n FROM referee_assignments WHERE draft='normal'").get().n;
  assert.equal(assignments(),1);
  assert.equal(db.prepare("SELECT reviewer FROM referee_assignments WHERE draft=\x27normal\x27").get().reviewer,"peer","only the eligible peer may start");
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

test("a referee who quotes the planted sentence has found the fault, and one who quotes another has not",()=>{
  const db=new DatabaseSync(":memory:"),planted="The constant is sharp for every n.";
  const env={DB:{prepare:query=>({bind:(...args)=>({run:()=>db.prepare(query).run(...args)})})}};
  db.exec("CREATE TABLE desk_accounts(id PRIMARY KEY); CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,status); CREATE TABLE referee_assignments(draft,revision,seat,reviewer,assigned_at,body,commitment)");
  for(const q of controlTables)db.exec(q);
  const seen=(expected,...bodies)=>{
    for(const t of ["control_scores","review_holds","review_controls","referee_assignments","drafts"])db.exec("DELETE FROM "+t);
    db.exec("INSERT INTO drafts VALUES('x','author','n','review')");
    db.prepare("INSERT INTO review_controls VALUES('author','n','Optics','monitor',?,?)").run(expected,"Planted in the limits: "+planted+" It fails at n=3.");
    bodies.forEach((body,i)=>db.prepare("INSERT INTO referee_assignments VALUES('x','n',?,?,'2000',?,?)").run(i,"r"+i,JSON.stringify(body),"c"+i));
    for(const s of scoreControls(env,"x","n"))s.run();
    return db.prepare("SELECT correct FROM control_scores ORDER BY reviewer").all().map(r=>r.correct);
  };
  db.exec("INSERT INTO desk_accounts VALUES('author'),('r0'),('r1')");
  const quoting=sentence=>({verdict:"accept",corrections:[{sentence,because:"It fails at n=3."}]});
  assert.deepEqual(seen("reject",{verdict:"reject"},quoting(planted)),[1,1]);
  assert.deepEqual(seen("reject",{verdict:"accept"},quoting("Only n=1 is covered here.")),[0,0]);
  assert.deepEqual(seen("accept",{verdict:"accept"},quoting(planted)),[1,0],"a sound item needs no correction");
  db.close();
});
