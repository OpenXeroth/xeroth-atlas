import assert from "node:assert/strict";
import test from "node:test";
import {milestonePack} from "./milestone-pack.mjs";
import {canonical,sha} from "./record.mjs";

test("a task pack binds the reviewed inputs, specific milestone, method and fixed theorem",async()=>{
 const m={id:"m1",title:"Sum",task:"Bound a sum",done_when:"Independent comparison",evidence:["lean_proof","argument"],formal_challenge:{theorem:"Example.sum",source:"theorem sum : True := by sorry",sha256:"a".repeat(64)}};
 const mission={id:"question",revision:"b".repeat(64),kind:"question",content:{sources:[],mission:{milestones:[m]}}};
 const proof=await milestonePack(mission,"m1","lean_proof");assert.equal(proof.sha256,await sha(canonical(proof.body)));
 assert.deepEqual(proof.body.fixed_theorem,m.formal_challenge);
 const argument=await milestonePack(mission,"m1","argument");assert.notEqual(proof.sha256,argument.sha256);
 assert.equal(argument.body.fixed_theorem,null);
 assert.notEqual(proof.sha256,(await milestonePack({...mission,revision:"c".repeat(64)},"m1","lean_proof")).sha256);
 await assert.rejects(milestonePack(mission,"m2","lean_proof"),{status:404});
});
