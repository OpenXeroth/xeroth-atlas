import assert from "node:assert/strict";
import test from "node:test";
import {sha} from "./record.mjs";
import {correctionNote,quotedChanges,readCorrections,withCorrectedSentences} from "./review-report.mjs";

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

test("Atlas puts the corrected sentences into the version that it holds",async()=>{
  const proof=await file("theorem x : 1 = 1 := rfl","proof"),note=await file("First we compare.\r\nThis holds for all n.\n"),env=store([proof,note]);
  const asked=[sharp,{...sharp,because:"0.41 works too."},{place:"file 2",sentence:"This holds for all n.",because:"Only n=1 was shown."}],old=JSON.stringify({...attached(base,[proof,note]),reported_ai:[{model:"m"}],revision_response:"Earlier."});
  const list=[{sentence:sharp.sentence,correction:"Whether $& is sharp is open."},{sentence:"This holds for all n.",correction:"This holds for n = 1."}],correct=(l,was=old,a=asked)=>withCorrectedSentences(env,"a",was,l,a);
  const {fields,files}=await correct(list);
  assert.equal(fields.limits,"Only n=1 is covered. Whether $& is sharp is open.");
  assert.deepEqual([files.length,new TextDecoder().decode(files[0].data),fields.artifacts[1].sha256],[1,"First we compare.\r\nThis holds for n = 1.\n",files[0].meta.sha256]);
  assert.deepEqual([fields.artifacts[0],fields.method,fields.body,fields.reported_ai,"revision_response" in fields],[proof.meta,base.method,base.body,[{model:"m"}],false]);
  assert.equal((await quotedChanges(env,"a",JSON.parse(old),fields,files,asked)).length,2,"it passes the comparison of the two versions");
  const end=await correct([{sentence:sharp.sentence,correction:""},list[1]]);
  assert.equal(end.fields.limits,"Only n=1 is covered.");
  assert.equal((await quotedChanges(env,"a",JSON.parse(old),end.fields,end.files,asked)).length,2,"the last sentence of a text can go");
  const whole={place:"next_inference",sentence:base.next_inference,because:"It was tried."},start={place:"limits",sentence:"Only n=1 is covered.",because:"n=0 too."};
  assert.deepEqual((await quotedChanges({},"a",base,{...base,limits:"The constant is sharp."},[],[start])).map(c=>c.after),[""]);
  const three={...base,limits:"Only n=1 is covered. The constant is sharp. It is best."},two=["The constant is sharp.","It is best."].map(sentence=>({place:"limits",sentence,because:"Not shown."}));
  assert.deepEqual((await quotedChanges({},"a",three,{...three,limits:"Only n=1 is covered."},[],two)).map(c=>c.after),[""],"two sentences side by side can go");
  assert.deepEqual((await quotedChanges({},"a",three,{...three,limits:"Only n=1 is covered. It may be sharp."},[],two)).map(c=>[c.before,c.after]),[["The constant is sharp. It is best.","It may be sharp."]]);
  await assert.rejects(withCorrectedSentences({},"a",JSON.stringify(base),[{sentence:whole.sentence,correction:""}],[whole]),{code:"next_required"});
  // The sentence or the file can stand in a second place, where it would be published uncorrected.
  const twice=change=>JSON.stringify({...JSON.parse(old),...change});
  for(const change of [{experiment:{uncertainty:"Exact. The constant is sharp."}},{scientific_correction:{scope:base.limits}},{metadata_correction:{evidence_sha256:note.meta.sha256}}])
    await assert.rejects(correct(list,twice(change)),{code:"complete_work_required"});
  // The name of a declared model is no second place.
  const named={...base,method:"Substitute n=1. Claude Sonnet 5.5",reported_ai:[{model:"Claude Sonnet 5.5"}],author_models:["Claude Sonnet 5.5"]},name={place:"method",sentence:"Claude Sonnet 5.5",because:"A slip."};
  const unnamed=(await withCorrectedSentences({},"a",JSON.stringify(named),[{sentence:name.sentence,correction:""}],[name])).fields;
  assert.deepEqual([unnamed.method,unnamed.reported_ai,unnamed.author_models],["Substitute n=1.",named.reported_ai,named.author_models]);
  const only=await file("This holds for all n."),lone=JSON.stringify(attached(base,[only]));
  await assert.rejects(withCorrectedSentences(store([only]),"a",lone,[{sentence:"This holds for all n.",correction:" "}],[{...asked[2],place:"file 1"}]),{code:"explanation_empty"});
  for(const [l,code,was,a] of [[list.slice(1),"quoted_sentence_missing"],[[...list,list[0]],"quoted_sentence_missing"],["The constant is sharp.","corrected_sentences_invalid"],[[...list,{sentence:"Try n=2.",correction:"Try n=3."}],"only_quoted_sentences_may_change"],
    [list,"no_quoted_sentence",old,[]],[[...list,{sentence:"Only n=1 is covered. The constant",correction:"It"}],"quoted_sentences_overlap",old,[{place:"limits",sentence:"Only n=1 is covered. The constant",because:"b"},...asked]],[list,"complete_answer_required",JSON.stringify({...base,job:{}})]])
    await assert.rejects(correct(l,was,a),e=>e.code===code,code);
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
