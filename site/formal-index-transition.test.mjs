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

test("both published lookup routes require explicit consent to use an older export", async () => {
  const {readFile} = await import("node:fs/promises");
  const {currentFormalSearch, latestTheorems} = await import("./api.mjs");
  const {paths} = JSON.parse(await readFile(new URL("assets/openapi.json", import.meta.url), "utf8"));
  const previous = {snapshot:"a".repeat(40), environments:[]};
  const latest = {snapshot:"b".repeat(40), environments:[], previous_indexed:previous};
  let ready = false;
  const env = {ARCHIVE:{
    head:async () => ready,
    get:async key => {
      if (key === "feeds/formalpedia-export.json") return {json:async () => latest};
      const snapshot = ready ? latest.snapshot : previous.snapshot;
      assert.equal(key, "imports/formalpedia/current-index/manifests/" + snapshot);
      return {json:async () => ({snapshot, blocks:[]})};
    }
  }};
  for (const [route,lookup,query] of [["current",currentFormalSearch,"q=Nat"],["live",latestTheorems,"theorem=Nat"]]) {
    const param = paths["/api/v1/library/"+route].get.parameters.find(p => p.name === "allow_previous");
    assert.equal(param.required, false);
    assert.deepEqual(param.schema.enum, ["1"]);
    ready = false;
    for (const suffix of ["","&allow_previous=0","&allow_previous=true"])
      await assert.rejects(lookup(env,new URLSearchParams(query+suffix)), {status:503});
    const params = new URLSearchParams(query+"&allow_previous=1");
    const older = await lookup(env,params);
    assert.equal(older.snapshot,previous.snapshot);
    assert.equal(older.latest_observed,latest.snapshot);
    assert.equal(older.index_current,false);
    ready = true;
    const current = await lookup(env,params);
    assert.equal(current.snapshot,latest.snapshot);
    assert.equal(current.index_current,true);
  }
});
