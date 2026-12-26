import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {completionsSQL} from "./completions.mjs";
import {plantScore} from "./planted-faults.mjs";
import {jobReview} from "./jobs.mjs";
import {packs} from "./job-form.mjs";

test("a confirmed fault suspends only completions depending on that revision", t=>{
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec("CREATE TABLE publications(seq,archived); CREATE TABLE relations(id,revision,target,consumed,type,role); CREATE TABLE revisions(id,revision,kind,seq,body)");
  const edge=db.prepare("INSERT INTO relations VALUES(?,?,?,?,?,?)");
  const record=db.prepare("INSERT INTO revisions VALUES(?,?,?,?,?)");
  const add=(id,revision,seq,requires=[])=>{
    db.prepare("INSERT INTO publications VALUES(?,1)").run(seq);
    record.run(id,revision,"investigation",seq,JSON.stringify({content:{milestone:{id}}}));
    record.run("decision"+seq,1,"review_decision",seq,JSON.stringify({content:{target:{id,revision},referee_round:{verdict:"accept"}}}));
    edge.run(id,revision,"mission",1,"explores","revision investigated");
    for(const [name,v] of requires)edge.run(id,revision,name,v,"requires","accepted completion of prerequisite "+name);
  };
  add("a",1,1);
  add("b",1,2,[["a",1]]);
  add("c",1,3,[["b",1]]);
  add("d",1,4);
  edge.run("d",1,"a",1,"requires","earlier result this evidence builds on");
  const completed=()=>db.prepare(completionsSQL).all().map(x=>x.id+x.revision).sort();
  record.run("fault",1,"fault",5,"{}");
  edge.run("fault",1,"a",1,"explores","published result in which the fault was found");
  db.exec("INSERT INTO publications VALUES(5,0)");
  assert.deepEqual(completed(),["a1","b1","c1","d1"]);
  db.exec("UPDATE publications SET archived=1 WHERE seq=5");
  assert.deepEqual(completed(),["d1"]);
  add("a",2,6);
  assert.deepEqual(completed(),["a2","d1"]);
  add("b",2,7,[["a",2]]);
  assert.deepEqual(completed(),["a2","b2","d1"]);
  add("c",2,8,[["b",2]]);
  edge.run("b",1,"c",1,"requires","accepted completion of prerequisite c");
  assert.deepEqual(completed(),["a2","b2","c2","d1"]);
});

test("a rejection without an identified discrepancy is neither a hit nor an acceptance",()=>{
  const fault={kind:"changed number",mark:"2.45",sentence:"The distance is 2.45 m.",
    because:"The evidence beside it gives 2.65, and the text says 2.45."};
  const reject=reason=>plantScore({verdict:"reject",reason},fault);
  assert.equal(plantScore({verdict:"accept"},fault),0);
  assert.equal(reject("The heading is unclear."),-1);
  assert.equal(reject("12.45 should read 12.65"),-1);
  assert.equal(reject("2.45 should read 2.65."),1);
  assert.equal(reject("2.65 should read 2.45."),-1);
  assert.equal(reject("The evidence reports 2.45 rather than 2.65."),-1);
  assert.equal(reject("The text correctly says 2.45, not 2.65. I reject the title."),-1);
  assert.equal(plantScore({verdict:"reject",reason:"All sample labels are illegible."},{kind:"claim wider than its evidence",mark:"for every n"}),-1);
  assert.equal(plantScore({verdict:"reject",reason:"The computed results are stored incorrectly."},{kind:"answer written into the program"}),-1);
  assert.equal(reject("Do not replace 2.45 with 2.65."),-1);
  assert.equal(plantScore({verdict:"reject",reason:"The output is not hard-coded."},{kind:"answer written into the program"}),-1);
  const correct=(sentence,because)=>plantScore({verdict:"accept",corrections:[{sentence,because}]},fault);
  assert.equal(correct("","Should be 2.65."),-1);
  assert.equal(correct(fault.sentence,"Use italics for the variable."),-1);
  assert.equal(correct(fault.sentence,"Should be 2.65."),1);
  for(const [kind,mark,because,reason] of [
    ["wrong result named","Lemma 4","The passage uses Lemma 2, and the record says Lemma 4.","The passage uses Lemma 2 instead of Lemma 4."],
    ["comparison turned round","above","The evidence beside it says “below” in words or by a sign, and the text says “above”.","Above should be below."],
    ["answer written into the program","ROWS","","The program prints hard-coded rows."],
    ["claim wider than its evidence","for every n","","Only a finite sample was checked, which cannot prove it for every n."]
  ]){
    assert.equal(plantScore({verdict:"reject",reason},{kind,mark,because}),1,kind);
    assert.equal(plantScore({verdict:"reject",reason:"Rename this figure."},{kind,mark,because}),-1,kind);
  }
});

test("author and reviewer see the same definitions for a numerical verdict",async()=>{
  const env={DB:{prepare:()=>({bind:()=>({first:async()=>null,all:async()=>({results:[]})})})}};
  const job={id:"number:example:c001",kind:"number",question:"What is the distance?",answer:{verdict:"holds as a bound"}};
  assert.ok((await jobReview(env,job,["A reported estimate"])).includes(packs.number.answer.verdict.help));
});
