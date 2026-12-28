import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {checkMissionAwardLimits} from "./mission-award-limits.mjs";
import {waiverMethod} from "./referee-eligibility.mjs";

function desk(){
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY, proposal TEXT, owner TEXT, status TEXT, publication TEXT); CREATE TABLE publications(id TEXT,seq INTEGER); CREATE TABLE revisions(seq INTEGER,kind TEXT,body TEXT,id TEXT,revision TEXT); CREATE TABLE relations(id TEXT,revision TEXT,type TEXT,target TEXT,consumed TEXT,role TEXT)");
  db.exec("ALTER TABLE publications ADD COLUMN archived INTEGER DEFAULT 1");
  const env={DB:{batch:async rows=>rows.map(r=>r.run()),prepare(query){return {bind(...args){return {first:()=>db.prepare(query).get(...args),run:()=>db.prepare(query).run(...args)};}};}}};
  const add=(id,proposal,status="received",publication=null)=>db.prepare("INSERT INTO drafts VALUES(?,?,'account',?,?)").run(id,JSON.stringify(proposal),status,publication);
  const accept=id=>db.prepare("UPDATE drafts SET status='accepted' WHERE id=?").run(id);
  return {db,env,add,accept};
}

test("racing completions and a sixth mission roll back, historic rows and UTC boundaries count",async()=>{
  const {db,env,add,accept}=desk();
  const milestone={target:{id:"mission"},milestone:{id:"m1"}};
  add("a",milestone);add("b",milestone);
  for(const id of ["a","b"])await checkMissionAwardLimits(env,{id},milestone);
  accept("a");
  assert.throws(()=>accept("b"),/already has an accepted completion/);
  await assert.rejects(checkMissionAwardLimits(env,{id:"b"},milestone),{status:409,taken:/^This answer passed\. Another answer to this milestone was accepted first/});
  const gapItem={target:{id:"other"},milestone:{id:"m1"}};
  add("firstGap",{...gapItem,gap:{reason:"missing_material"}});add("otherGap",{...gapItem,gap:{reason:"resource_limit"}});
  add("finished",gapItem);
  accept("firstGap");
  assert.throws(()=>accept("otherGap"),/already has a confirmed gap/);
  await assert.rejects(checkMissionAwardLimits(env,{id:"otherGap"},{...gapItem,gap:{}}),{status:409,taken:/^This report passed\. Another report of a gap/});
  await checkMissionAwardLimits(env,{id:"finished"},gapItem);accept("finished");
  const proposal={mode:"mission"};
  for(let i=0;i<6;i++){
    const pub="p"+i;
    const date=i===0?"1999-01-01":new Date().toISOString();
    db.prepare("INSERT INTO publications(id,seq) VALUES(?,?)").run(pub,i);
    db.prepare("INSERT INTO revisions(seq,kind,body) VALUES(?,'question',?)").run(i,JSON.stringify({content:{created_at:date}}));
    if(i<5)add("past"+i,proposal,"accepted",pub);
  }
  add("fifth",proposal,"received","p5");add("sixth",proposal);
  for(const id of ["fifth","sixth"])await checkMissionAwardLimits(env,{id},proposal);
  accept("fifth");
  assert.throws(()=>accept("sixth"),/five published missions/);
  // The monthly limit passes with the month, so nobody's work ends there.
  await assert.rejects(checkMissionAwardLimits(env,{id:"sixth"},proposal),e=>e.status===409 && !e.taken);
  assert.equal(db.prepare("SELECT status FROM drafts WHERE id='sixth'").get().status,"received");
  db.close();
});

test("the owner's founding phase lifts the monthly limit for the owner alone, and only while it is on",async()=>{
  const {db,env,add,accept}=desk();
  // The live site already holds the earlier trigger, which refuses every sixth mission.
  db.exec("CREATE TRIGGER enforce_mission_award_limits_v2 BEFORE UPDATE OF status ON drafts WHEN NEW.id='sixth' BEGIN SELECT RAISE(ABORT,'earlier trigger'); END");
  db.exec("CREATE TABLE desk_accounts(id TEXT PRIMARY KEY); INSERT INTO desk_accounts VALUES('account'),('another')");
  env.NATIVE_ORIGIN="https://atlas.xeroth.ai";
  const proposal={mode:"mission"},now=JSON.stringify({content:{created_at:new Date().toISOString()}});
  for(let i=0;i<5;i++){
    db.prepare("INSERT INTO publications(id,seq) VALUES(?,?)").run("p"+i,i);
    db.prepare("INSERT INTO revisions(seq,kind,body) VALUES(?,'question',?)").run(i,now);
    add("past"+i,proposal,"accepted","p"+i);
  }
  add("sixth",proposal);add("seventh",proposal);
  await assert.rejects(checkMissionAwardLimits(env,{id:"sixth"},proposal),{status:409});
  db.prepare("INSERT INTO referee_applications(id,applicant,profile,requested,method,reason,decided) VALUES('w','account','p','2026',?,'r','2026')").run(waiverMethod);
  const phase=(account,on)=>db.prepare("INSERT OR REPLACE INTO founding_phase VALUES(?,?,'2026')").run(account,on);
  phase("another",1);
  await assert.rejects(checkMissionAwardLimits(env,{id:"sixth"},proposal),{status:409});
  phase("account",1);
  await checkMissionAwardLimits(env,{id:"sixth"},proposal);accept("sixth");
  await checkMissionAwardLimits(env,{id:"seventh"},proposal);
  // Turned off between the check and the publication: the publication itself is refused.
  phase("account",0);
  assert.throws(()=>accept("seventh"),/five published missions/);
  phase("account",1);
  // Once certificates are issued, the limit holds for the owner too, whatever the phase was left at.
  await checkMissionAwardLimits(env,{id:"sixth"},proposal);
  db.prepare("UPDATE drafts SET status='received' WHERE id='sixth'").run();
  add("other",{milestone:{id:"m9"},target:{id:"elsewhere"}});
  await checkMissionAwardLimits({...env,STRIPE_IDENTITY_MODE:"live"},{id:"other"},{milestone:{id:"m9"}});
  assert.throws(()=>accept("seventh"),/five published missions/);
  await checkMissionAwardLimits(env,{id:"seventh"},proposal);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='trigger'").get().n,1);
  db.exec("UPDATE drafts SET owner='another'");
  assert.throws(()=>accept("seventh"),/five published missions/);
  db.close();
});

test("an accepted result gives way to its own new version, and to anyone's answer once an error in it is confirmed",async()=>{
  const {db,env,add,accept}=desk(),step={target:{id:"mission"},milestone:{id:"m1"}},taken={status:409,taken:/^This answer passed\. Another answer/};
  const result=(seq,id,revision,kind="investigation",body={})=>db.prepare("INSERT INTO revisions(seq,kind,body,id,revision) VALUES(?,?,?,?,?)").run(seq,kind,JSON.stringify({content:body}),id,revision);
  db.exec("INSERT INTO publications(id,seq) VALUES('p1',1),('p2',2)");
  result(1,"result","first");
  add("first",step,"accepted","p1");
  add("new version",{...step,republishes:{id:"result",revision:"first",type:"explores"}});
  add("version of another",{...step,republishes:{id:"elsewhere",revision:"r",type:"explores"}});
  add("rival",step);
  await checkMissionAwardLimits(env,{id:"new version"},step);
  for(const id of ["version of another","rival"]){
    await assert.rejects(checkMissionAwardLimits(env,{id},step),taken);
    assert.throws(()=>accept(id),/already has an accepted completion/);
  }
  result(2,"report","e","investigation",{error_report:{verdict:"wrong"}});
  db.exec("INSERT INTO relations VALUES('report','e','explores','result','first','revision investigated')");
  await checkMissionAwardLimits(env,{id:"rival"},step);
  accept("rival");
  // Now an answer that stands holds the step again.
  await assert.rejects(checkMissionAwardLimits(env,{id:"new version"},step),taken);
  db.close();
});
