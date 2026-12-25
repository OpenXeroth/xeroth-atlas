import assert from "node:assert/strict";
import test from "node:test";
import {sha} from "./record.mjs";
import {correctionNote,quotedChanges,readCorrections} from "./review-report.mjs";

const encode=t=>new TextEncoder().encode(t);
const file=async(text,purpose="explanation")=>({data:encode(text),meta:{purpose,sha256:await sha(encode(text)),bytes:encode(text).length}});
const base={mode:"investigation",title:"A bound",body:"The bound holds for n=1.",method:"Compare both sides. The two sides agree for every n. Then divide by two.",
  limits:"Only n=1 is covered. The constant is sharp.",next_inference:"Try n=2.",assistance:"none"};
// What the author sent before is read back from private storage.
const store=files=>({STAGING:{get:async key=>{const f=files.find(f=>key.endsWith(f.meta.sha256));return f?{arrayBuffer:async()=>new Uint8Array(f.data).buffer}:null;}}});
const attached=(p,files)=>({...p,artifacts:files.map(f=>f.meta)});
const refused=(where,old,now,asked,env={},files=[])=>assert.rejects(quotedChanges(env,"a",old,now,files,asked),e=>e.code==="only_quoted_sentences_may_change" && e.field===where);
const sharp={place:"limits",sentence:"The constant is sharp.",because:"0.4 also works."};

test("only the quoted sentences may differ between the two versions",async()=>{
  const every={place:"method",sentence:"The two sides agree for every n.",because:"They differ at n=3."};
  const now={...base,limits:"Only n=1 is covered. The constant is not known to be sharp.",method:"Compare both sides. Then divide by two.",assistance:"Edited by hand."};
  const old={...base,method:"Compare both sides. The two sides agree for every n. Then divide by two."};
  assert.deepEqual(await quotedChanges({},"a",old,{...now,method:"Compare both sides.  Then divide by two."},[],[sharp,every]),[
    {place:"method",before:every.sentence,after:"",because:every.because},
    {place:"limits",before:sharp.sentence,after:"The constant is not known to be sharp.",because:sharp.because}]);
  await refused("limits",base,{...base,limits:"Only n=2 is covered. The constant is not known to be sharp."},[sharp]);
  await refused("limits",base,base,[sharp]);
  await refused("method",base,{...now,method:"Compare both sides."},[sharp]);
  await refused("next_inference",base,{...now,method:base.method,next_inference:"Try n=3."},[sharp]);
  for(const change of [{body:"The bound holds."},{title:"A sharp bound"},{gap:{reason:"none"}}])await refused("finding",base,{...now,...change},[sharp]);
  await assert.rejects(quotedChanges({},"a",base,{...base,limits:"Only n=1 is covered. "+"x".repeat(10001)},[],[sharp]),{code:"only_quoted_sentences_may_change"});
});

test("two referees may quote sentences that overlap",async()=>{
  const wide={place:"limits",sentence:"Only n=1 is covered. The constant is",because:"Both cases are covered."};
  assert.deepEqual(await quotedChanges({},"a",base,{...base,limits:"n=0 and n=1 are covered."},[],[sharp,wide]),
    [{place:"limits",before:base.limits,after:"n=0 and n=1 are covered.",because:"0.4 also works.\nBoth cases are covered."}]);
});

test("an attached explanation can be corrected, and no other file can change",async()=>{
  const proof=await file("theorem x : 1 = 1 := rfl","proof"),note=await file("First we compare.\r\nThis holds for all n.\n"),better=await file("First we compare.\r\nThis holds for n = 1.\n");
  const old=attached(base,[proof,note]),asked=[{place:"file 2",sentence:"This holds for all n.",because:"Only n=1 was shown."}],env=store([proof,note]);
  const changes=await quotedChanges(env,"a",old,attached(base,[proof,better]),[proof,better],asked);
  assert.deepEqual(changes.map(c=>[c.place,c.before,c.after]),[["file 2","This holds for all n.","This holds for n = 1."]]);
  assert.match(correctionNote({changes}),/In Attached file 2\nWas: This holds for all n\.\nObjection: Only n=1 was shown\.\nNow: This holds for n = 1\./);
  const other=await file("theorem x : 2 = 2 := rfl","proof"),wider=await file("First we look.\r\nThis holds for n = 1.\n");
  await refused("attachments",old,attached(base,[other,better]),asked,env,[other,better]);
  await refused("attachments",old,attached(base,[better]),asked,env,[better]);
  await refused("file 2",old,attached(base,[proof,wider]),asked,env,[proof,wider]);
});

test("a quoted sentence is found once, beside the finding",async()=>{
  const read=(list,p=base)=>readCorrections({},{owner:"a",proposal:JSON.stringify(p)},list),code=c=>({code:c});
  const quote=sentence=>[{sentence,because:"This is not what was shown."}];
  assert.deepEqual(await read(quote("The constant is sharp.")),[{place:"limits",sentence:"The constant is sharp.",because:"This is not what was shown."}]);
  await assert.rejects(read(quote("The bound holds for n=1.")),code("sentence_is_the_finding"));
  await assert.rejects(read(quote("The constant is 0.4 exactly.")),code("sentence_not_found_once"));
  await assert.rejects(read(quote("The constant is sharp."),{...base,next_inference:"The constant is sharp."}),code("sentence_not_found_once"));
  await assert.rejects(read(quote("Too short")),code("sentence_required"));
  await assert.rejects(read(Array(7).fill(quote("The constant is sharp.")[0])),code("corrections_required"));
  await assert.rejects(read(quote("The constant is sharp."),{...base,mode:"mission"}),code("correct_text_unavailable"));
});
