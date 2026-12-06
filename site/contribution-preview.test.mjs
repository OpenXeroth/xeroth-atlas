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
 const d={target:"urn:xeroth-atlas:question:"+crypto.randomUUID(),revision:"a".repeat(64),milestone:"m1",evidence_kind:"argument",pack_sha256:"b".repeat(64)};
 assert.deepEqual(assistedInput({submission:JSON.stringify(d)}),d);
 for(const change of [{target:"new"},{gap_reason:"x"},{revise:"x"},{pack_sha256:"x"},{task_type:"23"}])assert.throws(()=>assistedInput({...d,...change}));
});
