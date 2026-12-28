import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {missionList} from "./missions.mjs";
import test from "node:test";
import {milestoneDependencies} from "./milestone-dependencies.mjs";

test("a dependent milestone consumes the archived acceptance for each exact prerequisite",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE relations(id,revision,target,consumed,type,role); CREATE TABLE revisions(id,revision,kind,seq,body); CREATE TABLE publications(seq,archived)");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)})})})}};
  const mission={id:"study",revision:"v2",content:{opportunity:{},mission:{milestones:[
    {id:"sample"},{id:"method"},{id:"result",depends_on:["sample","method"]}]}}};
  db.prepare("INSERT INTO revisions VALUES('study','v2','question',0,?)").run(JSON.stringify(mission));
  const completed = async () => (await missionList(env,[mission]))[0].milestones_with_evidence;
  let seq=0;
  function lodge(id,milestone,extra={}){
    const s=++seq, revision="rev-"+id;
    db.prepare("INSERT INTO relations VALUES(?,?,?,?,?,?)").run(id,revision,"study",extra.mission || "v2","explores","revision investigated");
    const content={milestone:{id:milestone},...(extra.gap ? {gap:{reason:"missing_material"}} : {})};
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run(id,revision,"investigation",s,JSON.stringify({content}));
    const review={target:{id:extra.reviewed || id,revision},referee_round:{verdict:extra.verdict || "accept"}};
    db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)").run("decision"+s,"v","review_decision",s,JSON.stringify({content:review}));
    db.prepare("INSERT INTO publications VALUES(?,?)").run(s,extra.archived ?? 1);
  }
  assert.deepEqual(await milestoneDependencies(env,mission,"sample"),[]);
  lodge("old","sample",{mission:"v1"});lodge("gap","sample",{gap:true});
  lodge("pending","sample",{archived:0});lodge("unrelated","sample",{reviewed:"other"});
  lodge("rejected","sample",{verdict:"reject"});
  await assert.rejects(milestoneDependencies(env,mission,"result"),{code:"prerequisite_unmet",field:"depends_on",limit:"sample"});
  assert.equal(await completed(),0);
  lodge("observations","sample");
  lodge("duplicate","sample");
  assert.equal(await completed(),1);
  await assert.rejects(milestoneDependencies(env,mission,"result"),{code:"prerequisite_unmet",field:"depends_on",limit:"method"});
  lodge("protocol","method");
  assert.deepEqual(await milestoneDependencies(env,mission,"result"),[
    {milestone:"sample",id:"observations",revision:"rev-observations"},
    {milestone:"method",id:"protocol",revision:"rev-protocol"}]);
  assert.equal(await completed(),2);
  // Atlas takes the second lock off this step. An answer signed before still names both results, and one signed after
  // names only the first. A lock that still holds is asked for whatever the answer names.
  const {default:{steps}}=await import("../schemas/freed-steps-v1.json",{with:{type:"json"}});
  const freed=steps.find(s=>s.step==="m3" && s.from.join()==="m2");
  const unlocked={id:freed.mission,revision:freed.revision,content:{opportunity:{},mission:{milestones:[{id:"m1"},{id:"m2"},{id:"m3",depends_on:["m1","m2"]}]}}};
  for(const [id,milestone] of [["first","m1"],["second","m2"]]){
    lodge(id,milestone);
    db.prepare("UPDATE relations SET target=?,consumed=? WHERE id=?").run(freed.mission,freed.revision,id);
  }
  const first={milestone:"m1",id:"first",revision:"rev-first"},second={milestone:"m2",id:"second",revision:"rev-second"};
  assert.deepEqual(await milestoneDependencies(env,unlocked,"m3"),[first]);
  assert.deepEqual(await milestoneDependencies(env,unlocked,"m3",[first,second]),[first,second]);
  assert.deepEqual(await milestoneDependencies(env,unlocked,"m3",[second]),[first,second]);
  assert.deepEqual(await milestoneDependencies(env,unlocked,"m3",["m1","elsewhere"]),[first]);
  db.close();
});
