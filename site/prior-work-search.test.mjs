import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {eligibleSearcher, searchAward, omissionStatement} from "./prior-work-search.mjs";

test("two different confirmed omissions suspend only their original searcher",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE desk_accounts(id PRIMARY KEY);CREATE TABLE publications(id PRIMARY KEY);CREATE TABLE drafts(id PRIMARY KEY);INSERT INTO desk_accounts VALUES('first'),('other');INSERT INTO publications VALUES('initial'),('miss1'),('miss2'),('other')");
  const env={DB:{prepare(query){return {bind(...args){return{run:()=>db.prepare(query).run(...args),first:()=>db.prepare(query).get(...args)};}};},
    batch:async ops=>ops.map(o=>o.run())}};
  await (await searchAward(env,{identity:"original"},"first"))("initial").run();
  await omissionStatement(env,{search:"original",prior:{id:"one"}},"miss1").run();
  await eligibleSearcher(env,"first");
  assert.throws(()=>omissionStatement(env,{search:"original",prior:{id:"one"}},"miss2").run());
  const pending=await searchAward(env,{identity:"in flight"},"first");
  await omissionStatement(env,{search:"original",prior:{id:"two"}},"miss2").run();
  await assert.rejects(eligibleSearcher(env,"first"),{status:403});
  assert.throws(()=>pending("other").run());
  await (await searchAward(env,{identity:"independent"},"other"))("other").run();
  db.close();
});
