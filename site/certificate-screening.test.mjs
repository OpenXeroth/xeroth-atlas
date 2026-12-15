import { DatabaseSync } from "node:sqlite";
import { parseSanctions, receiveOfac, refreshSanctions, refreshSanctionsIfDue } from "./finance/screening.mjs";
import { birthDate, claimStatuses, prepareClaims } from "./certificate-claim.mjs";
import territoryPolicy from "./certificate-territory-policy.json" with {type:"json"};
import { test } from "node:test";
import assert from "node:assert/strict";
import { recheckClaim, screenCertificate } from "./certificate-screening.mjs";

const policy={version:"test-policy",countries:["IR"],subdivisions:["UA-43"]};
const now=Date.UTC(2026,11,4);
const listed="0x098B716B8Aaf21512996dC57EB0615e2383E2f96";
const clean="0x0000000000000000000000000000000000000001";

// Real lists are stored in private staging; the tests build both from the formats the sources publish.
function ukXml(){
  const filler=Array.from({length:1100},(_,i)=>`<Designation><UniqueID>F${i}</UniqueID><Names><Name><Name1>Filler</Name1><Name6>N${i}</Name6></Name></Names></Designation>`).join("");
  const person=(id,first,last,dobs)=>`<Designation><UniqueID>${id}</UniqueID><Names><Name><Name1>${first}</Name1><Name6>${last}</Name6></Name></Names><IndividualEntityShip>Individual</IndividualEntityShip><Individuals><Individual><DOBs>${dobs.map(d=>`<DOB>${d}</DOB>`).join("")}</DOBs></Individual></Individuals></Designation>`;
  return `<Designations><DateGenerated>26/11/2026</DateGenerated>${filler}${person("P1","Ivan","Petrov",["03/04/1970"])}${person("P2","Olga","Sidorova",["00/00/1980","dd/mm/1981"])}${person("P3","Pavel","Nameless",[])}${person("P4","Maria","Vague",["unclear"])}</Designations>`;
}
function ofacCsv(){
  const filler=Array.from({length:1100},(_,i)=>`${i+1},"FILLER ${i}",-0- ,"CUBA",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `).join("\n");
  const wallets=Array.from({length:60},(_,i)=>`Digital Currency Address - ETH 0x${String(i+100).padStart(40,"0")}`).join("; ");
  return filler+`\n27307,"LAZARUS GROUP",-0- ,"DPRK3",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"${wallets}; Digital Currency Address - ETH ${listed}; alt. Digital Currency Address - XBT 12aNKp2iDKuhEde2YfPdd4DFGenRUTKupL."`;
}
async function staged(){
  const objects=new Map(), requests=[];
  const env={CERTIFICATE_CHAIN_ID:"84532",STAGING:{
    head:async k=>objects.has(k)?{uploaded:new Date()}:null,
    get:async k=>objects.has(k)?{json:async()=>JSON.parse(objects.get(k))}:null,
    put:async(k,v)=>{objects.set(k,v);}}};
  const request=async url=>{requests.push(String(url));return new Response(ukXml());};
  await refreshSanctionsIfDue(env,request);
  const job=new Request("https://preview.test/internal/screening/ofac",{method:"POST",body:ofacCsv()});
  await receiveOfac(job,{...env,NATIVE_ORIGIN:"https://preview.test"},async()=>{});
  return {env,requests};
}
const claim={id:"c1",legal_name:"Controlled Test",date_of_birth:"1990-01-01",residence:"GB",network_country:"GB",wallet:clean};
const screen=(env,row)=>screenCertificate(env,row,{policy,now});

test("the daily refresh fetches the UK list, the copy job sends the OFAC list, and a clear claim passes name, wallet and territory", async()=>{
  const {env,requests}=await staged();
  // Before the lists have been fetched nothing can be checked, so the claim waits.
  assert.equal((await screen({STAGING:{head:async()=>null,get:async()=>null}},claim)).clear,false);
  assert.deepEqual(requests.map(u=>new URL(u).host),["sanctionslist.fcdo.gov.uk"]);
  const {clear,result}=await screen(env,claim);
  assert.equal(clear,true);
  assert.deepEqual([result.territory,result.name,result.wallet],["clear","clear","clear"]);
  await refreshSanctionsIfDue(env,async()=>{throw Error("a fresh list is not fetched again");});
});

test("a name match clears only when every listed date of birth differs from the claimant's", async()=>{
  const {env}=await staged();
  const person={...claim,legal_name:"Ivan Petrov"};
  const different=await screen(env,{...person,date_of_birth:"1985-06-30"});
  assert.equal(different.clear,true);
  assert.equal(different.result.name_cleared_by_birth_date[0].id,"P1");
  const same=await screen(env,{...person,date_of_birth:"1970-04-03"});
  assert.equal(same.clear,false);
  assert.equal(same.result.name,"possible-match");
  assert.equal(same.result.name_matches[0].id,"P1");
  assert.equal((await screen(env,{...person,date_of_birth:null})).clear,false);
  // A year-only or partial listed date holds when the year agrees, and clears when it does not.
  const partial={...claim,legal_name:"Olga Sidorova"};
  assert.equal((await screen(env,{...partial,date_of_birth:"1980-02-02"})).clear,false);
  assert.equal((await screen(env,{...partial,date_of_birth:"1990-02-02"})).clear,true);
  // A listed person with no usable date of birth always holds.
  for(const legal_name of ["Pavel Nameless","Maria Vague"])
    assert.equal((await screen(env,{...claim,legal_name})).clear,false);
});

test("a wallet on the OFAC digital currency list is held, whatever its letter case", async()=>{
  const {env}=await staged();
  for(const wallet of [listed,listed.toLowerCase()]){
    const held=await screen(env,{...claim,wallet});
    assert.equal(held.clear,false);
    assert.equal(held.result.wallet,"possible-match");
    assert.equal(held.result.wallet_match.name,"LAZARUS GROUP");
  }
});

test("claims from the listed territories are refused, and missing data keeps a claim waiting", async()=>{
  const {env}=await staged();
  for(const values of [{residence:"IR"},{network_country:"UA",network_region:"43"},{residence:"UA"},{network_country:null}])
    assert.equal((await screen(env,{...claim,...values})).clear,false);
  assert.equal((await screen(env,{...claim,residence:"IR"})).result.territory,"territory_hold");
  assert.equal((await screenCertificate(env,claim,{policy,now:Date.UTC(2040,0,1)})).clear,true,"the policy has no expiry");
  assert.equal((await screenCertificate(env,claim,{policy:null,now})).clear,false);
});

test("a claim whose list is unavailable tells the operator once which list is missing, and the page can say Atlas is the one waiting",async()=>{
  const {env}=await staged();
  const db=new DatabaseSync(":memory:",{enableForeignKeyConstraints:false});
  env.DB={
    prepare(query){return {bind(...args){const st=()=>db.prepare(query);return {
      first:()=>st().get(...args),all:()=>({results:st().all(...args)}),
      run:()=>({results:st().all(...args),meta:{changes:db.prepare("SELECT changes() n").get().n}})};}};},
    batch(statements){return statements.map(s=>s.run());},
  };
  await prepareClaims(env);
  db.prepare(`INSERT INTO certificate_claims(id,contribution,account,manifest,origin,chain,contract,wallet,
    terms_hash,legal_name,date_of_birth,residence,network_country,deadline,status) VALUES('w','w','a','m','https://example.test',84532,'c',?,'t','Controlled Test','1970-04-03','GB','GB',unixepoch()+3600,'awaiting_screening')`).run(clean);
  const sent=[], send=async(_env,subject,body)=>{sent.push({subject,body});};
  const objects=env.STAGING;
  env.STAGING={head:objects.head,get:async k=>k.includes("ofac")?null:objects.get(k),put:objects.put};
  assert.equal((await recheckClaim(env,"w",{send})).status,"awaiting_screening");
  assert.equal(sent.length,1);
  assert.match(sent[0].subject,/Screening list missing/);
  assert.match(sent[0].body,/OFAC digital currency address list/);
  assert.doesNotMatch(sent[0].body,/UK Sanctions List \(name/);
  assert.ok((await claimStatuses(env,{id:"a"})).get("w").waiting_on_atlas);
  await recheckClaim(env,"w",{send});
  assert.equal(sent.length,1,"the operator is told once per claim");
  assert.equal(JSON.parse(db.prepare("SELECT receipt FROM certificate_screenings ORDER BY seq DESC").get().receipt).missing_list_notified,true);
  env.STAGING=objects;
  assert.equal((await recheckClaim(env,"w",{send})).status,"ready_to_mint");
  assert.equal((await claimStatuses(env,{id:"a"})).get("w").waiting_on_atlas,false);
  assert.equal(sent.length,1,"nothing more is sent once the list is back");
});

test("a list download names itself to the server and a refusal says which server and status",async()=>{
  const seen=[];
  const refused=async(url,init)=>{seen.push(init.headers);return new Response("slow down",{status:429});};
  await assert.rejects(refreshSanctions({STAGING:{}},refused),/HTTP 429 from sanctionslist\.fcdo\.gov\.uk/);
  assert.match(seen[0]["user-agent"],/^Xeroth-Atlas/);
});

test("the OFAC list is stored only from the copy job's Google identity",async()=>{
  const put=new Map();
  const env={NATIVE_ORIGIN:"https://preview.test",OFAC_COPY_GOOGLE_SUB:"123",STAGING:{put:async(k,v)=>{put.set(k,v);}}};
  const post=()=>new Request("https://preview.test/internal/screening/ofac",{method:"POST",body:ofacCsv()});
  await assert.rejects(receiveOfac(post(),env),/Job identity required/);
  assert.equal(put.size,0);
  let asked;
  const res=await receiveOfac(post(),env,async(req,subject,audience)=>{asked=[subject,audience];});
  assert.deepEqual(asked,["123","https://preview.test/internal/screening/ofac"]);
  assert.equal((await res.json()).addresses,62);
  assert.ok(put.has("screening/ofac-digital-currency.json"));
});

test("the committed policy refuses Xeroth's listed territories, never expires, and cites a source for each", async() => {
  const {env}=await staged();
  assert.equal(territoryPolicy.valid_until,undefined);
  for(const country of ["RU","IR","KP","SY","CU"]){
    assert.equal((await screenCertificate(env,{...claim,residence:country},{now})).result.territory,"territory_hold",country);
    assert.equal((await screenCertificate(env,{...claim,network_country:country},{now:Date.UTC(2045,0,1)})).result.territory,"territory_hold",country);
  }
  for(const [network_country,network_region] of [["UA","43"],["UA","40"],["UA","14"],["UA","09"],["UA","23"],["UA","65"]])
    assert.equal((await screenCertificate(env,{...claim,network_country,network_region},{now})).result.territory,"territory_hold",network_region);
  assert.equal((await screenCertificate(env,claim,{now})).clear,true);
  for(const code of [...territoryPolicy.countries,...territoryPolicy.subdivisions])
    assert.match(territoryPolicy.sources[code],/^\S.*\S$/);
  assert.equal(territoryPolicy.countries.length+territoryPolicy.subdivisions.length,Object.keys(territoryPolicy.sources).length);
});

test("a held claim emails the operator what an OFSI report needs, once, and a clear claim sends nothing", async()=>{
  const {env}=await staged();
  const db=new DatabaseSync(":memory:",{enableForeignKeyConstraints:false});
  env.DB={
    prepare(query){return {bind(...args){const st=()=>db.prepare(query);return {
      first:()=>st().get(...args),all:()=>({results:st().all(...args)}),
      run:()=>({results:st().all(...args),meta:{changes:db.prepare("SELECT changes() n").get().n}})};}};},
    batch(statements){return statements.map(s=>s.run());},
  };
  await prepareClaims(env);
  const add=(id,name,wallet)=>db.prepare(`INSERT INTO certificate_claims(id,contribution,account,manifest,origin,chain,contract,wallet,
    terms_hash,legal_name,date_of_birth,residence,network_country,deadline,status) VALUES(?,?,'a','m','https://example.test',84532,'c',?,'t',?,'1970-04-03','GB','GB',unixepoch()+3600,'awaiting_screening')`).run(id,id,wallet,name);
  add("clear","Controlled Test",clean);
  add("held","Ivan Petrov",listed);
  const sent=[], send=async(_env,subject,body)=>{sent.push({subject,body});};
  assert.equal((await recheckClaim(env,"clear",{send})).status,"ready_to_mint");
  assert.equal(sent.length,0);
  assert.equal((await recheckClaim(env,"held",{send})).status,"awaiting_screening");
  assert.equal(sent.length,1);
  for(const expected of ["Ivan Petrov","1970-04-03","GB","Wallet: "+listed,"P1","LAZARUS GROUP","Screened at: "])
    assert.ok(sent[0].body.includes(expected),expected);
  await recheckClaim(env,"held",{send});
  assert.equal(sent.length,1,"the operator is told once");
  assert.equal(JSON.parse(db.prepare("SELECT receipt FROM certificate_screenings WHERE claim='held' ORDER BY seq DESC").get().receipt).operator_notified,true);
  // A failed email is recorded and tried again at the next check.
  add("failed","Ivan Petrov",clean);
  await recheckClaim(env,"failed",{send:async()=>{throw Error("mail down");}});
  assert.equal(JSON.parse(db.prepare("SELECT receipt FROM certificate_screenings WHERE claim='failed'").get().receipt).operator_notified,false);
  await recheckClaim(env,"failed",{send});
  assert.equal(sent.length,2);
});

test("the claim records a real date of birth of an adult and stores it in existing databases", async()=>{
  assert.equal(birthDate("1990-02-28"),"1990-02-28");
  for(const bad of ["","1990-02-30","30/02/1990","2020-01-01","1850-01-01","not a date",undefined])
    assert.equal(birthDate(bad),null);
  const db=new DatabaseSync(":memory:",{enableForeignKeyConstraints:false});
  const env={DB:{prepare(query){return {bind(...a){return {run:()=>({results:db.prepare(query).all(...a)}),all:()=>({results:db.prepare(query).all(...a)})};}};}}};
  db.exec("CREATE TABLE certificate_claims(id TEXT PRIMARY KEY, contribution TEXT, status TEXT, legal_name TEXT)");
  await prepareClaims(env);
  assert.ok(db.prepare("PRAGMA table_info(certificate_claims)").all().some(c=>c.name==="date_of_birth"));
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
