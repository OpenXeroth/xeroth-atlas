import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {enableScienceDecisions,settleScienceDecisions} from "./science-decision.mjs";
import {graceSeconds,milestoneReservations,returnClock,returnDecision,revisionTable,suggestedSource} from "./revision-loop.mjs";
import {assignmentsTable,companions} from "./paired-review.mjs";

function fixture(){
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE drafts(id TEXT PRIMARY KEY,owner,nonce,proposal,status,feedback);
    CREATE TABLE review_controls(owner,revision);
    CREATE TABLE senior_reviews(draft,revision,reviewer,body,commitment);
    CREATE TABLE desk_accounts(id TEXT PRIMARY KEY);
    INSERT INTO desk_accounts VALUES('a'),('b');
    ${assignmentsTable};${companions};`);
  const env={DB:{prepare:q=>({bind:(...p)=>({first:()=>db.prepare(q).get(...p),
    all:()=>({results:db.prepare(q).all(...p)}),run:()=>db.prepare(q).run(...p)})}),
    batch:stmts=>stmts.map(s=>s.run())}};
  return {db,env};
}
test("upgrade finds a legacy paired rejection once, keeps identities private and returns later objections",async()=>{
  const {db,env}=fixture();
  const vote=reason=>JSON.stringify({reason,verdict:"reject",credit:"secret",disclosure:"hidden"});
  db.exec(`INSERT INTO drafts VALUES('d','owner','v','{"mode":"mission"}','review','')`);
  db.prepare("INSERT INTO referee_assignments VALUES('d','v',0,'a','today',?,'salt','one')").run(vote("A"));
  db.prepare("INSERT INTO referee_companions VALUES('d','v','a','today','x','y','secret','packet','yes',?,'salt','two')").run(vote("B"));
  db.exec("CREATE TRIGGER paired_dispute_v1_referee_companions AFTER INSERT ON referee_companions BEGIN SELECT 1; END");
  await enableScienceDecisions(env);
  const results=[];
  const run=()=>settleScienceDecisions(env,async(d,v)=>{
    assert.equal(v,"reject");
    const result=await returnDecision(env,d);
    assert.equal(result.decision,"revision requested");
    assert.match(result.reason,/1\nA[\s\S]*2\nB/);
    assert.doesNotMatch(result.reason,/secret|hidden|salt/);
    returnClock(env,d,true).run();
    returnClock(env,d,true).run();
    results.push(d);
  });
  await run();await run();
  assert.equal(results.length,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM revision_requests").get().n,1);
  db.exec("INSERT INTO revision_requests(draft,revision,automatic) VALUES('d','old',1)");
  assert.equal((await returnDecision(env,results[0])).decision,'revision requested');
  db.close();
});

test("a split waits for adjudication, a rejection returns only adverse reasons",async()=>{
  const {db,env}=fixture();
  await enableScienceDecisions(env);
  db.exec(`INSERT INTO drafts VALUES('d','o','v','{"mode":"mission"}','review','');
    INSERT INTO referee_assignments VALUES('d','v',0,'a','today',NULL,NULL,NULL),('d','v',1,'b','today',NULL,NULL,NULL);
    UPDATE referee_assignments SET body='{"verdict":"accept","reason":"positive"}',salt='x',commitment='1' WHERE reviewer='a';
    UPDATE referee_assignments SET body='{"verdict":"reject","reason":"gap"}',salt='y',commitment='2' WHERE reviewer='b';
    INSERT INTO senior_reviews VALUES('d','v','s',NULL,NULL);`);
  assert.equal(db.prepare("SELECT count(*) n FROM pending_science_decisions").get().n,0);
  db.exec(`UPDATE senior_reviews SET body='{"verdict":"reject","reason":"senior finding"}',commitment='3'`);
  const result=[];
  await settleScienceDecisions(env,async d=>result.push(await returnDecision(env,d)));
  assert.match(result[0].reason,/gap[\s\S]*senior finding/);
  assert.doesNotMatch(result[0].reason,/positive/);
  db.close();
});

test("after a week only public work is suggested, consent and timing are scoped to the current version",async()=>{
  const {db,env}=fixture();
  db.exec(`${revisionTable};
    CREATE TABLE heads(id,revision); CREATE TABLE revisions(id,revision,body,kind,seq);
    CREATE TABLE publications(seq,archived);
    INSERT INTO heads VALUES('s','r');
    INSERT INTO revisions VALUES('s','r','{"content":{"title":"Paper"}}','source',1);
    INSERT INTO publications VALUES(1,1);
    INSERT INTO drafts VALUES('d','owner','v','{"mode":"mission","title":"secret","target":{"id":"s","revision":"r"}}','revision requested','private'),
      ('m','owner','v','{"mode":"investigation","target":{"id":"q","revision":"r"},"milestone":{"id":"m1"}}','revision requested','private');
    INSERT INTO revision_requests(draft,revision,automatic) VALUES('d','v',1),('m','v',1);`);
  const other={id:"other"};
  assert.ok((await milestoneReservations(env,"other")).waiting.has("q r m1"));
  db.prepare("UPDATE revision_requests SET requested=unixepoch()-?").run(graceSeconds);
  assert.equal(await suggestedSource(env,other),undefined);
  assert.ok((await milestoneReservations(env,"owner")).taken.has("q r m1"));
  const available=await milestoneReservations(env,"other");
  assert.equal(available.busy.size+available.waiting.size,0);
  db.exec("UPDATE drafts SET proposal=json_set(proposal,'$.invite_source',1) WHERE id='d'");
  assert.deepEqual({...await suggestedSource(env,other)},{id:"s",revision:"r",title:"Paper"});
  assert.equal(await suggestedSource(env,{id:"owner"}),undefined);
  db.exec("UPDATE drafts SET nonce='next'");
  assert.equal(await suggestedSource(env,other),undefined);
  db.close();
});

test("an upgrade recovers only an outstanding paired dispute, once, without disclosing training or superseding appointments",async()=>{
  const {db,env}=fixture();
  const add=(id,p={mode:"mission"})=>{
    db.prepare("INSERT INTO drafts VALUES(?,'owner',?,?,'review','')").run(id,id,JSON.stringify(p));
    db.prepare("INSERT INTO referee_assignments VALUES(?,?,0,'a','today',?,'salt',?)")
      .run(id,id,JSON.stringify({verdict:"accept",reason:"Supports the result",credit:"private"}),id);
    db.prepare("INSERT INTO referee_companions VALUES(?,?,'a','today','x','y','private','packet','yes',?,'salt',?)")
      .run(id,id,JSON.stringify({verdict:"reject",reason:"Counterexample",credit:"private"}),id+"2");
  };
  for(const id of ["open","control","appointed","stale","withdrawn"])add(id);
  add("challenge",{mode:"investigation",milestone:{},error_report:{},scientific_challenge:{}});
  add("report",{mode:"investigation",error_report:{}});
  db.exec(`INSERT INTO review_controls VALUES('owner','control');
    INSERT INTO senior_reviews VALUES('appointed','appointed','b',NULL,NULL);
    UPDATE drafts SET nonce='new' WHERE id='stale';
    UPDATE drafts SET status='withdrawn' WHERE id='withdrawn';`);
  await enableScienceDecisions(env);
  const outcomes=[];
  assert.deepEqual(db.prepare("SELECT draft FROM pending_science_decisions").all().map(r=>r.draft),["open"],"an earlier release must never find an error report in this queue");
  for(let i=0;i<2;i++)await settleScienceDecisions(env,async(d,v)=>{
    const ret=await returnDecision(env,d);
    outcomes.push([d.id,v,ret.decision]);
    db.prepare("UPDATE drafts SET status=? WHERE id=?").run(ret.decision,d.id);
    assert.match(ret.reason,/Counterexample[\s\S]*Supports the result/);
    assert.doesNotMatch(ret.reason,/private|salt|packet/);
  });
  assert.deepEqual(outcomes,[["open","split","revision requested"],["report","split","revision requested"]]);
  db.close();
});
