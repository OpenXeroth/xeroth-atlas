import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {checkMissionAwardLimits} from "./mission-award-limits.mjs";

test("racing completions and a sixth mission roll back, historic rows and UTC boundaries count",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY, proposal TEXT, owner TEXT, status TEXT, publication TEXT); CREATE TABLE publications(id TEXT,seq INTEGER); CREATE TABLE revisions(seq INTEGER,kind TEXT,body TEXT)");
  const env={DB:{batch:async rows=>rows.map(r=>r.run()),prepare(query){return {bind(...args){return {first:()=>db.prepare(query).get(...args),run:()=>db.prepare(query).run(...args)};}};}}};
  const add=(id,proposal,status="received",publication=null)=>db.prepare("INSERT INTO drafts VALUES(?,?,'account',?,?)").run(id,JSON.stringify(proposal),status,publication);
  const accept=id=>db.prepare("UPDATE drafts SET status='accepted' WHERE id=?").run(id);
  const milestone={target:{id:"mission"},milestone:{id:"m1"}};
  add("a",milestone);add("b",milestone);
  for(const id of ["a","b"])await checkMissionAwardLimits(env,{id},milestone);
  accept("a");
  assert.throws(()=>accept("b"),/already has an accepted completion/);
  await assert.rejects(checkMissionAwardLimits(env,{id:"b"},milestone),{status:409});
  const gapItem={target:{id:"other"},milestone:{id:"m1"}};
  add("firstGap",{...gapItem,gap:{reason:"missing_material"}});add("otherGap",{...gapItem,gap:{reason:"resource_limit"}});
  add("finished",gapItem);
  accept("firstGap");
  assert.throws(()=>accept("otherGap"),/already has a confirmed gap/);
  await checkMissionAwardLimits(env,{id:"finished"},gapItem);accept("finished");
  const proposal={mode:"mission"};
  for(let i=0;i<6;i++){
    const pub="p"+i;
    const date=i===0?"1999-01-01":new Date().toISOString();
    db.prepare("INSERT INTO publications VALUES(?,?)").run(pub,i);
    db.prepare("INSERT INTO revisions VALUES(?,'question',?)").run(i,JSON.stringify({content:{created_at:date}}));
    if(i<5)add("past"+i,proposal,"accepted",pub);
  }
  add("fifth",proposal,"received","p5");add("sixth",proposal);
  for(const id of ["fifth","sixth"])await checkMissionAwardLimits(env,{id},proposal);
  accept("fifth");
  assert.throws(()=>accept("sixth"),/five published missions/);
  await assert.rejects(checkMissionAwardLimits(env,{id:"sixth"},proposal),{status:409});
  assert.equal(db.prepare("SELECT status FROM drafts WHERE id='sixth'").get().status,"received");
  db.close();
});
