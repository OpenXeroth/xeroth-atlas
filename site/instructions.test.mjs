import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import history from "../schemas/instructions.json" with {type:"json"};
import {digestOf,instructionsApi,instructionsPage,markWeak,weakFor} from "./instructions.mjs";
import {published} from "./collection.fixture.mjs";
import {readersPage,readers} from "./readers.mjs";
import {plantTables} from "./paired-review.mjs";
import {repeatedTable} from "./repeated-tasks.mjs";

function store(db){
  const statement=(q,args)=>({first:async()=>db.prepare(q).get(...args),all:async()=>({results:db.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(db.prepare(q).run(...args).changes)}})});
  return {prepare:q=>({bind:(...args)=>statement(q,args)})};
}
const old="f".repeat(64);
function site(change){
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,kind,seq,title,body,status);CREATE TABLE heads(id,revision);CREATE TABLE publications(id,seq,archived)");
  const add=(id,seq,body,kind="investigation")=>{db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?,?,'{}')").run(id,"r"+seq,kind,seq,"Result "+id,JSON.stringify(body));if(kind==="investigation"){db.prepare("INSERT INTO heads VALUES(?,?)").run(id,"r"+seq);db.prepare("INSERT INTO publications VALUES(?,?,1)").run("p"+seq,seq);}};
  return {db,add,env:{DB:store(db),...published(change)}};
}

test("every set of instructions has a version, and a changed text needs a new one",async()=>{
  for(const [id,versions] of Object.entries(history)){
    assert.equal(await digestOf(id),versions.at(-1).sha256,"The instructions for "+id+" have changed. Add a version to schemas/instructions.json, with the date and what changed.");
    assert.deepEqual(versions.map(v=>v.version),versions.map((v,i)=>i+1));
    assert.ok(versions.every(v=>/^\d{4}-\d\d-\d\d$/.test(v.date) && v.changed.length>5));
  }
});

test("the texts are open, word for word, with the results made under each version",async()=>{
  const {env,add}=site();
  add("a",1,{content:{job:{instructions:history.connection[0].sha256}}});
  add("b",2,{content:{}});add("d",2,{content:{referee_round:{assistant_pair:[{instructions:history.review[0].sha256}]}}},"review_decision");
  const index=await (await instructionsPage(env,"")).text();
  for(const part of ["Read how one paper uses another","Review any submission","Report an error in a fixed scientific statement",'href="/instructions/reading"'])assert.ok(index.includes(part),part);
  const one=await (await instructionsPage(env,"connection")).text();
  for(const part of ["Version 1, 25 December 2026.","Read every listed passage in its place.","WHAT A REVIEWER DOES","This text has not been tested yet","1 result made or reviewed under it","Result a"])assert.ok(one.includes(part),part);
  assert.ok(!one.includes("Result b"));
  assert.match(await (await instructionsPage(env,"review")).text(),/Result b/);
  const {instructions}=await instructionsApi(env,"");
  assert.equal(instructions.length,Object.keys(history).length);
  assert.ok(instructions.every(s=>s.text.length>60 && s.title && s.versions.length),instructions.filter(s=>!(s.text.length>60 && s.title)).map(s=>s.id).join());
  await assert.rejects(instructionsPage(env,"nothing"),{status:404});
});

test("a version found to be weak names what was made under it",async()=>{
  const {env,add}=site(),was=history["error-report"];
  add("a",1,{content:{error_report:{pack_sha256:was[0].sha256}}});add("b",2,{content:{error_report:{pack_sha256:was[1].sha256}}});
  const because="It let a report through whose counterexample broke a printed condition.";
  await assert.rejects(markWeak(env,{set:"error-report",version:was.at(-1).version,because}),{code:"instructions_in_use"});
  await assert.rejects(markWeak(env,{set:"error-report",version:9,because}),{code:"instructions_unknown"});
  await assert.rejects(markWeak(env,{set:"error-report",version:1,because:"bad"}),{code:"reason_required"});
  add("c",3,{content:{error_report:{},milestone:{id:"m1",pack_sha256:was[0].sha256}}});
  // A mission step can be reviewed a second time. An error report cannot, so the owner is told of it by name.
  const marked=await markWeak(env,{set:"error-report",version:1,because});
  assert.equal(marked.reviewed_again,1);
  assert.deepEqual(marked.not_reviewed_again,[{title:"Result a",url:"https://atlas.xeroth.ai/records/a/revisions/r1"}]);
  const weak=await weakFor(env,"a","r1");
  assert.deepEqual([weak.because,weak.again,(await weakFor(env,"c","r3")).again],[because,0,1]);
  assert.ok(!await weakFor(env,"b","r2"));
  const page=await (await instructionsPage(env,"error-report")).text();
  assert.match(page,/Found to be weak on/);assert.ok(page.includes(because));
  assert.equal((await instructionsApi(env,"error-report")).versions[0].weak,because);
});

test("the site says how often each model misses a fault, and gives planted faults only in tens",async()=>{
  const {env,db}=site(),tests=[{set:"claim",sha256:history.claim[0].sha256,model:"claude-opus-5-6",effort:"high",date:"2026-12-25",faults:20,found:19,sound:18,passed:17}];
  env.ARCHIVE=published({},{},put=>({measured:put(tests)})).ARCHIVE;
  let shown=await (await readersPage(env)).text();
  assert.ok(shown.includes("claude-opus-5-6 · high"),shown.slice(0,400));
  assert.match(shown,/<td>1 of 20<td>1 of 18/);
  assert.match(shown,/Fewer than ten such reports are in/);
  assert.match(await (await instructionsPage(env,"claim")).text(),/claude-opus-5-6 \(high\): found 19 of 20 known faults and returned 1 of 18 sound pieces/);
  assert.equal((await readers(env)).note,undefined);
  const corrected={...env,ARCHIVE:published({},{},put=>({measured:put(tests.map(t=>({...t,date:"2026-12-28"})))})).ARCHIVE};
  assert.match((await readers(corrected)).note,/corrected on 28 December 2026.*flatter the models/);
  for(const shown of [await readersPage(corrected),await instructionsPage(corrected),await instructionsPage(corrected,"claim")])assert.match(await shown.text(),/likely to flatter the models/);
  assert.match((await instructionsApi(corrected,"claim")).note,/flatter/);
  const later={...env,ARCHIVE:published({},{},put=>({measured:put([...tests.map(t=>({...t,date:"2026-12-28"})),...tests.map(t=>({...t,date:"2026-12-30"}))])})).ARCHIVE};
  assert.match((await readers(later)).note,/corrected on 28 December 2026.*changed again on 30 December 2026.*say little about other papers/);
  assert.match(await (await instructionsPage(later)).text(),/corrected on 28 December 2026 and 30 December 2026 after replies to them had been read, so the figures of those days are likely to flatter/);
  for(const q of [...plantTables,repeatedTable])db.exec("PRAGMA foreign_keys=OFF;"+q);
  const score=(n,caught)=>db.prepare("INSERT INTO fault_scores VALUES(?,?,0,'b','Claude','m','Statistics','claim','changed number',?,?)").run("d"+n,"r",caught,"2026-12-25T00:00:"+String(n).padStart(2,"0"));
  for(let n=0;n<9;n++)score(n,1);
  assert.deepEqual((await readers(env)).planted,[],"nine reports tell nothing");
  score(9,0);
  assert.deepEqual((await readers(env)).planted,[{assistant:"Claude",reports:10,accepted:1,kinds:[{kind:"changed number",reports:10,accepted:1}]}]);
  score(10,0);
  assert.equal((await readers(env)).planted[0].accepted,1,"the eleventh waits for the next ten");
  db.exec("INSERT INTO repeated_tasks VALUES('j','a','C','Codex','2026','said it could not be done','m','2026'),('k','a','C','Codex','2026','agreed','m','2026')");
  assert.deepEqual({...(await readers(env)).finished[0]},{assistant:"Codex",given:2,refused:1,agreed:1,differed:0});
  shown=await (await readersPage(env)).text();
  assert.match(shown,/<td>Codex<td>2<td>1<td>1<td>0/);
});

test("a paper names the version it was read under, and a weak version sends its claims to review first",async()=>{
  const {env}=site(),older="a".repeat(64),newer="b".repeat(64),because="It let the reader leave out a condition stated at the head of a section.";
  const reading=weak=>published({read_under:{reader:{set:"paper-reading",sha256:older,model:"claude-opus-5-5"}}},{},put=>({instructions:put([{id:"paper-reading",title:"Read a whole paper",text:"Read the WHOLE paper.",
    versions:[{version:1,date:"2026-12-02",sha256:older,changed:"First version.",commits:["c"],...(weak?{weak:{because,found:"2026-12-26"}}:{})},{version:2,date:"2026-12-26",sha256:newer,changed:"Asks for conditions stated once."}]}])})).ARCHIVE;
  const {paperPage}=await import("./public.mjs"),{weakReadings}=await import("./instructions.mjs"),paper=async()=>(await paperPage(env,"2606.27014")).text();
  env.ARCHIVE=reading(false);
  assert.match(await paper(),/How Atlas read this paper<\/summary><ul><li><a href="\/instructions\/paper-reading">Read a whole paper<\/a>, version 1, claude-opus-5-5/);
  assert.equal((await weakReadings(env)).size,0);
  env.ARCHIVE=reading(true);
  const text=await paper();
  assert.ok(text.includes("The instructions behind this reading were later found weak.</strong> "+because));
  const page=await (await instructionsPage(env,"paper-reading")).text();
  assert.match(page,/Read the WHOLE paper\./);
  assert.match(page,/Version 1<\/strong>, 2 December 2026\. First version\. <strong>Found to be weak on 26 December 2026/);
  assert.match(page,/1 result made or reviewed under it<\/summary><ul><li><a href="\/papers\/2606\.27014">/);
  assert.deepEqual([...await weakReadings(env)],[older]);
  assert.equal((await instructionsApi(env,"paper-reading")).versions[0].weak,because);
  assert.ok(!("commits" in (await instructionsApi(env,"paper-reading")).versions[0]));
});
