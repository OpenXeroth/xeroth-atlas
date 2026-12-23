import assert from "node:assert/strict";
import {test} from "node:test";
import {DatabaseSync} from "node:sqlite";
import {sourceClaimPack,sourceClaim,acceptSourceClaim,listSourceClaims} from "./source-claim.mjs";
import {passageSources} from "./source-passage.mjs";
test("claim scope and both reviews are fixed before award, including competing publication",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE publications(id PRIMARY KEY,seq,archived);CREATE TABLE revisions(id,revision,kind,seq,body);CREATE TABLE referee_assignments(draft,revision,seat,reviewer,assigned_at,salt,commitment,body);CREATE TABLE referee_companions AS SELECT * FROM referee_assignments WHERE 0;INSERT INTO publications VALUES('a',1,0),('b',2,0)");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})})}};
  const [hash,source]=Object.entries(passageSources)[0];
  const pack=await sourceClaimPack(),form={task_type:"1",finding:"One scoped assertion.",claim_pack_sha256:pack.sha256,
    claim_conditions:"Common conditions",claim_definitions:"A defined variable",claim_units:"Dimensionless",claim_regime:"Small samples"};
  const fields={mode:"investigation",source_passage:{file_sha256:hash,offset:5,quote:"the fixed excerpt"},source_passage_sha256:"a".repeat(64)};
  await assert.rejects(sourceClaim(env,{...form,claim_units:""},fields));
  const claim=await sourceClaim(env,form,fields),draft={id:"x",nonce:"v"};
  await assert.rejects(acceptSourceClaim(env,draft,claim,null),{status:409});
  for(const id of ["one","two"])db.prepare("INSERT INTO referee_assignments(draft,revision,commitment,body) VALUES('x','v',?,?)").run(id,JSON.stringify({claim_test:{sha256:claim.sha256}}));
  const first=await acceptSourceClaim(env,draft,claim,null),second=await acceptSourceClaim(env,draft,claim,null);
  first("a").run();assert.throws(()=>second("b").run(),/UNIQUE/);
  await assert.rejects(sourceClaim(env,{...form,claim_conditions:"Common    conditions"},fields),{status:409});
  assert.ok(await sourceClaim(env,{...form,claim_regime:"Large samples"},fields));
  db.prepare("INSERT INTO revisions VALUES('i','r','investigation',1,?)").run(JSON.stringify({content:{source_claim:claim}}));
  assert.deepEqual((await listSourceClaims(env,new URLSearchParams({paper:source.paper}))).results,[]);
  db.exec("UPDATE publications SET archived=1 WHERE id='a'");
  const listed=await listSourceClaims(env,new URLSearchParams({paper:source.paper}));assert.deepEqual(listed.results[0].claim,claim);
  db.close();
});
