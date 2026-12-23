import assert from "node:assert/strict";
import {test} from "node:test";
import {DatabaseSync} from "node:sqlite";
import {readingGapPack,readingGap,acceptReadingGap,listReadingGaps} from "./source-reading-gap.mjs";
import {passageSources} from "./source-passage.mjs";
test("a reading gap fixes its location and needs independent tests of the exact evidence",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE publications(id PRIMARY KEY,seq,archived);CREATE TABLE revisions(id,revision,kind,seq,body);CREATE TABLE referee_assignments(draft,revision,seat,reviewer,assigned_at,salt,commitment,body);CREATE TABLE referee_companions AS SELECT * FROM referee_assignments WHERE 0;INSERT INTO publications VALUES('a',1,0),('b',2,0)");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})})}};
  const [hash,entry]=Object.entries(passageSources)[0];
  const form={task_type:"2",reading_gap_kind:"undefined_symbol",reading_pack_sha256:(await readingGapPack()).sha256,
    reading_item:"Parameter M",reading_locator:"Equation 4",reading_search:"Equation, notation index and cited method",reading_limit:"The units of M cannot be established."};
  const fields={mode:"investigation",source_passage_sha256:"a".repeat(64),source_passage:{file_sha256:hash,offset:12,quote:"equation"}};
  await assert.rejects(readingGap(env,{...form,reading_gap_kind:"hard"},fields),{status:422});
  await assert.rejects(readingGap(env,{...form,reading_search:""},fields));
  const gap=await readingGap(env,form,fields),draft={id:"x",nonce:"r"};
  for(const c of ["1","2"])db.prepare("INSERT INTO referee_assignments(draft,revision,commitment,body) VALUES('x','r',?,?)").run(c,JSON.stringify({reading_gap_test:{sha256:gap.sha256}}));
  await assert.rejects(acceptReadingGap(env,draft,gap,{body:"{}"}),{status:409});
  const first=await acceptReadingGap(env,draft,gap,null),other=await acceptReadingGap(env,draft,gap,null);
  first("a").run();assert.throws(()=>other("b").run(),/UNIQUE/);
  await assert.rejects(readingGap(env,{...form,reading_search:"A longer description of the same search."},fields),{status:409});
  db.prepare("INSERT INTO revisions VALUES('i','r','investigation',1,?)").run(JSON.stringify({content:{reading_gap:gap}}));
  assert.deepEqual((await listReadingGaps(env,new URLSearchParams({paper:entry.paper}))).results,[]);
  db.exec("UPDATE publications SET archived=1 WHERE id='a'");
  assert.deepEqual((await listReadingGaps(env,new URLSearchParams({paper:entry.paper}))).results[0].gap,gap);
  db.close();
});
