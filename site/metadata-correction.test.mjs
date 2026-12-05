import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {correctedMetadata,metadataAward} from "./metadata-correction.mjs";

test("superseding one credited name preserves the original and the other authors",()=>{
  const content={authors:[{name:"A",role:"author"},{name:"B",role:"author"}]};
  const changed=correctedMetadata(content,[{field:"author",index:1,value:"C"}]);
  assert.deepEqual(changed.authors.map(a=>a.name),["A","C"]);assert.equal(content.authors[1].name,"B");
});

test("the metadata limit survives a race at the fiftieth acceptance",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE desk_accounts(id TEXT PRIMARY KEY);CREATE TABLE publications(id TEXT PRIMARY KEY);INSERT INTO desk_accounts VALUES('a');");
  const env={DB:{prepare(q){return {bind(...p){return {run:()=>db.prepare(q).run(...p),first:()=>db.prepare(q).get(...p)}}}}}};
  const m={sha256:"a".repeat(64),target:{id:"record",revision:"b".repeat(64)},field:"author",index:0,previous:null};
  const votes=[1,2].map(()=>({metadata_test:{sha256:m.sha256,comparison:"Original title checked",source_check:"Original source checked"}}));
  const seals=["b".repeat(64),"c".repeat(64)];
  const claim=index=>metadataAward(env,{...m,index},"a",{},votes,seals);
  for(let i=0;i<51;i++)db.prepare("INSERT INTO publications VALUES(?)").run(String(i));
  for(let i=0;i<49;i++){const write=await claim(i);await write(String(i)).run();}
  const last=await claim(49),racing=await claim(50); await last("49").run();
  assert.throws(()=>racing("50").run(),/Monthly metadata correction limit/);
  await assert.rejects(claim(50),{status:409});
  await assert.rejects(claim(10),/already supersedes/);
  db.close();
});
