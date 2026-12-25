import assert from "node:assert/strict";
import {test} from "node:test";
import {DatabaseSync} from "node:sqlite";
import {enableScienceDecisions,settleScienceDecisions} from "./science-decision.mjs";
test("scientific reviews settle after agreement or a senior decision, with durable retry and confidential training",async()=>{
 const db=new DatabaseSync(":memory:");
 db.exec(`CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,proposal,status,feedback);
  CREATE TABLE review_controls(owner,revision);
  CREATE TABLE referee_assignments(draft,revision,reviewer,body,commitment);
  CREATE TABLE senior_reviews(draft,revision,reviewer,body,commitment);`);
 const env={DB:{prepare:q=>({bind:(...p)=>({first:()=>db.prepare(q).get(...p),all:()=>({results:db.prepare(q).all(...p)}),run:()=>db.prepare(q).run(...p)})}),
  batch(stmts){db.exec("BEGIN");try{const result=stmts.map(s=>s.run());db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}}};
 await enableScienceDecisions(env);
 const draft=(id,proposal)=>{db.prepare("INSERT INTO drafts VALUES(?,'owner',?,?,'review','')").run(id,id,JSON.stringify(proposal||{mode:"investigation",measurement:{}}));
  for(const role of ["a","b","senior"])db.prepare(`INSERT INTO ${role==="senior"?"senior_reviews":"referee_assignments"} VALUES(?,?,?,NULL,NULL)`).run(id,id,role);};
 const seal=(id,role,verdict)=>db.prepare(`UPDATE ${role==="senior"?"senior_reviews":"referee_assignments"} SET body=?,commitment=? WHERE draft=? AND reviewer=?`).run(JSON.stringify({verdict}),id+role,id,role);
 const queued=()=>db.prepare("SELECT count(*) n FROM pending_science_decisions").get().n;
 const results=[];
 const settle=()=>settleScienceDecisions(env,async(d,v)=>{results.push([d.id,v]);});
 for(const name of ["agree","split","training","withdraw"])draft(name);
 draft("mission",{mode:"mission"});db.prepare("INSERT INTO review_controls VALUES('owner','training')").run();
 for(const id of ["agree","split","training","withdraw","mission"])seal(id,"a","accept");
 assert.equal(queued(),0);
 for(const id of ["agree","training","withdraw","mission"])seal(id,"b","accept");
 seal("split","b","reject");assert.equal(queued(),2);
 db.prepare("UPDATE drafts SET status='withdrawn' WHERE id='withdraw'").run();
 await settleScienceDecisions(env,async()=>{throw new Error("storage interrupted");});
 assert.equal(queued(),1);
 assert.equal(db.prepare("SELECT attempts FROM pending_science_decisions").get().attempts,1);
 await settle();assert.deepEqual(results,[]);
 db.exec("UPDATE pending_science_decisions SET next_attempt=0");
 seal("split","senior","reject");await settle();await settle();
 assert.deepEqual(results,[["agree","accept"],["split","reject"]]);assert.equal(queued(),0);
 for(const kind of ["metadata_correction","author_response","target_disproof","formal_statement","milestone"]){
   draft(kind,{mode:"investigation",[kind]:{}});seal(kind,"a","accept");seal(kind,"b","accept");
 }
 assert.equal(queued(),5);await settle();assert.equal(queued(),0);
 // A place that is taken for good ends the later answer. Any other refusal is tried again.
 for(const id of ["late","waits"]){draft(id);seal(id,"a","accept");seal(id,"b","accept");}
 await settleScienceDecisions(env,async d=>{throw Object.assign(new Error("Refused"),{status:409,...(d.id==="late"?{taken:"Another answer was first."}:{})});});
 const state=id=>({...db.prepare("SELECT status,feedback FROM drafts WHERE id=?").get(id)});
 assert.deepEqual([state("late"),state("waits")],[{status:"withdrawn",feedback:"Another answer was first."},{status:"review",feedback:"Sealed reviews received. Refused"}]);
 assert.deepEqual(db.prepare("SELECT draft,attempts FROM pending_science_decisions").all().map(r=>({...r})),[{draft:"waits",attempts:1}]);
 db.close();
});

test("overlapping decisions return the stored result and its exact revision",async()=>{
 const {recordedDecision}=await import("./science-decision.mjs");
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE drafts(id,nonce,status,publication);CREATE TABLE publications(seq,id);CREATE TABLE revisions(id,revision,kind,seq,body,status);");
 const env={DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a)})})}};
 db.exec("INSERT INTO drafts VALUES('draft','input','accepted','pub'),('other','input','closed',NULL);INSERT INTO publications VALUES(7,'pub')");
 const insert=db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?)");
 insert.run('committed','real-revision','investigation',7,'{}','{}');
 insert.run('review','r1','review_decision',7,JSON.stringify({content:{target:{id:'committed',revision:'real-revision'},referee_round:{revision:'input',proof_award_status:'qualified_before_opening'}}}),'{}');
 const expected={status:'accepted',publication:'pub',record:{id:'committed',revision:'real-revision'},proof_award_status:'qualified_before_opening'};
 assert.deepEqual(await recordedDecision(env,'draft','input'),expected);
 assert.deepEqual(await recordedDecision(env,'other','input'),{status:'closed'});
 assert.equal(await recordedDecision(env,'draft','other revision'),null);db.close();
});
