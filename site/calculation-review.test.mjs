import test from "node:test";
import assert from "node:assert/strict";
import {codeReviewInput} from "./calculation-review.mjs";
import {sha} from "./record.mjs";

test("an assigned referee pins an actual source line and distinguishes inspection from execution",async()=>{
  const text="rate = 0.05 * batch / 256\nprint(rate)\n",bytes=new TextEncoder().encode(text);
  const file={purpose:"calculation",sha256:await sha(bytes),bytes:bytes.length};
  const draft={owner:"owner",id:"draft",nonce:"revision"};
  const env={DB:{batch:async()=>[],prepare:()=>({bind:()=>({first:()=>({ok:1}),run:async()=>({})})})},STAGING:{get:async path=>{
    assert.equal(path,"drafts/owner/"+file.sha256);return new Response(bytes);
  }}};
  const p={code_review_version:1,printed_number:{file:file.sha256},artifacts:[file],field:"Optimization",target:{id:"source",revision:"123"}};
  const d={review_code_sha256:file.sha256,review_code_line:"1",review_code_quote:"rate = 0.05 * batch / 256",code_conclusion:"computed",
    code_check_method:"source_inspection",code_changed_input:"Set batch=512.",code_expected:"0.10",code_observed:"The expression gives twice the reference rate.",verdict:"accept"};
  const run=(change={})=>codeReviewInput(env,{id:"reviewer"},draft,p,{...d,...change});
  const r=await run();assert.equal(r.test.line_sha256,await sha(d.review_code_quote));
  assert.equal(r.test.method,"source_inspection");
  for(const change of [{review_code_line:"0"},{review_code_line:"2"},{review_code_sha256:"other"},{review_code_quote:"invented line"},{code_conclusion:"hard_coded"}])
    await assert.rejects(run(change),{status:409});
  const neg=await run({verdict:"reject",code_conclusion:"hard_coded"});assert.equal(neg.source.subject,r.source.subject);
  env.STAGING.get=async()=>new Response("unexpected bytes");
  await assert.rejects(run(),{status:409});
});

test("mechanical inputs carry only the program, its digest and the submission revision",async()=>{
  const {nextCodeReviewProgram}=await import("./calculation-admission.mjs");
  const source="print(0.05)\n", digest=await sha(source);
  const metadata={purpose:"calculation",bytes:source.length,sha256:digest};
  const d={id:"draft",nonce:"revision",owner:"private-owner",proposal:JSON.stringify({printed_number:{file:digest},artifacts:[metadata],contact:"private-contact"})};
  const env={DB:{prepare:()=>({bind:()=>({run:async()=>({}),first:()=>d})})},STAGING:{get:async()=>new Response(source)}};
  assert.deepEqual(await nextCodeReviewProgram(env),{program:{draft:"draft",revision:"revision",sha256:digest,source}});
});
