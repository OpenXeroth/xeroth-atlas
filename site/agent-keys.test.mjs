import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {agentAccount,agentAction,agentGrant,checkAgentRoute} from "./agent-keys.mjs";

test("agent delegation follows the owner, target and current revocation in the submission transaction",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE desk_accounts(id TEXT PRIMARY KEY,credit TEXT,role TEXT,disabled INTEGER); INSERT INTO desk_accounts VALUES('owner','Owner','editor',0),('peer','Peer','contributor',0)");
  const env={DB:{prepare(query){return {bind(...args){const s=db.prepare(query);return {first:()=>s.get(...args),run:()=>({meta:s.run(...args)})};}};}}};
  const owner={id:"owner",role:"editor"},peer={id:"peer",role:"contributor"};
  const issue={agent_label:"Assistant",agent_target:"new",issue_request:crypto.randomUUID()};
  const issued=await agentAction(env,owner,"issue-agent",issue);
  const replay=await agentAction(env,owner,"issue-agent",issue);
  assert.equal(replay.id,issued.id);assert.equal(replay.agent_key,undefined);assert.ok(replay.issued_previously);
  await assert.rejects(agentAction(env,peer,"issue-agent",issue));
  const use=(path,method="POST")=>new Request("https://atlas.example"+path,{method,headers:{authorization:"Bearer "+issued.agent_key}});
  const req=use("/actions/submit");checkAgentRoute(req);
  for(const path of ["/actions/issue-agent","/actions/assess","/account/certificates","/internal/flush"])assert.throws(()=>checkAgentRoute(use(path)));
  const a=await agentAccount(req,env);assert.deepEqual([a.role,a.agentTarget,a.id],["contributor","new","owner"]);
  const guard=db.prepare("SELECT "+agentGrant+" AS allowed");
  assert.equal(guard.get(a.agentKey,a.id,"new").allowed,1);
  assert.equal(guard.get(a.agentKey,a.id,"other").allowed,0);
  assert.notEqual(db.prepare("SELECT key_hash FROM contributor_agent_keys").get().key_hash,issued.agent_key);
  await assert.rejects(agentAction(env,a,"issue-agent",{}));await assert.rejects(agentAction(env,peer,"revoke-agent",{agent_id:issued.id}));
  await agentAction(env,owner,"revoke-agent",{agent_id:issued.id});assert.equal(guard.get(a.agentKey,a.id,"new").allowed,0);
  await assert.rejects(agentAccount(req,env),/revoked/);
});
