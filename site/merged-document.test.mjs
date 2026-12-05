import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {claimDocument} from "./document-credit.mjs";
import {linkedGitHub} from "./github-account.mjs";
import {releaseAcceptances} from "./acceptance-manifest.mjs";

test("only separately attributable merged guides earn credit, once each and four per merge month",async t=>{
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  for(const name of ["public","desk"])db.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO desk_accounts VALUES('a','Ada','contributor','test-key',0)");
  const files=new Map();
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),
    all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})}),
    batch:ops=>{db.exec("BEGIN");try{const r=ops.map(op=>op.run());db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}}},
    STAGING:{put:(k,v)=>files.set(k,v)},STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"private",NATIVE_ORIGIN:"https://example.test",SOFTWARE_COMMIT:"test"};
  const a={id:"a",credit:"Ada",role:"contributor"},path="docs/guide.md",repo="OpenXeroth/xeroth-atlas";
  const claim=n=>claimDocument(env,a,{licence:"yes",pull:String(n),path});
  await assert.rejects(claim(1),{status:403});
  await linkedGitHub(env,a);db.exec("INSERT INTO github_accounts VALUES('a',12,'Ada','fixture','today')");
  let number=1,author=12,coauthored=false,corrupt=false,merged=true;
  t.mock.method(globalThis,"fetch",async url=>{
    const p=new URL(url).pathname.replace("/repos/"+repo,"");
    if(/^\/pulls\/\d+$/.test(p))number=Number(p.split("/").at(-1));
    const sha=String(number).padStart(40,"0"),text=Buffer.from("# Guide "+number+"\n");
    const blob=createHash("sha1").update("blob "+text.length+"\0").update(text).digest("hex");
    const file={filename:path,status:"modified",sha:blob,additions:1,deletions:1};
    if(p.endsWith("/commits"))return Response.json([{sha,author:{id:author},commit:{message:coauthored?"New guide\nCo-authored-by: Pat":"New guide"}}]);
    if(p.endsWith("/files"))return Response.json([file]);
    if(p.startsWith("/commits/"))return Response.json({files:[file]});
    if(p.startsWith("/contents/"))return Response.json({type:"file",encoding:"base64",size:text.length,sha:blob,content:corrupt?"eA==":text.toString("base64")});
    return Response.json({merged,base:{ref:"main",repo:{full_name:repo,id:1475831837}},commits:1,changed_files:1,merge_commit_sha:sha,merged_at:"2026-11-03T17:32:00Z",user:{id:12}});
  });
  merged=false;await assert.rejects(claim(1),{status:409});merged=true;
  author=19;await assert.rejects(claim(1),{status:409});author=12;
  coauthored=true;await assert.rejects(claim(1),{status:409});coauthored=false;
  corrupt=true;await assert.rejects(claim(1),{status:503});corrupt=false;
  for(let n=1;n<=4;n++){
    const award=await claim(n);assert.deepEqual(await claim(n),award);
    const p=db.prepare("SELECT publication FROM contribution_certificates WHERE contribution=?").get(award.contribution);
    const accepted=await releaseAcceptances(env,p.publication);assert.equal(accepted.length,1);
  }
  await assert.rejects(claim(5),{status:409});
  assert.equal(db.prepare("SELECT count(*) AS n FROM contribution_certificates").get().n,4);
  assert.equal(files.size,4);
});
