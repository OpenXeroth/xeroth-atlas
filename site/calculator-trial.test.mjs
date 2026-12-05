import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {prepareCalculator,receiveCalculator,acceptCalculator,calculatorPack} from "./calculator-trial.mjs";

test("hidden-answer qualification binds the accepted program, frozen suite, build and draft",async()=>{
 const db=new DatabaseSync(":memory:");
 const env={DB:{prepare(q){return {bind(...a){return {first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a)};}};}}};
 db.exec("CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce,status,proposal);CREATE TABLE revisions(kind,body)");
 const {body:pack,sha256}=await calculatorPack();
 const files=[{sha256:"1".repeat(64),purpose:"calculation",bytes:200}];
 const spec=await prepareCalculator({calculator_pack_sha256:sha256},{mode:"investigation",artifacts:files});
 const draft={id:"00000000-0000-4000-a000-111111111111",nonce:"2".repeat(64)};
 db.prepare("INSERT INTO drafts VALUES(?,?,'review',?)").run(draft.id,draft.nonce,JSON.stringify({calculator:spec}));
 const pass={source_sha256:files[0].sha256,draft:draft.id,revision:draft.nonce,class_id:spec.class_id,count:48,passed:48,valid_output:true,
  casebook_sha256:spec.casebook_sha256,program_sha256:"b".repeat(64),result_sha256:"3".repeat(64),driver_sha256:"4".repeat(64),image:pack.runtime_image,build:"10000000-0000-4000-a000-000000000000"};
 await assert.rejects(acceptCalculator(env,draft,spec),/awaits/);
 for(const change of [{casebook_sha256:"5".repeat(64)},{passed:49},{valid_output:false},{source_sha256:"6".repeat(64)}])
   await assert.rejects(receiveCalculator(env,{...pass,...change}));
 await receiveCalculator(env,{...pass,passed:47});
 await assert.rejects(acceptCalculator(env,draft,spec),/did not pass/);
 await assert.rejects(receiveCalculator(env,pass),/different trial/);
 const next={...draft,id:"00000000-0000-4000-a000-222222222222"};
 db.prepare("INSERT INTO drafts VALUES(?,?,'review',?)").run(next.id,next.nonce,JSON.stringify({calculator:spec}));
 await receiveCalculator(env,{...pass,draft:next.id});
 assert.equal((await acceptCalculator(env,next,spec)).passed,48);
 db.prepare("INSERT INTO revisions VALUES('investigation',?)").run(JSON.stringify({content:{calculator:{...spec,program_sha256:pass.program_sha256}}}));
 await assert.rejects(acceptCalculator(env,next,spec),/already received/);
 db.close();
});
