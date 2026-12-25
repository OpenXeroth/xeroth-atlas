import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { reviewPage, missionReader } from "./review-queue.mjs";
import { appointSenior, adjudicate } from "./senior-review.mjs";
import { appointField, prepareCertificates } from "./contribution-certificates.mjs";
import { recuse } from "./review-recusal.mjs";
import { sealReview } from "./referee-round.mjs";
import { canonical, sha } from "./record.mjs";
import { privateFile } from "./attachments.mjs";

const reviewQueue = async (...args) => (await reviewPage(...args)).results;

test("HTML and API expose only the reader's assessment and omit author metadata", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE publications(id PRIMARY KEY);
    CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,status,proposal,feedback,publication);
    CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,disabled DEFAULT 0);
    CREATE TABLE assessments(id PRIMARY KEY,draft,proposal_sha,reviewer,body);
    INSERT INTO desk_accounts(id,credit,role) VALUES('author','Author Name','contributor'),('reviewer','Reviewer','reviewer'),('second','Other','reviewer');
    INSERT INTO assessments VALUES('own','m','n','reviewer','{}'),('other','m','n','second','{"reason":"second opinion"}');
  `);
  const env = { DB: {
    prepare(query) { return {bind(...args) {
      const stmt=db.prepare(query);
      return {all: () => ({results:stmt.all(...args)}), first: () => stmt.get(...args), run: () => stmt.run(...args)};
    }}; },
    batch(statements) {
      db.exec("BEGIN");
      try { const result=statements.map(s => s.all()); db.exec("COMMIT"); return result; }
      catch (error) { db.exec("ROLLBACK"); throw error; }
    }
  }, PREVIEW_KEY:"isolated", STRIPE_IDENTITY_MODE:"test", STAGING: {get: () => ({body: "evidence"})} };
  db.exec(`CREATE TABLE revisions(id,revision,body);
    INSERT INTO revisions VALUES('anchor','v1','{"content":{"field":"Numerical analysis"}}'),
      ('anchor','v2','{"content":{"field":"Optics"}}');
    INSERT INTO desk_accounts VALUES('optics','Optics referee','reviewer',0),('noid','No identity','reviewer',0);`);
  await prepareCertificates(env);
  for (const [id,field] of [["reviewer","Numerical analysis"],["second","Numerical analysis"],["optics","Optics"]]) {
    db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES (?,'test',?,'2020')").run(id,id);
    await appointField(env,{reviewer:id,field,standing:"Independent controlled field appointment"});
  }
  const reviewer = {id:"reviewer", role:"reviewer"};
  const reader = {id:"machine", role:"mission_reader"};
  const proposal = {mode:"mission",credit:"Author Name",proposed_by:{name:"Author Name"},artifacts:[{sha256:"h"}]};
  const add = (id, owner, status, proposal) => db.prepare("INSERT INTO drafts VALUES(?,?,'n',?,?, 'operator notes',NULL)").run(id,owner,status,JSON.stringify(proposal));
  // Keep the old desk busy while walking beyond its original 50-submission ceiling.
  const backlog = Array.from({length:65},()=>crypto.randomUUID());
  for(const id of backlog)add(id,"author","received",proposal);
  add(crypto.randomUUID(),"author","received",{mode:"correction"});
  const firstPage=await reviewPage(env,reader);
  assert.deepEqual(firstPage.results.map(r=>r.id),backlog.slice(0,50));
  assert.equal(firstPage.next,backlog[49]);
  db.prepare("UPDATE drafts SET status='closed' WHERE id=?").run(firstPage.next);
  const lastPage=await reviewPage(env,reader,false,firstPage.next);
  assert.deepEqual(lastPage.results.map(r=>r.id),backlog.slice(50));
  assert.equal(lastPage.next,null);
  await assert.rejects(reviewPage(env,reader,false,"",51),{status:400});
  db.exec("DELETE FROM drafts");
  add("m","author","received",proposal);
  add("own","reviewer","received",{mode:"correction"});
  add("closed","author","closed",proposal);
  add("milestone","author","review",{mode:"investigation",target:{id:"anchor",revision:"v1"},milestone:{id:"m1"}});
  await reviewQueue({...env, STRIPE_IDENTITY_MODE:"live"},reviewer);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM referee_assignments").get().n,0);
  await reviewQueue({...env, PREVIEW_KEY:null},reviewer);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM referee_assignments").get().n,0);
  assert.deepEqual(await reviewQueue(env,{id:"optics",role:"reviewer"}),[]);
  assert.deepEqual(await reviewQueue(env,{id:"noid",role:"reviewer"}),[]);
  for (const desk of [true,false]) {
    const rows = await reviewQueue(env,reviewer,desk);
    assert.deepEqual(rows.map(x => x.id),["milestone"]);
    assert.equal(rows[0].assessment,null);
    assert.doesNotMatch(JSON.stringify(rows),/Author Name|second opinion|operator notes/);
  }
  // Historical reviews remain in custody. Previous exposure bars a new draw on this version.
  await assert.rejects(privateFile(env,reviewer,"m","h"),{status:404});
  const report = {credit:"Reviewer",basis:"operator",inspected:"Record",reason:"Independent calculation",disclosure:null};
  const draft = {id:"milestone",nonce:"n",status:"review"};
  const first = await sealReview(env,draft,reviewer,report,"accept");
  assert.equal((await sealReview(env,draft,reviewer,report,"accept")).data.assessment,first.data.assessment);
  await assert.rejects(sealReview(env,draft,reviewer,report,"reject"),{status:409});
  assert.throws(() => db.exec("UPDATE drafts SET status='accepted' WHERE id='milestone'"), /verdicts conflict/);
  const split = await sealReview(env,draft,{id:"second"}, {...report,credit:"Other",reason:"Conflicting calculation"},"reject");
  assert.notEqual(split.data.assessment,first.data.assessment);
  const splitDesk=(await reviewQueue(env,{id:"editor",role:"editor"})).find(x => x.id===draft.id);
  assert.equal(splitDesk.round.outcome,"senior review required");
  for (const r of splitDesk.round.reports) assert.equal(await sha(canonical([draft.id,draft.nonce,r.salt,r.body])),r.commitment);
  for (const status of ["accepted","closed","revision requested"]) {
    assert.throws(() => db.prepare("UPDATE drafts SET status=? WHERE id=?").run(status,draft.id), /verdicts conflict/);
  }
  db.exec("INSERT INTO desk_accounts VALUES('senior','Senior scientist','reviewer',0)");
  db.prepare("UPDATE drafts SET proposal=json_set(proposal,'$.field','Numerical analysis') WHERE id=?").run(draft.id);
  const requested={draft:draft.id,revision:draft.nonce,reviewer:"senior",field:"Numerical analysis",standing:"Operator inspected prior published work in this field."};
  const preview={...env,STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"disposable"};
  await assert.rejects(appointSenior(preview,requested),{status:409});
  db.exec("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES('senior','test','s','2026-12-04')");
  await assert.rejects(appointSenior({...preview,STRIPE_IDENTITY_MODE:"live"},requested),{status:409});
  await assert.rejects(appointSenior(preview,{...requested,reviewer:"reviewer"}),{status:409});
  await assert.rejects(appointSenior(preview,{...requested,field:"A different field"}),{status:409});
  await assert.rejects(appointSenior(preview,requested),{status:409});
  await appointField(preview,{reviewer:"senior",field:requested.field,standing:requested.standing});
  assert.equal((await appointSenior(preview,requested)).reviewer,"senior");
  const senior={id:"senior",role:"reviewer"};
  const assignedSplit=(await reviewQueue(env,senior)).find(x=>x.id===draft.id).round;
  assert(assignedSplit.senior_assignment);
  assert.deepEqual(assignedSplit.reports.map(x=>x.body.reason).sort(),["Conflicting calculation","Independent calculation"]);
  assert.doesNotMatch(JSON.stringify(assignedSplit),/Other|Reviewer|Author Name/);
  const independent={...report,basis:"independent_person",credit:"Senior scientist",disclosure:"No relationship",reason:"Recomputed both intervals and found the objection valid."};
  await assert.rejects(adjudicate(env,draft,senior,report,"reject"),{status:422});
  const result=await adjudicate(env,draft,senior,independent,"reject");
  assert.equal((await adjudicate(env,draft,senior,independent,"reject")).data.assessment,result.data.assessment);
  await assert.rejects(adjudicate(env,draft,senior,independent,"accept"),{status:409});
  const credits=db.prepare("SELECT commitment,reviewer,state FROM senior_review_credits").all();
  assert.deepEqual(credits.map(r=>[r.commitment,r.reviewer,r.state]),[[result.data.assessment,senior.id,"sealed"]]);
  assert.throws(()=>db.prepare("UPDATE drafts SET status='accepted' WHERE id=?").run(draft.id),/verdicts conflict/);
  db.exec("SAVEPOINT outcome");
  db.prepare("UPDATE drafts SET status='closed' WHERE id=?").run(draft.id);
  db.exec("ROLLBACK TO outcome; RELEASE outcome");
  const advisory = await reviewQueue(env, reader);
  assert.deepEqual(advisory.map(x => x.id), ["m","milestone"]);
  assert.doesNotMatch(JSON.stringify(advisory),/Author Name|second opinion|operator notes/);
  assert.equal(advisory[0].assessment,null);
  assert.equal(await (await privateFile(env,reader,"m","h")).text(),"evidence");
  await assert.rejects(privateFile(env,reader,"closed","h"),{status:404});
  const editor = await reviewQueue(env,{id:"editor",role:"editor"});
  assert.equal(editor[0].assessment.id,"other");
  assert.equal(editor[0].owner_credit,"Author Name");
  add("recusal","author","review",{field:"Numerical analysis"});
  await reviewQueue(env,reviewer);
  const key={id:"recusal",nonce:"n"};
  const roster=()=>db.prepare("SELECT reviewer,seat,commitment FROM referee_assignments WHERE draft='recusal' ORDER BY seat").all();
  const pair=roster();
  assert.equal(pair.length,2);
  const person=id=>({id,role:"reviewer"});
  const fresh=["reviewer","second","senior"].find(id=>!pair.some(a=>a.reviewer===id));
  db.prepare("UPDATE desk_accounts SET disabled=1 WHERE id=?").run(fresh);
  const left=person(pair[0].reviewer), right=person(pair[1].reviewer);
  const sealed=await sealReview(env,key,left,report,"accept");
  await assert.rejects(recuse(env,key,left,"Late recusal"),{status:409});
  await assert.rejects(recuse(env,key,person("optics"),"No assignment"),{status:409});
  await recuse(env,key,right,"Prior collaboration");
  await recuse(env,key,right,"Prior collaboration");
  await assert.rejects(recuse(env,key,right,"Changed reason"),{status:409});
  assert(!(await reviewQueue(env,right)).some(row=>row.id===key.id));
  assert.equal(roster().length,1);
  assert.equal(roster()[0].commitment,sealed.data.assessment);
  assert.throws(()=>db.exec("UPDATE drafts SET status='accepted' WHERE id='recusal'"),/verdicts conflict/);
  db.prepare("UPDATE desk_accounts SET disabled=0 WHERE id=?").run(fresh);
  const replacement=(await reviewQueue(env,person(fresh))).find(row=>row.id===key.id);
  assert.deepEqual(replacement.round.reports,[]);
  assert(!JSON.stringify(replacement).includes("Prior collaboration"));
  assert.equal(roster()[1].reviewer,fresh);
  await sealReview(env,key,person(fresh),report,"accept");
  assert.equal(roster()[0].commitment,sealed.data.assessment);
  db.exec("UPDATE drafts SET status='accepted' WHERE id='recusal'");
  await assert.rejects(reviewQueue(env,reader,true),{status:403});
});

test("machine credential is read-only even when its legacy account was an editor", () => {
  const account = {id:"machine",role:"editor"};
  const req = (path,method="GET") => new Request("https://atlas.xeroth.ai"+path,{method});
  assert.equal(missionReader(req("/api/v1/desk/queue"),account,"machine").role,"mission_reader");
  for (const path of ["/actions/decide","/actions/assess","/actions/mission-submit","/review-desk","/api/v1/desk/mine"]) {
    assert.equal(missionReader(req(path),account,"machine"),null);
    assert.equal(missionReader(req(path,"POST"),account,"machine"),null);
  }
});
