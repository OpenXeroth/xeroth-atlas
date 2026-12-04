import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {confirmedErrorImpacts} from "./error-impact.mjs";

test("An earlier native writer installs the error lookup with its existing SQL transaction",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE revisions(id,revision,seq,body,kind,title);CREATE TABLE publications(seq,payload,archived);
    CREATE TABLE relations(id,revision,target,consumed,type);CREATE TABLE heads(id,revision);
    CREATE VIEW qualified_heads AS SELECT id,revision FROM heads WHERE 0;`);
  let batches=0;
  const env={DB:{prepare(query){return{bind:(...args)=>({all:()=>({results:db.prepare(query).all(...args)})})};},
    batch(statements){batches++;db.exec("BEGIN");try{const rows=statements.map(s=>s.all());db.exec("COMMIT");return rows;}catch(e){db.exec("ROLLBACK");throw e;}}}};
  const lookup=()=>confirmedErrorImpacts(env,"id","0".repeat(64),0);
  assert.deepEqual((await lookup()).results,[]);
  assert.deepEqual((await lookup()).results,[]);
  assert.equal(batches,1);
  // Old snapshot code only copied the qualified_heads view. Its output must still work.
  db.exec("DROP VIEW confirmed_error_impacts");
  assert.deepEqual(db.prepare("SELECT * FROM qualified_heads").all(),[]);
});
