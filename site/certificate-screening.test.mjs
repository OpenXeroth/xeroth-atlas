import { parseSanctions } from "./finance/screening.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { screenCertificate } from "./certificate-screening.mjs";

test("certificate screening requires a current territory policy, a checked name and an identified wallet response", async()=>{
  const env={CERTIFICATE_TERRITORY_POLICY:JSON.stringify({version:"test-policy",valid_until:"2030-01-01",countries:["IR"],subdivisions:["UA-43"]}),CHAINALYSIS_SANCTIONS_KEY:"fixture"};
  const row={residence:"GB",network_country:"GB",wallet:"0x0000000000000000000000000000000000000001",legal_name:"Controlled Test"};
  const fixed={name:async()=>({result:"clear",list:"fixture-digest",listGenerated:"2026-12-04"}),
    request:async()=>Response.json({identifications:[]}),now:Date.UTC(2026,11,4)};
  assert((await screenCertificate(env,row,fixed)).clear);
  for(const values of [{residence:"IR"},{network_country:"UA",network_region:"43"},{residence:"UA"},{network_country:null}])
    assert.equal((await screenCertificate(env,{...row,...values},fixed)).clear,false);
  for(const request of [async()=>Response.json({}),async()=>Response.json({identifications:[{category:"sanctions"}]}),async()=>new Response(null,{status:403}),async()=>{throw Error("interrupted");}])
    assert.equal((await screenCertificate(env,row,{...fixed,request})).clear,false);
  for(const changes of [{CHAINALYSIS_SANCTIONS_KEY:""},{CERTIFICATE_TERRITORY_POLICY:"{}"}])
    assert.equal((await screenCertificate({...env,...changes},row,fixed)).clear,false);
  assert.equal((await screenCertificate(env,row,{...fixed,now:Date.UTC(2031,0,1)})).clear,false);
  assert.equal((await screenCertificate(env,row,{...fixed,name:async()=>({result:"possible-match",list:"digest",listGenerated:"2026-12-04"})})).clear,false);
});

test("controlled screening only runs on the dedicated test Worker and test chain",async()=>{
  const row={legal_name:"Atlas Test Contributor"};
  const env={ownerRehearsalScreening:true,CERTIFICATE_CHAIN_ID:"84532",STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"fixture"};
  const options={name:async()=>{throw Error("provider unavailable");}};
  assert.equal((await screenCertificate(env,row,options)).result.mode,"owner_simulation");
  assert.equal((await screenCertificate(env,{legal_name:"Atlas Test Hold"},options)).clear,false);
  for(const override of [{ownerRehearsalScreening:"true"},{CERTIFICATE_CHAIN_ID:"8453"},{PREVIEW_KEY:""},{STRIPE_IDENTITY_MODE:"live"}])
    assert.equal((await screenCertificate({...env,...override},row,options)).clear,false);
});

test("the sanctions parser reads every name part and the non-Latin names", () => {
  const people = Array.from({ length: 1100 }, (_, i) => `<Name><Name1>Person</Name1><Name6>N${i}</Name6></Name>`).join("");
  const xml = `<Designations><DateGenerated>26/11/2026</DateGenerated><Designation><Names><Name><Name1>Ivan</Name1><Name2>S.</Name2><Name6>PETROV</Name6><NameType>Primary Name</NameType></Name></Names><NonLatinNames><NonLatinName><NameNonLatinScript>Иван Петров</NameNonLatinScript></NonLatinName></NonLatinNames></Designation>${people}</Designations>`;
  const list = parseSanctions(xml);
  assert.ok(list.names.includes("ivan s petrov"));
  assert.ok(list.names.includes("иван петров"));
  assert.equal(list.generated, "26/11/2026");
});
