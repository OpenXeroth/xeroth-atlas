import assert from "node:assert/strict";
import {test} from "node:test";
import {DatabaseSync} from "node:sqlite";
import {drawRounds,prepareRounds,sealReview} from "./referee-round.mjs";
import {editorPairHistory,privateDrawPage,recordPairAudit,pendingPairAudits} from "./referee-draws.mjs";

test("Private draws distinguish forced meetings from unlikely reciprocal approvals and preserve the certificate for audit",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE desk_accounts(id TEXT PRIMARY KEY,role TEXT,disabled INTEGER DEFAULT 0);
    CREATE TABLE drafts(id TEXT PRIMARY KEY,owner,nonce,status,proposal,feedback,publication);
    CREATE TABLE assessments(id TEXT PRIMARY KEY,draft,reviewer,proposal_sha,body);
    CREATE TABLE revisions(id,revision,body); CREATE TABLE publications(id TEXT PRIMARY KEY);
    INSERT INTO publications VALUES('pub');`);
  const env={DB:{prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)}),first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})}),
    batch(statements){db.exec("BEGIN");try{const rows=statements.map(s=>s.all());db.exec("COMMIT");return rows;}catch(err){db.exec("ROLLBACK");throw err;}}},
    STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"fixture",REVIEW_PAIR_POLICY:JSON.stringify({version:"test",odds:2,approvals:2})};
  await prepareRounds(env);
  const members=["a","b","c","d","e","f","g","h"];
  for(const id of members){
    db.prepare("INSERT INTO desk_accounts(id,role) VALUES(?,'reviewer')").run(id);
    db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES(?,'test',?,'now')").run(id,id);
    db.prepare("INSERT INTO reviewer_fields VALUES(?,'math','test','fixture','now')").run(id);
  }
  db.prepare("INSERT INTO desk_accounts(id,role) VALUES(?,?)").run("editor","editor");
  const editor={id:"editor",role:"editor"}, params=new URLSearchParams({first:"a",second:"b",month:new Date().toISOString().slice(0,7)});
  const draft=(id,owner)=>{db.prepare("INSERT INTO drafts VALUES(?,?,?,'received',?,'',NULL)").run(id,owner,id,JSON.stringify({field:"math"}));return {id,nonce:id};};
  const inject=(d,author,pool,picks)=>db.prepare("INSERT INTO referee_draw_input VALUES(?,?,?,?,?,?,?,NULL)").run(d.id,d.nonce,author,"math","test",JSON.stringify(pool),JSON.stringify(picks));
  const sign=(d,id)=>sealReview(env,d,{id},{basis:"independent_person",reason:"Recorded fixture comparison"},"accept");
  const forced=draft("forced","a");
  inject(forced,"a",["b","c"],["b","c"]);
  await sign(forced,"b");
  const partial=await editorPairHistory(env,editor,params);
  assert.equal(partial.first_as_author.sealed_accepts,0);
  assert.equal(partial.first_as_author.log_selection_evidence,0);
  await sign(forced,"c");
  const pending=draft("pending","a");inject(pending,"a",["b","c"],["b","c"]);await sign(pending,"c");
  const cert="f".repeat(64);
  db.prepare("INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)").run(cert,"a","forced","forced","record","1".repeat(64),"pub","math","test");
  for(const owner of ["a","b"])for(let i=0;i<3;i++){
    const other=owner==="a"?"b":"a", d=draft(owner+i,owner);
    if(db.prepare("SELECT 1 FROM referee_pair_holds").get())break;
    inject(d,owner,members.filter(x=>x!==owner),[other,"c"]);await sign(d,other);await sign(d,"c");
  }
  const pair=await editorPairHistory(env,editor,params);
  assert.ok(pair.hold);assert.equal(pair.certificate_audits[0].contribution,cert);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM referee_assignments WHERE draft='pending' AND reviewer='b'").get().n,0);
  assert.ok(db.prepare("SELECT commitment FROM referee_assignments WHERE draft='pending' AND reviewer='c'").get().commitment);
  const fresh=draft("new","a");await drawRounds(env,fresh.id);
  const history=await privateDrawPage(env,editor,new URLSearchParams());
  const row=history.results.find(x=>x.draft==="new");
  assert.equal(row.selected.length,2);assert.ok(!row.eligible.includes("a") && !row.eligible.includes("b"));
  assert.deepEqual([...row.selected].sort(),db.prepare("SELECT reviewer FROM referee_assignments WHERE draft='new' ORDER BY reviewer").all().map(x=>x.reviewer));
  await assert.rejects(privateDrawPage(env,{id:"a",role:"reviewer"},new URLSearchParams()),{status:403});
  const form={first:"a",second:"b",contribution:cert,revision:"1".repeat(64),outcome:"supported",evidence:"The fixed record and independent calculation agree."};
  await assert.rejects(recordPairAudit(env,editor,{...form,revision:"0".repeat(64)}),{status:409});
  const inbox=await pendingPairAudits(env,editor);assert.equal(inbox.results.length,1);assert.equal(inbox.results[0].checked,0);
  const checked=await recordPairAudit(env,editor,form);assert.deepEqual(await recordPairAudit(env,editor,form),checked);
  await assert.rejects(recordPairAudit(env,editor,{...form,outcome:"requires_correction"}),{status:409});
  assert.equal((await editorPairHistory(env,editor,params)).certificate_audits[0].disposition.outcome,"supported");
  assert.equal((await pendingPairAudits(env,editor)).results[0].checked,1);
  const insertService=(reviewer,id)=>{
    const sealed=db.prepare("SELECT commitment FROM referee_assignments WHERE draft='forced' AND reviewer=?").get(reviewer).commitment;
    db.prepare("INSERT INTO contribution_certificates VALUES(?,?,?,?,?,?,?,?,?)").run(id,reviewer,"forced",sealed,"service-"+id,"1".repeat(64),"pub","math","test");
  };
  const service="4".repeat(64),unrelated="5".repeat(64);
  insertService("b",service);
  insertService("c",unrelated);
  const affected=()=>db.prepare("SELECT contribution FROM referee_pair_certificate_audits ORDER BY contribution").all().map(r=>r.contribution);
  assert.deepEqual(affected(),[service,cert]);
  // Simulate upgrading an existing writer holding both the pair and its paid service.
  db.exec("DROP TRIGGER audit_pair_certificate_v2");
  db.prepare("DELETE FROM referee_pair_certificate_audits WHERE contribution=?").run(service);
  await prepareRounds(env);
  assert.deepEqual(affected(),[service,cert]);
  db.exec("DELETE FROM referee_pair_audit_findings; DELETE FROM referee_pair_certificate_audits; DELETE FROM referee_pair_holds");
  db.prepare("INSERT INTO referee_pair_holds VALUES('a','b','2026-12','{}','2026-12-01')").run();
  assert.deepEqual(affected(),[service,cert]);
  db.close();
});


test("Reciprocal selection evidence combines entire histories and ignores forced seats",async()=>{
  const {selectionEvidence}=await import("./referee-draws.mjs");
  const rows=[{pool:3,seats:2,selected:1},{pool:8,seats:2,selected:0},{pool:2,seats:2,selected:1}];
  const expected=Math.log(((1+0.25/2)*0.75+(1+0.5/2)*0.5)/3);
  assert(Math.abs(selectionEvidence(rows)-expected)<1e-12);
  assert.equal(selectionEvidence([{pool:2,seats:2,selected:1}]),0);
  assert(Number.isFinite(selectionEvidence(Array(10000).fill({pool:24,seats:2,selected:1}))));
});

test("work on a mission that was imported without a subject is drawn in the subject of its paper",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE desk_accounts(id TEXT PRIMARY KEY,role TEXT,disabled INTEGER DEFAULT 0);
    CREATE TABLE drafts(id TEXT PRIMARY KEY,owner,nonce,status,proposal,feedback,publication);
    CREATE TABLE assessments(id TEXT PRIMARY KEY,draft,reviewer,proposal_sha,body);
    CREATE TABLE revisions(id,revision,body); CREATE TABLE publications(id TEXT PRIMARY KEY);`);
  const env={DB:{prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)}),first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args)})}),
    batch(statements){return statements.map(s=>s.all());}},STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"fixture"};
  await prepareRounds(env);
  db.exec("INSERT INTO desk_accounts(id,role) VALUES('author','contributor')");
  const referees={s1:"Statistics",s2:"Statistics",l1:"Machine learning theory",l2:"Machine learning theory",p1:"Papers",p2:"Papers"};
  for(const [id,field] of Object.entries(referees)){
    db.prepare("INSERT INTO desk_accounts(id,role) VALUES(?,'reviewer')").run(id);
    db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES(?,'test',?,'now')").run(id,id);
    db.prepare("INSERT INTO reviewer_fields VALUES(?,?,'test','fixture','now')").run(id,field);
  }
  const libraries="urn:xeroth-atlas:question:e40f55b5-002c-8ebd-a26d-248a74069666",texts="urn:xeroth-atlas:question:f4fae21a-966d-83fc-aa7d-4cc45bfa14f1";
  const drawn=async(id,proposal)=>{
    db.prepare("INSERT INTO drafts VALUES(?,'author',?,'received',?,'',NULL)").run(id,id,JSON.stringify(proposal));
    await drawRounds(env,id);
    return db.prepare("SELECT reviewer FROM referee_assignments WHERE draft=? ORDER BY reviewer").all(id).map(r=>r.reviewer);
  };
  assert.deepEqual(await drawn("libraries",{field:"Papers",target:{id:libraries,revision:"r"}}),["s1","s2"]);
  assert.deepEqual(await drawn("texts",{target:{id:texts,revision:"r"}}),["l1","l2"]);
  assert.deepEqual(await drawn("other",{field:"Causal inference",target:{id:"urn:xeroth-atlas:question:other",revision:"r"}}),["s1","s2"]);
});
