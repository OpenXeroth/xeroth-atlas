import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {currentAudit} from "./random-audit.mjs";
import {recusals} from "./review-recusal.mjs";

test("a peer on the original panel cannot inspect an audit of another referee or of a subsequent audit",async(t)=>{
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec(`CREATE TABLE desk_accounts(id TEXT PRIMARY KEY,credit TEXT);
    CREATE TABLE drafts(id TEXT PRIMARY KEY,owner TEXT);
    CREATE TABLE publications(id TEXT PRIMARY KEY);
    CREATE TABLE referee_assignments(draft,reviewer,revision,commitment);
    CREATE TABLE senior_reviews(draft,reviewer,revision,commitment);
    CREATE TABLE review_holds(reviewer,cleared_score);
    CREATE TABLE referee_pair_holds(first,second);
    INSERT INTO desk_accounts VALUES('peer','Peer referee'),('other','Other referee'),('auditor','Auditor');
    INSERT INTO drafts VALUES('d','author');
    INSERT INTO publications VALUES('p'),('prior');
    INSERT INTO referee_assignments VALUES('d','peer','round','peer-seal'),('d','other','round','other-seal');`);
  db.exec(recusals);
  const env={STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"test",DB:{
    prepare:q=>({bind:(...params)=>({first:()=>db.prepare(q).get(...params),all:()=>({results:db.prepare(q).all(...params)}),run:()=>db.prepare(q).run(...params)})}),
    batch:ops=>ops.forEach(op=>op.run())
  }};
  const a={id:"peer",role:"reviewer"};
  assert.deepEqual(await currentAudit(env,a),{assignment:null});
  db.exec(`INSERT INTO contribution_certificates VALUES('service','other','d','other-seal','rec','ver','p','geometry','test'),
    ('audit','auditor','d','report','report','ver','prior','geometry','test');
    INSERT INTO referee_identity(account,mode,attempt,session,verified_at) VALUES('peer','test','attempt','vs_test_peer','2026-01-01');
    INSERT INTO reviewer_fields VALUES('peer','geometry','test','qualified','2026-01-01');
    INSERT INTO random_audits(id,auditor,subject,checkpoint,pool,eligible,position,opened) VALUES('assignment','peer','service',3,'all_acceptances',1,0,'today');`);
  assert.deepEqual(await currentAudit(env,a),{assignment:null});
  db.exec(`INSERT INTO random_audits(id,auditor,subject,checkpoint,pool,eligible,position,opened,submitted,publication)
    VALUES('prior','auditor','service',2,'all_acceptances',1,0,'yesterday','yesterday','prior');
    UPDATE random_audits SET subject='audit' WHERE id='assignment';`);
  assert.deepEqual(await currentAudit(env,a),{assignment:null});
  db.exec(`DELETE FROM referee_assignments WHERE reviewer='peer';
    INSERT INTO review_recusals(draft,revision,reviewer,reason,seat,assigned_at) VALUES('d','round','peer','Conflict','0','yesterday');`);
  assert.deepEqual(await currentAudit(env,a),{assignment:null});
  db.exec("DELETE FROM review_recusals; UPDATE contribution_certificates SET account='peer' WHERE contribution='service'");
  assert.deepEqual(await currentAudit(env,a),{assignment:null});
});
