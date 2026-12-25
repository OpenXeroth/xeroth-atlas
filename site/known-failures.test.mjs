import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {knownFailures} from "./known-failures.mjs";
import {sha} from "./record.mjs";

test("a missed fault in a recomputed number leaves with the program that the reviewers read",async()=>{
  const db=new DatabaseSync(":memory:"),program='seconds = 171 / 1000\nprint("sequential rate", f"{1 / seconds:.4f}", "1/s", sep="\\t")\n',data=new TextEncoder().encode(program),hash=await sha(data);
  const env={DB:{prepare:q=>({bind:(...a)=>({first:async()=>db.prepare(q).get(...a),all:async()=>({results:db.prepare(q).all(...a)})})})},
    STAGING:{get:async key=>key==="drafts/atlas-planted/"+hash ? {arrayBuffer:async()=>data.slice().buffer} : null}};
  db.exec(`CREATE TABLE drafts(id,nonce,owner,proposal,status);
    CREATE TABLE planted_faults(draft,revision,field,planted,kind,mark,sentence,because,shown);
    CREATE TABLE fault_scores(draft,revision,model,assistant,caught)`);
  const job={id:"number:1401.6606v2:c030:1",kind:"number",question:"Does Table 5 give 5 frames per second?",inputs:{},answer:{verdict:"follows",computed:"5.8480"},sha256:"f".repeat(64)};
  db.prepare("INSERT INTO drafts VALUES('d','n','atlas-planted',?,'withdrawn')").run(JSON.stringify({title:"The sequential rate",body:"The rate follows from Table 5.",job,artifacts:[{purpose:"calculation",media_type:"text/x-python",sha256:hash,bytes:data.length}]}));
  db.prepare("INSERT INTO planted_faults VALUES('d','n','Computer science','2026','changed number','171','seconds = 171 / 1000','Table 5 gives another time.',?)").run(JSON.stringify(["PAPER: arXiv 1401.6606v2"]));
  db.exec("INSERT INTO fault_scores VALUES('d','n','claude-opus-5-6','Claude Code',0)");
  const [k]=await knownFailures(env),{inputs,sha256,...kept}=job;
  assert.deepEqual([k.set,k.title,k.learned,k.show,k.job],["number","The sequential rate","The rate follows from Table 5.",["PAPER: arXiv 1401.6606v2"],kept]);
  assert.deepEqual(k.attached,[{purpose:"calculation",media_type:"text/x-python",text:program}]);
});
