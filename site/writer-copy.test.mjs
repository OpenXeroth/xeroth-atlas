import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {register} from "node:module";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
register("data:text/javascript,"+encodeURIComponent(`import {readFileSync} from "node:fs";
export async function resolve(s,c,next){return s==="cloudflare:workers"?{url:"data:text/javascript,export class DurableObject{}",shortCircuit:true}:next(s,c)}
export async function load(u,c,next){return u.endsWith(".json")?{format:"json",source:readFileSync(new URL(u)),shortCircuit:true}:next(u,c)}`));
const {localStorage,localWriter}=await import("./writer.fixture.mjs"),{copyKey,store}=await import("./writer-copy.mjs");
const sha=b=>createHash("sha256").update(b).digest("hex");

test("a writer gets the current views and indexes at its first call, whichever of them it already has",()=>{
  for(const missing of ["DROP INDEX revisions_by_publication","DROP VIEW qualified_heads; CREATE VIEW qualified_heads AS SELECT id,revision FROM heads WHERE 0",""]){
    const db=new DatabaseSync(":memory:"),held=()=>db.prepare("SELECT name,sql FROM sqlite_master WHERE name IN ('qualified_heads','revisions_by_publication') ORDER BY name").all();
    for(const name of ["public","desk"])db.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
    const whole=held();
    assert.equal(whole.length,2);
    db.exec(missing);
    localWriter(db,localStorage()).exec([{query:"SELECT 1",args:[]}]);
    assert.deepEqual(held(),whole,missing);
  }
});

test("a writer larger than one message is copied and restored whole, and a damaged copy changes nothing",async()=>{
  const db=new DatabaseSync(":memory:"),bucket=localStorage(),writer=localWriter(db,bucket);
  for(const name of ["public","desk"])db.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
  const said='“Two”\nlines, a \\ and "quotes" \u2028 end',account=db.prepare("INSERT INTO desk_accounts VALUES(?,?,'contributor',?,?)");
  for(let i=0;i<120;i++)account.run("a"+i,said+i,"k"+i,i);
  db.exec("DELETE FROM desk_accounts WHERE id='a50'");
  for(let i=0;i<20;i++)account.run("big"+i,"x".repeat(1.9e6)+i,"b"+i,0);
  db.exec("INSERT INTO mission_requests(id,owner,record,revision,captain,state) VALUES('r','a1','m','1','c','open')");

  const made=(await writer.backup()).value,copy=bucket.held.get(made.key);
  assert.equal(made.key,copyKey(sha(copy)));
  assert.equal(made.bytes,copy.length);
  assert.ok(copy.length>32*1024*1024);
  const {schema,data}=JSON.parse(copy);
  assert.deepEqual(data.desk_accounts,db.prepare("SELECT * FROM desk_accounts ORDER BY rowid").all().map(r=>({...r})));
  assert.ok(schema.some(s=>s.name==="heads") && Array.isArray(data.heads) && !data.heads.length);
  assert.equal(data.mission_requests[0].target,null);
  assert.deepEqual((await writer.backup()).value,made,"an unchanged writer gives the same copy");

  const fresh=()=>new DatabaseSync(":memory:"),blank=fresh(),target=localWriter(blank,bucket),loaded=(await target.load(made.key)).value;
  assert.equal(loaded.rows.desk_accounts,139);
  assert.deepEqual((await target.backup()).value,made);
  assert.deepEqual((await target.load(made.key)).value,loaded,"the same copy again is only compared");
  blank.exec("UPDATE desk_accounts SET credit='changed' WHERE id='a3'");
  assert.deepEqual((await target.load(made.key)).problem,{message:"The writer differs from the copy",status:409});

  const text=Buffer.from(copy).toString();
  for(const [damaged,why] of [[text.slice(0,-3),/damaged/],[text.replace(/"heads":\[\n[^]*?\n?\],\n/,""),/does not hold the rows of every table/],[text.replace('"a7"','"a8"'),/UNIQUE/],["[]",/damaged/]]){
    assert.notEqual(damaged,text);
    bucket.held.set("damaged",Buffer.from(damaged));
    const empty=fresh(),{problem}=await localWriter(empty,bucket).load("damaged");
    assert.match(problem.message,why);
    assert.equal(empty.prepare("SELECT count(*) AS n FROM sqlite_master").get().n,0,"nothing of a damaged copy stays");
  }
  assert.match((await target.load("missing")).problem.message,/does not hold this copy/);

  // Storage that does not answer: the writer is let go, and the half copy is taken back.
  const aborted=[],stuck={head:async()=>null,createMultipartUpload:async()=>({uploadPart:()=>new Promise(()=>{}),abort:async()=>{aborted.push(1);}})};
  await assert.rejects(store(stuck,()=>({schema:[],tables:["t"],rows:()=>[{a:1}]}),50),{status:503,message:/took too long/});
  assert.equal(aborted.length,1);
});
