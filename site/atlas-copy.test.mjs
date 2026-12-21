import test from "node:test";
import assert from "node:assert/strict";
import {paperFields,recordCopy,sourceLabel,opportunityCopy} from "./atlas-copy.mjs";

test("paper copy distinguishes the product from evidence and scientific names",()=>{
  const original={reason:"Aether checked aether–scalar–tensor theory.",account:"Aether2 at https://atlas.xeroth.ai/aether/123",
    quote:"Aether",theorem:"Aether.Benford.example",code:"def Aether := 1",author:"Aether",note:"See https://example.org/Aether/2"};
  const shown=paperFields(original);
  assert.deepEqual(shown,{...original,reason:"Atlas checked aether–scalar–tensor theory.",account:"Atlas at https://atlas.xeroth.ai/papers/123"});
  assert.match(original.reason,/^Aether/);
  assert.equal(sourceLabel("aether2/records/123/formal/REPORT.md"),"Paper 123 · formal/REPORT.md");
});

test("archived provenance and program text remain available unchanged",()=>{
  const code="proof.py "+"1".repeat(64)+" print('Aether')";
  const record={provenance:{origin:"migrated_aether",locator:"aether2/records/123/paper"},authors:[{name:"Aether"}],
    body:"Aether checked this.\n\nquote: Aether",opportunity:{known_results:["Aether checked this.",code]}};
  const bytes=JSON.stringify(record), shown=recordCopy(record);
  assert.equal(shown.body,"Atlas checked this.\n\nquote: Aether");
  assert.deepEqual(shown.authors,record.authors);
  assert.doesNotMatch(JSON.stringify(shown.provenance),/aether/i);
  assert.deepEqual(opportunityCopy(record.opportunity).known_results,["Atlas checked this.",code]);
  assert.equal(JSON.stringify(record),bytes);
});

test("published correction links label the archive and preserve exact field selectors and credit",async()=>{
  const {showRecord}=await import("./views.mjs");
  const record={id:"q",revision:"1".repeat(64),kind:"question",content:{
    title:"Paper",body:"Details",authors:[{name:"Aether",role:"Source collection"},{name:"Aether Jones",role:"Researcher"}],
    contributors:[],relations:[],artifacts:[],supersedes:[],
    sources:[{url:"https://example.org/paper",locator:"aether2/records/1909.04681/claims/c023.txt"}]
  }};
  const before=JSON.stringify(record);
  const html=showRecord({record,recorded_publication:12,observations:[]});
  const menu=html.split("Correct metadata or attribution</summary>")[1].split("</details>")[0];
  assert.match(menu,/metadata_field=author\.0">Source collection · Historical Atlas archive/);
  assert.match(menu,/metadata_field=author\.1">Author name 2 · Aether Jones/);
  assert.match(menu,/metadata_field=locator\.0">Source locator 1 · Paper 1909\.04681 · claims\/c023\.txt/);
  assert.doesNotMatch(menu,/aether2\//);
  assert.equal(JSON.stringify(record),before);
});
