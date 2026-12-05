import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {beginGitHub,finishGitHub,linkedGitHub,verifyGitHubSignature} from "./github-account.mjs";

test("GitHub linking verifies OpenSSH output, GitHub key ownership, expiry and one account per person",async(t)=>{
  const dir=mkdtempSync(join(tmpdir(),"atlas-test-github-"));
  const file=join(dir,"ed25519");
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync("ssh-keygen",["-q","-t","ed25519","-N","","-f",file]);
  const sign=(message,ns="atlas-github-account-v1")=>execFileSync("ssh-keygen",["-Y","sign","-n",ns,"-f",file],{input:message,stdio:["pipe","pipe","ignore"]}).toString();
  const key=readFileSync(file+".pub","utf8").trim().split(/\s+/).slice(0,2).join(" ");
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  db.exec("CREATE TABLE desk_accounts(id TEXT PRIMARY KEY); INSERT INTO desk_accounts VALUES('one'),('two')");
  const env={NATIVE_ORIGIN:"https://atlas.test",DB:{
    prepare:query=>({bind:(...args)=>({first:()=>db.prepare(query).get(...args),run:()=>db.prepare(query).run(...args)})}),
    batch:queries=>{db.exec("BEGIN");try{queries.forEach(q=>q.run());db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}}
  }};
  let registered=[],id=91;
  t.mock.method(globalThis,"fetch",async url=>{
    const p=new URL(url);assert.equal(p.origin,"https://api.github.com");
    if(p.pathname==="/users/example")return Response.json({id,login:"example",type:"User"});
    if(p.pathname==="/users/example/keys")return Response.json(registered);
    assert.equal(p.pathname,"/users/example/ssh_signing_keys");return Response.json([]);
  });
  const a={id:"one"},b={id:"two"};
  const initial=await beginGitHub(env,a,{login:"example"});const message=initial.challenge.message;
  const sig=sign(message);assert.equal(await verifyGitHubSignature(sig,message),key);
  await assert.rejects(verifyGitHubSignature(sig,message.trim()),{status:422});
  await assert.rejects(verifyGitHubSignature(sign(message,"git"),message),{status:422});
  await assert.rejects(finishGitHub(env,a,{signature:sig}),{status:403});
  registered=[{key}];
  await beginGitHub(env,b,{login:"example"});
  await assert.rejects(finishGitHub(env,b,{signature:sig}),{status:422});
  id=92;await assert.rejects(finishGitHub(env,a,{signature:sig}),{status:409});id=91;
  db.exec("UPDATE github_link_challenges SET expires=0 WHERE owner='one'");
  await assert.rejects(finishGitHub(env,a,{signature:sig}),{status:409});
  const fresh=await beginGitHub(env,a,{login:"example"});
  const saved=await finishGitHub(env,a,{signature:sign(fresh.challenge.message)});assert.equal(saved.linked.github_id,91);
  const rival=await linkedGitHub(env,b);await assert.rejects(finishGitHub(env,b,{signature:sign(rival.challenge.message)}),{status:409});
  await assert.rejects(linkedGitHub(env,{...a,agentTarget:"*"}),{status:403});
  assert.equal(db.prepare("SELECT count(*) AS n FROM github_accounts").get().n,1);
});
