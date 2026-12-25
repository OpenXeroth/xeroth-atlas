import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {query,searchWords} from "./api.mjs";

function store(){
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/public.sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO publications VALUES(1,'p1','{\"changes\":[]}',1)");
  db.exec("DROP TRIGGER reviewed_base");
  const add=(id,title,body,field,created_at)=>{
    db.prepare("INSERT INTO revisions VALUES(?,?,'question',?,?,'{}',1)").run(id,"r",title,JSON.stringify({content:{title,body,field,created_at}}));
    db.prepare("INSERT INTO heads VALUES(?,'r')").run(id);
  };
  add("q1","Which labels change on SanFrancisco150?","The decomposition selects its angle first.","Polarimetric radar remote sensing","2026-12-24T23:59:00.000Z");
  add("q2","How far does the echo peak depart?","A centred cylinder in water.","Ultrasonic scattering and inverse problems","2026-12-25T00:00:00.000Z");
  add("q3","Is the factor of 2 sharp?","The lower bound for conformal risk control.","Statistics");
  const DB={prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),all:()=>({results:db.prepare(q).all(...a)})})})};
  return {DB};
}
const found=async q=>(await query(store(),"questions",new URLSearchParams({q}))).results.map(r=>r.id);

test("a mission is found by its subject and by words in any order",async()=>{
  assert.deepEqual(await found("radar"),["q1"]);
  assert.deepEqual(await found("Radar?"),["q1"]);
  assert.deepEqual(await found("optics"),["q1","q2"],"the broad subject finds the narrower labels under it");
  assert.deepEqual(await found("angle radar"),["q1"],"one word in the text and one in the subject");
  assert.deepEqual(await found("conformal risk control"),["q3"]);
  assert.deepEqual(await found("control conformal"),["q3"]);
  assert.deepEqual(await found("radar cylinder"),[],"every word has to match the same mission");
  assert.deepEqual(await found(""),["q1","q2","q3"]);
  await assert.rejects(found("?!"),{status:400});
});

test("records are listed from a given day on, with the day each was published",async()=>{
  const from=async since=>(await query(store(),"questions",new URLSearchParams({since}))).results;
  assert.deepEqual((await from("2026-12-25")).map(r=>[r.id,r.created_at]),[["q2","2026-12-25T00:00:00.000Z"]]);
  assert.deepEqual((await from("2026-12-24")).map(r=>r.id),["q1","q2"]);
  await assert.rejects(from("yesterday"),{status:400});
});

test("punctuation, repeats and very long searches are reduced to words",()=>{
  assert.deepEqual(searchWords("  “Theorem 4.1”, theorem β-VAE "),["theorem","4.1","β-vae"]);
  assert.equal(searchWords(Array.from({length:40},(_,i)=>"w"+i).join(" ")).length,12);
});
