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
  const accept=(id,publication=null)=>db.prepare("UPDATE drafts SET status='accepted',publication=COALESCE(?,publication) WHERE id=?").run(publication,id);
  // One publication holds a result and the decision on it, and sometimes other records and decisions.
  let seq=100;
  const put=(id,revision,kind,content)=>db.prepare("INSERT INTO revisions(seq,kind,body,id,revision) VALUES(?,?,?,?,?)").run(seq,kind,JSON.stringify({content}),id,revision);
  const publish=(publication,id,revision,verdict="accept")=>{seq++;db.prepare("INSERT INTO publications(id,seq) VALUES(?,?)").run(publication,seq);put(id,revision,"investigation",{});
    put("decision of "+publication,"d","review_decision",{target:{id,revision},...(verdict?{referee_round:{verdict}}:{})});};
  return {db,env,add,accept,put,publish};
}

test("racing completions and a sixth mission roll back, historic rows and UTC boundaries count",async()=>{
  const {db,env,add,accept,publish}=desk();
  const milestone={target:{id:"mission"},milestone:{id:"m1"}};
  add("a",milestone);add("b",milestone);
  for(const id of ["a","b"])await checkMissionAwardLimits(env,{id},milestone);
  publish("answer a","result","first");accept("a","answer a");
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

test("an accepted result gives way to its own new version, and to anyone's answer once it no longer counts",async()=>{
  const {db,env,add,accept,put,publish}=desk(),step={target:{id:"mission"},milestone:{id:"m2"}},taken={status:409,taken:/^This answer passed\. Another answer/};
  const rests=(id,revision,on,exact)=>db.prepare("INSERT INTO relations VALUES(?,?,'requires',?,?,'accepted completion of prerequisite m1')").run(id,revision,on,exact);
  const wrong=(id,revision)=>{const report="report on "+id+" "+revision;publish("publication of the "+report,report,"e");db.prepare("UPDATE revisions SET body=? WHERE id=?").run(JSON.stringify({content:{error_report:{verdict:"wrong"}}}),report);
    db.prepare("INSERT INTO relations VALUES(?,'e','explores',?,?,'revision investigated')").run(report,id,revision);};
  const free=id=>checkMissionAwardLimits(env,{id},step);
  const held=async id=>{await assert.rejects(free(id),taken);assert.throws(()=>accept(id),/already has an accepted completion/);};
  for(const id of ["rival","second rival"])add(id,step);
  // What was published before referees read it holds nothing.
  publish("p0","unread","first",null);add("unread",step,"accepted","p0");
  await free("rival");
  publish("p1","base","first");
  publish("p2","result","first");rests("result","first","base","first");
  put("plan","p","investigation",{});put("decision on the question","d","review_decision",{target:{id:"mission",revision:"m"}});
  add("first",step,"accepted","p2");
  add("new version",{...step,republishes:{id:"result",revision:"first",type:"explores"}});
  add("version of another",{...step,republishes:{id:"elsewhere",revision:"r",type:"explores"}});
  await free("new version");
  await held("version of another");await held("rival");
  // An error in the record of a completed plan, or in the text of the mission, is not an error in the result.
  wrong("plan","p");wrong("mission","m");
  await held("rival");
  // An error in the earlier step takes the result out of the count, and with it the hold on this step.
  wrong("base","first");
  await free("rival");
  publish("p3","base","second");
  publish("p4","result","second");rests("result","second","base","second");
  accept("new version","p4");
  await held("rival");
  // So does an error in the result itself. Its first version, which rested on the wrong step, does not hold the step again.
  wrong("result","second");
  await free("rival");
  publish("p5","answer of a rival","first");accept("rival","p5");
  await held("second rival");
  db.close();
});
