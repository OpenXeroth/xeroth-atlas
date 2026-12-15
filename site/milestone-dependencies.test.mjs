import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {milestoneDependencies} from "./milestone-dependencies.mjs";

test("a dependent milestone consumes the archived acceptance for each exact prerequisite",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE relations(id,revision,target,consumed,type,role); CREATE TABLE revisions(id,revision,kind,seq,body); CREATE TABLE publications(seq,archived)");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args)})})}};
  const mission={id:"study",revision:"v2",content:{mission:{milestones:[
    {id:"sample"},{id:"method"},{id:"result",depends_on:["sample","method"]}]}}};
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
  lodge("observations","sample");
  await assert.rejects(milestoneDependencies(env,mission,"result"),{code:"prerequisite_unmet",field:"depends_on",limit:"method"});
  lodge("protocol","method");
  assert.deepEqual(await milestoneDependencies(env,mission,"result"),[
    {milestone:"sample",id:"observations",revision:"rev-observations"},
    {milestone:"method",id:"protocol",revision:"rev-protocol"}]);
  db.close();
});
