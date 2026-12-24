import assert from "node:assert/strict";
import test from "node:test";
import {savePreview,savedPreview,previewPage} from "./contribution-preview.mjs";
import {fields} from "./record.mjs";
import {assistedInput} from "./assisted-milestone.mjs";

test("a private preview survives multipart upload, repeated reads and distinct line endings",async()=>{
 const objects=new Map();
 const env={STAGING:{put:(k,v)=>objects.set(k,v),get:k=>objects.has(k)?{json:()=>JSON.parse(objects.get(k))}:null}};
 for(const text of ["one\ntwo\n","one\r\ntwo\r\n","\uFEFFone\ntwo"]){
   const f=new FormData();f.append("attachment1_text",new Blob([text]),"research.py");
   const input=await fields(new Request("https://atlas.example",{method:"POST",body:f}),true);
   assert.equal(input.attachment1_text,text);
   const id=await savePreview(env,"owner",input,{preview:"0".repeat(64),public_fields:{title:"Example"}});
   await assert.rejects(savedPreview(env,"other",id));
   for(let n=0;n<2;n++)assert.deepEqual((await savedPreview(env,"owner",id)).input,{...input});
   const html=await previewPage(id,await savedPreview(env,"owner",id)).text();
   assert.ok(html.includes("research.py"));assert.ok(!html.includes('name="attachment1_text"'));
 }
});
test("delegated work must pin an original mission milestone and pack",()=>{
 const d={target:"urn:xeroth-atlas:question:"+crypto.randomUUID(),revision:"a".repeat(64),milestone:"m1",evidence_kind:"argument",learned:"The bound holds.",pack_sha256:"b".repeat(64)};
 assert.deepEqual(assistedInput(d),d);
 for(const change of [{target:"new"},{gap_reason:"x"},{revise:"x"},{pack_sha256:"x"},{task_type:"23"}])assert.throws(()=>assistedInput({...d,...change}),{code:/./});
});

test("confirmation identifies the credited work and exact source without reflecting private input", async () => {
  const objects = new Map();
  const env = {STAGING:{put:(key,value)=>objects.set(key,value),
    get:key=>objects.has(key) ? new Response(objects.get(key)) : null}};
  const revision = "f".repeat(64);
  const fields = {
    credit:"A <Researcher>", target:{id:"urn:test",revision},
    source:"https://example.org/paper", locator:"Page 15", author_models:["assistant-v1"],
    milestone:{id:"m2",evidence_kind:"source_reading",pack:{body:{title:"Compare two sources"}}},
    artifacts:[{purpose:"explanation",license:"CC-BY-4.0",bytes:333,sha256:"b".repeat(64)}],
  };
  const input = {contact:"private@example.invalid",credit:"Unverified",attachment1_text:"notes\nsecond\nprivate-tail",
    attachment1_name:"<unsafe>.md"};
  const id = await savePreview(env,"owner",input,{preview:"a".repeat(64),public_fields:fields});
  const saved = await savedPreview(env,"owner",id);
  const response = previewPage(id,saved);
  assert.equal(response.headers.get("cache-control"),"private,no-store");
  const html = await response.text();
  for (const value of ["A &lt;Researcher&gt;", "m2 · Compare two sources", "source reading",
    "/records/urn%3Atest/revisions/"+revision, fields.source, fields.locator, "assistant-v1",
    "&lt;unsafe&gt;.md","333 bytes",fields.artifacts[0].sha256,"CC-BY-4.0"])
    assert.ok(html.includes(value),value);
  assert.doesNotMatch(html,/private@example|private-tail|Unverified|<unsafe>|<Researcher>/);
  assert.equal(saved.input.contact,input.contact);
  await assert.rejects(savedPreview(env,"stranger",id),{status:410});
  await assert.rejects(savedPreview(env,null,id),{status:403});
  objects.set("submission-previews/owner/"+id,JSON.stringify({...saved,expires:1}));
  await assert.rejects(savedPreview(env,"owner",id),{status:410});
});
