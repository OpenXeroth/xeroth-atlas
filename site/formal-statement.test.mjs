import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {canonical,sha} from "./record.mjs";
import {formalStatement,formalTargets,statementPack} from "./formal-statement.mjs";

test("a standalone declaration belongs to the recorded claim and exact original passage",async()=>{
  const receipt=JSON.parse(await readFile(new URL("../tests/fixtures/publisher-resnet-passage.json",import.meta.url)));
  const fingerprint=await sha(canonical(receipt));
  const record={content:{source_claim:{sha256:"c".repeat(64),receipt_sha256:fingerprint,paper:receipt.attestation.source.paper,quote:receipt.quote,offset:receipt.offset}}};
  const fields={mode:"investigation",target:{id:"claim",revision:"r"},source_passage_sha256:fingerprint};
  const form={statement_pack_sha256:(await statementPack()).sha256,source_passage:JSON.stringify(receipt),
    lean_theorem:"Layers.bound",lean_source:"namespace Layers\ntheorem bound (n : Nat) (h : n ≤ 152) : n ≤ 152 := by sorry\nend Layers",worked_values:"152"};
  const statement=await formalStatement(form,fields,record);
  assert.deepEqual(formalTargets({formal_statement:statement}),[statement.target]);
  assert.equal(statement.target.source_fidelity.paper,"1512.03385v1");
  for(const mismatch of [{mode:"correction"},{new_source:true},{source_passage_sha256:"0".repeat(64)}])
    await assert.rejects(formalStatement(form,{...fields,...mismatch},record),{status:409});
  await assert.rejects(formalStatement({...form,worked_values:"1.5"},fields,record),{status:422});
  await assert.rejects(formalStatement({...form,statement_pack_sha256:"old"},fields,record),{status:409});
});
