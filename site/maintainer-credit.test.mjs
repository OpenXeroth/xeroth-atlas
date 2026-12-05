import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {appointMaintainer,claimMaintainerReview} from "./maintainer-credit.mjs";
import {linkedGitHub} from "./github-account.mjs";
import {releaseAcceptances} from "./acceptance-manifest.mjs";

test("submitted maintainer reviews require distinct authors, linked identities and an appointment at submission",async t=>{
  const db=new DatabaseSync(":memory:");t.after(()=>db.close());
  for(const n of ["public","desk"])db.exec(readFileSync(new URL("../migrations/"+n+".sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO desk_accounts VALUES('a','Ada','contributor','test-key',0)");
  const env={DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})}),
    batch:ops=>{db.exec("BEGIN");try{const result=ops.map(op=>op.run());db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}},
    STAGING:{put:async()=>{}},STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"private",NATIVE_ORIGIN:"https://example.test",SOFTWARE_COMMIT:"test"};
  const a={id:"a",credit:"Ada",role:"contributor"},repo="OpenXeroth/xeroth-atlas",head="a".repeat(40);
  const claim=()=>claimMaintainerReview(env,a,{licence:"yes",pull:"4",review:"55"});
  await assert.rejects(claim(),{status:403});
  await linkedGitHub(env,a);db.exec("INSERT INTO github_accounts VALUES('a',12,'Ada','test','2024-01-01')");
  let author=11,submitter=13,reviewer=12,message="Contribute a fix",reviewTime="2022-01-01T00:00:00Z";
  t.mock.method(globalThis,"fetch",url=>{
    const p=new URL(url).pathname;
    if(p.endsWith("/comments"))return Response.json([{id:89,pull_request_review_id:55,user:{id:reviewer},path:"example.py",body:"Which unit is used here?",original_line:4}]);
    if(p==="/user/12")return Response.json({id:12,login:"Ada"});
    if(p.endsWith("/reviews/55"))return Response.json({id:55,user:{id:reviewer},pull_request_url:"https://api.github.com/repos/"+repo+"/pulls/4",commit_id:head,submitted_at:reviewTime,state:"COMMENTED",body:"Please clarify the units."});
    if(p.endsWith("/commits"))return Response.json([{sha:head,author:{id:author},committer:{id:author},commit:{message}}]);
    return Response.json({number:4,base:{repo:{id:1475831837,full_name:repo,private:false}},commits:1,user:{id:submitter},head:{sha:head}});
  });
  const appointment=ids=>appointMaintainer(env,{account:"a",active:true,related_github_ids:ids,reason:"Private test appointment"});
  await assert.rejects(claim(),{status:403});await appointment([19]);
  await assert.rejects(claim(),{status:403});
  reviewTime=new Date(Date.now()+1000).toISOString();
  submitter=12;await assert.rejects(claim(),{status:409});submitter=13;
  author=12;await assert.rejects(claim(),{status:409});author=19;await assert.rejects(claim(),{status:409});author=11;
  reviewer=19;await assert.rejects(claim(),{status:403});reviewer=12;
  message="A fix\nCo-authored-by: Ada <12+Ada@users.noreply.github.com>";await assert.rejects(claim(),{status:409});message="Co-authored-by: Unresolved Author";await assert.rejects(claim(),{status:409});message="Contribute a fix";
  const award=await claim();assert.ok(award.contribution);assert.deepEqual(await claim(),award);
  const {publication}=db.prepare("SELECT publication FROM contribution_certificates WHERE contribution=?").get(award.contribution);
  const receipts=await releaseAcceptances(env,publication);assert.equal(receipts.length,1);
  assert.equal(receipts[0].manifest.service.task_type,38);assert.equal(receipts[0].manifest.service.reviewed_commit,head);
});
