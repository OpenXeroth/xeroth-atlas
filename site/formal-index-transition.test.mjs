import test from "node:test";
import assert from "node:assert/strict";
import {previousSearchableExport,searchableExport} from "./current-formal-index.mjs";
import {proofSearch} from "./existing-proof.mjs";
test("public lookup keeps the last completed export across two incomplete successors",async()=>{
  const ready=new Set(["v1"]), archive={head:async path=>ready.has(path.split("/").at(-1))},env={ARCHIVE:archive};
  const view=id=>({snapshot:id,generated_at:"time-"+id,environments:[]});
  const first=view("v1"), second={...view("v2"),previous_indexed:await previousSearchableExport(archive,first)};
  const third={...view("v3"),previous_indexed:await previousSearchableExport(archive,second)};
  await assert.rejects(searchableExport(env,third),/still indexing/);
  assert.deepEqual(await searchableExport(env,third,true),{generation:first,latest_observed:"v3",index_current:false});
  await assert.rejects(proofSearch(env,{theorem:"Atlas.x"},[],async()=>({snapshot:"a".repeat(40),index_current:false,results:[]})),/still indexing/);
  ready.add("v3");
  assert.equal((await searchableExport(env,third)).generation.snapshot,"v3");
  assert.deepEqual(await previousSearchableExport(archive,third),view("v3"));
});
