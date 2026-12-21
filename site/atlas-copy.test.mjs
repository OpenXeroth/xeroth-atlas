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
