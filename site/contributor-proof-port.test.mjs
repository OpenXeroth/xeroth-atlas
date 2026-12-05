import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {preparePort,acceptPort,portPack} from "./contributor-proof-port.mjs";
import {receiveProof,requiredProof} from "./proof-admission.mjs";
import {sha} from "./record.mjs";
import port from "../examples/benford-replay/port-4.36.0.json" with {type:"json"};
import old from "../examples/benford-replay/receipt.json" with {type:"json"};
import {readFileSync} from "node:fs";

test("port credit requires the earlier qualified decision, the new proof attachment and the new kernel run",async()=>{
  const db=new DatabaseSync(":memory:");
  const env={DB:{prepare(q){return {bind(...a){return {first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a)};}};}}};
  db.exec("CREATE TABLE publications(id TEXT PRIMARY KEY,seq,archived); CREATE TABLE contribution_certificates(contribution,record,revision,publication); CREATE TABLE revisions(id,revision,seq,kind,body); CREATE TABLE drafts(id TEXT PRIMARY KEY,nonce,status,proposal)");
  const source=readFileSync(new URL("../examples/benford-replay/Challenge.lean",import.meta.url),"utf8");
  const pin={id:"earlier",revision:"b".repeat(64)},fixed={source,sha256:await sha(source),profile:"standard",theorem:old.theorem,toolchain_image:old.toolchain_image};
  const existing={...pin,content:{milestone:{pack:{body:{fixed_theorem:fixed}}},artifacts:[{purpose:"proof",sha256:old.solution_sha256}]}};
  const input={port_pack_sha256:(await portPack()).sha256,original_proof_sha256:old.solution_sha256};
  const fields={mode:"investigation",artifacts:existing.content.artifacts};
  await assert.rejects(preparePort(env,input,fields,existing),/archived qualified acceptance/);
  db.prepare("INSERT INTO publications VALUES('pub',1,1)").run();
  db.prepare("INSERT INTO contribution_certificates VALUES('original',?,?,'pub')").run(pin.id,pin.revision);
  const decision={content:{target:pin,referee_round:{verdict:"accept",proof_award_status:"qualified_before_opening",kernel_replay:{checks:[old]}}}};
  db.prepare("INSERT INTO revisions VALUES('decision','decision-rev',1,'review_decision',?)").run(JSON.stringify(decision));
  db.prepare("INSERT INTO revisions VALUES(?,?,1,'investigation',?)").run(pin.id,pin.revision,JSON.stringify(existing));
  await assert.rejects(preparePort(env,{...input,original_proof_sha256:"f".repeat(64)},fields,existing),/archived qualified acceptance/);
  const proof_port=await preparePort(env,input,fields,existing);
  const draft={target:pin,proof_port,artifacts:fields.artifacts};
  const nonce="d".repeat(64);
  db.prepare("INSERT INTO drafts VALUES('new',?,'review',?)").run(nonce,JSON.stringify(draft));
  const execution={draft:"new",revision:nonce,build:"00000000-0000-4000-a000-000000000000",result_sha256:"e".repeat(64)};
  for(const rejected of [old,{...port.receipt,kernels:["Lean"]},{...port.receipt,solution_sha256:"f".repeat(64)}]){
    await assert.rejects(receiveProof(env,{...execution,results:[rejected]}));
  }
  await receiveProof(env,{...execution,results:[port.receipt]});
  const replay=await requiredProof(env,{id:"new",nonce},draft);
  const commit=await acceptPort(env,proof_port,replay);
  assert.equal(replay.proof_port,"original");
  db.prepare("INSERT INTO publications VALUES('port',2,1)").run();
  await commit("port").run();
  await assert.rejects(acceptPort(env,proof_port,replay),/already has an accepted port/);
  db.exec("DROP TABLE accepted_proof_ports");
  db.prepare("INSERT INTO revisions VALUES('port-result','ported-rev',2,'investigation',?)").run(JSON.stringify({content:{proof_port}}));
  await assert.rejects(acceptPort(env,proof_port,replay),/already has an accepted port/);
  db.close();
});

test("the public archive admits an investigation port and exactly one kind of replay target",async()=>{
  const {default:Ajv}=await import("ajv/dist/2020.js");
  const {default:formats}=await import("ajv-formats");
  const schema=JSON.parse(readFileSync(new URL("../schemas/record.json",import.meta.url)));
  const kind=schema.allOf.find(rule=>rule.if?.properties?.kind?.const==="investigation");
  assert(kind.then.properties.content.propertyNames.enum.includes("proof_port"));
  const ajv=new Ajv({strict:false});formats(ajv);
  ajv.addSchema(schema);
  const check=ajv.compile({$ref:schema.$id+"#/properties/content/properties/referee_round/properties/kernel_replay"});
  const {state,...receipt}=port.receipt;
  const replay={build:"00000000-0000-4000-a000-000000000000",target:{id:"earlier",revision:"b".repeat(64)},result_sha256:"e".repeat(64),checks:[receipt]};
  assert(check({...replay,proof_port:"a".repeat(64)}),JSON.stringify(check.errors));
  assert(check({...replay,milestone:"m1"}));
  assert(!check(replay));
  assert(!check({...replay,proof_port:"a".repeat(64),milestone:"m1"}));
});
