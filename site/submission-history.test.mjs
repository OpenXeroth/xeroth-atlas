import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { submissionHistory, versionLine, versionsOf } from "./submission-history.mjs";

test("an author can revisit every draft while newer submissions arrive", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE drafts(id PRIMARY KEY, owner, nonce, status, feedback, publication, proposal);
    CREATE TABLE publications(id PRIMARY KEY, seq, archived);
    CREATE TABLE revisions(seq, body, kind, status)`);
  const env = {DB:{prepare(sql) {
    const stmt = db.prepare(sql);
    return {bind(...args) {return {all: () => ({results:stmt.all(...args)}), first: () => stmt.get(...args)};}};
  }}};
  const insert = db.prepare("INSERT INTO drafts VALUES(?,?,?,'received',NULL,NULL,'{}')");
  for (let i=0; i<107; i++) insert.run("draft-"+i, "owner", "version-"+i);
  insert.run("private", "other", "other-version");
  const owner = {id:"owner",role:"contributor"};
  const first = await submissionHistory(env,owner,null,100);
  assert.equal(first.results.length,100);
  assert.deepEqual(first.results[0].proposal,{});
  assert.equal(first.next,"draft-7");
  insert.run("later","owner","later-version");
  const last = await submissionHistory(env,owner,first.next,100);
  assert.equal(last.next,null);
  assert.deepEqual(last.results.map(row=>row.id),Array.from({length:7},(_,i)=>"draft-"+(6-i)));
  const desk = await submissionHistory(env,owner,first.next,30,true);
  assert.deepEqual(desk.results.map(row=>row.id),last.results.map(row=>row.id));
  assert.equal(desk.results[0].output,null);
  for (const cursor of ["missing","private"]) await assert.rejects(submissionHistory(env,owner,cursor,100),{status:400});
  await assert.rejects(submissionHistory(env,null,null,100),{status:401});
  db.close();
});

test("a work says how many versions of it there have been, and a copy keeps the number that its source had",async()=>{
  const db=new DatabaseSync(":memory:"),env={DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a)??null})})}};
  assert.equal(await versionsOf(env,"d","n3"),1);
  db.exec("CREATE TABLE draft_versions(draft TEXT,nonce TEXT);INSERT INTO draft_versions VALUES('d','n1'),('d','n2'),('d','n3')");
  assert.deepEqual([await versionsOf(env,"d","n3"),await versionsOf(env,"other","n1")],[3,1]);
  db.exec("CREATE TABLE planted_faults(draft TEXT,revision TEXT,source TEXT,versions INTEGER);INSERT INTO planted_faults VALUES('copy','c','d',2),('plain','c','',1)");
  assert.deepEqual([await versionsOf(env,"copy","c"),await versionsOf(env,"plain","c")],[2,1],"the number of the day on which the copy was made");
  assert.match(versionLine(4),/^This is version 4 of this work\./);
});
