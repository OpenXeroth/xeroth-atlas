import assert from "node:assert/strict";
import {test} from "node:test";
import {DatabaseSync} from "node:sqlite";
import {qualification} from "./referee-qualification.mjs";
import {refereeIdentity} from "./referee-identity.mjs";
import {drawRounds,prepareRounds,sealReview} from "./referee-round.mjs";
import {adjudicate,appointSenior} from "./senior-review.mjs";
import {enableScienceDecisions,settleScienceDecisions} from "./science-decision.mjs";
import {broadField,broadFields,broadSQL, draftField, subjectOf} from "./referee-fields.mjs";
import {account as signedIn} from "./desk.mjs";
import {sha} from "./record.mjs";
import {isReferee} from "./referee-fields.mjs";

const origin="https://preview.example";
const label="Machine learning — representation alignment";   // a mission label that is not the broad field
// The real items are private and arrive from the staging bucket. This small bank has the same shape.
const faults=["misquotation","weakened statement","hard-coded answer","wrong arithmetic"];
const bank=Object.fromEntries(["Statistics","Machine learning theory"].map(field=>[field,Array.from({length:10},(_,i)=>({
  mission:"urn:xeroth-atlas:question:"+i,revision:"a".repeat(64),source:"https://example.test/source/"+i,
  passage:"Passage "+i+" of "+field,work:"Work "+i,verdict:i<4?"reject":"accept",...(i<4?{fault:faults[i]}:{})}))]));
const staging=items=>({get:async key=>key==="referee-qualification/items.json" ? {json:async()=>items} : null});

function fixture(){
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE desk_accounts(id TEXT PRIMARY KEY,credit TEXT,role TEXT,key_hash TEXT,disabled INTEGER DEFAULT 0);
    CREATE TABLE drafts(id TEXT PRIMARY KEY,owner,nonce,status,proposal,feedback,publication);
    CREATE TABLE assessments(id TEXT PRIMARY KEY,draft,reviewer,proposal_sha,body);
    CREATE TABLE revisions(id,revision,body); CREATE TABLE publications(id TEXT PRIMARY KEY);`);
  const statement=(q,args)=>({
    first:async()=>db.prepare(q).get(...args),
    all:async()=>({results:db.prepare(q).all(...args)}),
    run:async()=>({meta:{changes:Number(db.prepare(q).run(...args).changes)}}),
  });
  const DB={prepare:q=>({bind:(...args)=>statement(q,args)}),
    async batch(statements){db.exec("BEGIN");try{const out=[];for(const s of statements)out.push(await s.all());db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}}};
  const env={DB,NATIVE_ORIGIN:origin,STRIPE_IDENTITY_KEY:"fixture",STRIPE_REFEREE_PRICE:"price_test",STRIPE_IDENTITY_MODE:"test",PREVIEW_KEY:"fixture",STAGING:staging(bank)};
  // Stripe in test mode: the fee is paid and the document and selfie check passes.
  let actor,attempt;
  const stripe=async(url,options)=>{
    const path=new URL(url).pathname;
    if(options.method==="POST"){actor=options.body.get("client_reference_id");attempt=options.body.get("metadata[atlas_attempt]");}
    const common={client_reference_id:actor,metadata:{atlas_attempt:attempt},livemode:false};
    return Response.json(path.startsWith("/v1/checkout/") ?
      {...common,object:"checkout.session",mode:"payment",id:"cs_test_"+actor,status:"complete",payment_status:"paid"} :
      {...common,object:"identity.verification_session",type:"document",options:{document:{require_matching_selfie:true}},status:"verified",id:"vs_"+actor});
  };
  const people=new Map();
  const researcher=(id)=>{db.prepare("INSERT INTO desk_accounts(id,credit,role) VALUES(?,?,'contributor')").run(id,id);people.set(id,{id,role:"contributor"});return people.get(id);};
  // The account as the desk loads it from a sign-in key.
  const signIn=async id=>{
    const key=(id.length.toString(16)+"0".repeat(64)).slice(0,64);
    db.prepare("UPDATE desk_accounts SET key_hash=? WHERE id=?").run(await sha(key),id);
    return signedIn(new Request(origin+"/",{headers:{authorization:"Bearer "+key}}),env);
  };
  const verify=async account=>{
    const response=await refereeIdentity(new Request(origin+"/review-desk/identity",{method:"POST",headers:{origin}}),env,account,stripe);
    assert.equal(response.status,303);
    assert.ok(db.prepare("SELECT verified_at FROM referee_identity WHERE account=?").get(account.id).verified_at);
  };
  const ask=(account,method,body)=>qualification(new Request(origin+"/review-desk/qualification"+(method==="GET"?"?"+body:""),
    method==="POST"?{method,headers:{origin},body:new URLSearchParams(body)}:{method}),env,account);
  const attempt_=id=>db.prepare("SELECT * FROM referee_qualifications WHERE account=? ORDER BY rowid DESC").get(id);
  // Sit one field, starting a new assessment after a finished one. A caller can spoil answers to fail.
  const sit=async(account,field,wrong=0)=>{
    await ask(account,"GET","field="+encodeURIComponent(field));
    let row=attempt_(account.id);
    if(row?.score!=null||!row){await ask(account,"POST",{field,previous:row?.id||""});row=attempt_(account.id);}
    const items=JSON.parse(row.items);
    const answers={field,attempt:row.id,responsible:"yes",use:"manual"};
    items.forEach((item,i)=>{answers["verdict"+i]=i<wrong ? (item.verdict==="accept"?"reject":"accept") : item.verdict;});
    return {html:await (await ask(account,"POST",answers)).text(),answers};
  };
  return {db,env,researcher,verify,ask,sit,stripe,signIn};
}

test("a new researcher pays, passes identity, qualifies and is appointed referee without an operator call",async()=>{
  const {db,researcher,verify,ask,sit,signIn}=fixture();
  const ana=researcher("ana"),late=researcher("late"),dan=researcher("dan");
  // Not verified yet: no assessment can be started.
  assert.match(await (await ask(late,"POST",{field:"Machine learning theory",previous:""})).text(),/Verify your identity/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM referee_qualifications").get().n,0);
  await verify(ana);
  const page=await (await ask(ana,"POST",{field:"Machine learning theory",previous:""})).text();
  const items=JSON.parse(db.prepare("SELECT items FROM referee_qualifications WHERE account='ana'").get().items);
  assert.equal(items.length,10);
  assert.ok(page.includes(items[0].passage.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")));
  assert.doesNotMatch(page,/hard-coded answer|wrong arithmetic|weakened statement|misquotation/);
  // Eight of ten is below the mark: nothing is granted.
  assert.match((await sit(ana,"Machine learning theory",2)).html,/Scored below the qualifying mark with 8\/10/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM reviewer_fields").get().n,0);
  assert.equal(db.prepare("SELECT role FROM desk_accounts WHERE id='ana'").get().role,"contributor");
  // A fresh assessment passes with nine of ten.
  const second=await sit(ana,"Machine learning theory",1);
  assert.match(second.html,/Passed with 9\/10/);
  assert.match(second.html,/appointed as a referee in Machine learning theory/);
  assert.deepEqual(db.prepare("SELECT reviewer,field,mode FROM reviewer_fields").all().map(r=>({...r})),[{reviewer:"ana",field:"Machine learning theory",mode:"test"}]);
  assert.match(db.prepare("SELECT standing FROM reviewer_fields WHERE reviewer='ana'").get().standing,/receipt [0-9a-f]{64}/);
  // The appointment does not change the account's role. It is still a contributor and is also a referee.
  assert.equal(db.prepare("SELECT role FROM desk_accounts WHERE id='ana'").get().role,"contributor");
  const loaded=await signIn("ana");
  assert.equal(loaded.role,"contributor");assert.ok(isReferee(loaded));
  assert.ok(!isReferee(await signIn("late")));
  // The same answers sent again change nothing.
  await ask(ana,"POST",second.answers);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM reviewer_fields").get().n,1);
  // Each broad field is qualified on its own items.
  await verify(dan);
  assert.match((await sit(dan,"Statistics")).html,/Passed with 10\/10/);
  assert.equal(db.prepare("SELECT field FROM reviewer_fields WHERE reviewer='dan'").get().field,"Statistics");
  // An editor cannot take the researcher route.
  db.prepare("INSERT INTO desk_accounts(id,role) VALUES('ed','editor')").run();
  await assert.rejects(ask({id:"ed",role:"editor"},"GET","field=Statistics"),{status:403});
});

for(const human of [true,false]) test((human?"free":"provider")+" identity, two matching sealed verdicts settle a milestone and a split goes to the senior referee",async()=>{
  const {db,env,researcher,verify,sit}=fixture();
  const author=researcher("author"),dan=researcher("dan");
  if(human) {
    delete env.STRIPE_IDENTITY_MODE;
    env.REFEREE_HUMAN_PREVIEW="yes";
    env.db=db;
  }
  const check=async account=>{
    if(!human)return verify(account);
    const {prepareCertificates}=await import("./contribution-certificates.mjs");
    await prepareCertificates(env);
    db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES(?,'human',?,'2020')").run(account.id,account.id);
  };
  const referees=["ana","ben","cara"].map(researcher);
  for(const account of [...referees,dan]){await check(account);}
  for(const account of referees)assert.match((await sit(account,"Machine learning theory")).html,/Passed with 10\/10/);
  await check(author);
  await sit(dan,"Statistics");                       // a referee in another field
  const bystander=researcher("eve");await check(bystander); // verified but never qualified
  await prepareRounds(env);
  await enableScienceDecisions(env);
  const milestone=id=>{
    db.prepare("INSERT INTO drafts VALUES(?,?,?,'received',?,'',NULL)").run(id,"author","n-"+id,
      JSON.stringify({mode:"investigation",field:label,milestone:{id:"m1"}}));
    return {id,nonce:"n-"+id};
  };
  const seat=draft=>db.prepare("SELECT reviewer FROM referee_assignments WHERE draft=? ORDER BY seat").all(draft.id).map(r=>r.reviewer);
  const fields={basis:"independent_person",reason:"Checked against the pinned source.",inspected:"The milestone evidence."};
  const queued=()=>db.prepare("SELECT draft,verdict FROM pending_science_decisions ORDER BY draft").all().map(r=>({...r}));

  const agreed=milestone("agreed");
  await drawRounds(env,agreed.id);
  const pair=seat(agreed);
  assert.equal(pair.length,2);
  assert.ok(pair.every(id=>referees.some(r=>r.id===id)),"only qualified referees in the broad field are drawn, although the mission label differs");
  await sealReview(env,agreed,{id:pair[0]},fields,"accept");
  assert.deepEqual(queued(),[]);
  await sealReview(env,agreed,{id:pair[1]},fields,"accept");
  assert.deepEqual(queued(),[{draft:"agreed",verdict:"accept"}]);
  const decided=[];
  await settleScienceDecisions(env,async(draft,verdict)=>{decided.push([draft.id,verdict]);});
  assert.deepEqual(decided,[["agreed","accept"]]);

  const split=milestone("split");
  await drawRounds(env,split.id);
  const [first,second]=seat(split),senior=referees.find(r=>!seat(split).includes(r.id)).id;
  await sealReview(env,split,{id:first},fields,"accept");
  await sealReview(env,split,{id:second},fields,"reject");
  assert.deepEqual(queued(),[],"a split is not settled by the two referees");
  await appointSenior(env,{draft:split.id,revision:split.nonce,reviewer:senior,field:label,standing:"Qualified referee in the field"});
  assert.equal(db.prepare("SELECT field FROM senior_reviews WHERE draft='split'").get().field,"Machine learning theory");
  await adjudicate(env,split,{id:senior},{...fields,disclosure:"No earlier exposure"},"reject");
  assert.deepEqual(queued(),[{draft:"split",verdict:"reject"}]);
  await settleScienceDecisions(env,async(draft,verdict)=>{decided.push([draft.id,verdict]);});
  assert.deepEqual(decided.at(-1),["split","reject"]);
  // Neither the other field's referee nor the unqualified account was ever drawn.
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM referee_assignments WHERE reviewer IN ('dan','eve','author')").get().n,0);
});

test("every mission label maps to one of at most six broad fields and unknown labels stand for themselves",()=>{
  assert.ok(broadFields.length>=1 && broadFields.length<=6);
  assert.equal(broadField(" causal INFERENCE "),"Statistics");
  assert.equal(broadField(label),"Machine learning theory");
  assert.equal(broadField("Ultrasonic scattering and inverse problems"),"Signals, optics and imaging");
  assert.equal(broadField("Geometry"),"Geometry");
  assert.equal(broadField("Anytime-valid inference: betting tests for a bounded mean"),"Statistics","detail after a colon does not hide the field");
  assert.equal(broadField("Signals, optics and imaging: Mueller matrices"),"Signals, optics and imaging");
  assert.equal(broadField("Geometry: minimal surfaces"),"Geometry: minimal surfaces");
  for(const field of broadFields)assert.equal(broadField(field+": a detail"),field,"every subject that a referee can qualify in is found behind its detail");
  const db=new DatabaseSync(":memory:");
  for(const text of [label,"Seismic interferometry","Geometry","  Papers ","",":","Polarization optics : Mueller matrices","signals, OPTICS and imaging: x","Geometry: minimal surfaces",...broadFields.map(f=>f+": a detail")])
    assert.equal(db.prepare("SELECT "+broadSQL("?")+" AS f").get(text).f,broadField(text));
});

test("an answer to a mission that carries the name of a collection goes to a referee of its subject",()=>{
  const db=new DatabaseSync(":memory:"),mission=id=>"urn:xeroth-atlas:question:"+id;
  db.exec("CREATE TABLE drafts(proposal);CREATE TABLE revisions(id,revision,body)");
  db.prepare("INSERT INTO revisions VALUES('source','r',?)").run(JSON.stringify({content:{field:"Seismic interferometry"}}));
  const field=(id,label)=>{db.exec("DELETE FROM drafts");db.prepare("INSERT INTO drafts VALUES(?)").run(JSON.stringify({field:label,target:{id,revision:"r"}}));return db.prepare("SELECT "+draftField("d")+" AS f FROM drafts d").get().f;};
  for(const [id,name] of [["6c2e1e44-828f-882b-abab-6b520a5c4119","Machine learning theory"],["e40f55b5-002c-8ebd-a26d-248a74069666","Statistics"],["f4fae21a-966d-83fc-aa7d-4cc45bfa14f1","Machine learning theory"]])
    assert.deepEqual([field(mission(id),"Papers"),subjectOf(mission(id),"Papers"),field(mission(id),"Mathematics"),subjectOf(mission(id),"Mathematics")],[name,name,"Mathematics","Mathematics"]);
  assert.deepEqual([field("source","Papers"),field("source",""),subjectOf("source","Papers")],["Papers","Signals, optics and imaging","Papers"],"any other record keeps its label");
});

test("the private items are read from staging, and a missing or malformed file closes the qualification",async()=>{
  const {env,researcher,verify,ask}=fixture();
  const ana=researcher("ana");await verify(ana);
  const get="field=Statistics";
  env.STAGING=staging(null);env.STAGING.get=async()=>null;
  await assert.rejects(ask(ana,"GET",get),{status:503});
  env.STAGING=staging({"Statistics":bank.Statistics.slice(1)});
  await assert.rejects(ask(ana,"GET",get),{status:503});
  env.STAGING=staging({"Statistics":bank.Statistics.map(({fault,...item})=>item)});
  await assert.rejects(ask(ana,"GET",get),{status:503},"a set with no planted faults is refused");
  env.STAGING=staging({"Geometry":bank.Statistics});
  await assert.rejects(ask(ana,"GET",get),{status:503});
  env.STAGING=staging({"Statistics":bank.Statistics});
  assert.match(await (await ask(ana,"GET",get)).text(),/Start assessment/);
  await assert.rejects(ask(ana,"GET","field=Machine learning theory"),{status:404},"a field the file does not cover");
});

import {humanIdentity,enrolment} from "./referee-enrolment.mjs";
import {identityMode,reviewMode} from "./contribution-certificates.mjs";

test("independent documented free check, private exam, standing, no certificate mode", async()=>{
  const {env,db,researcher,sit,ask,signIn}=fixture();
  delete env.STRIPE_IDENTITY_MODE;
  env.REFEREE_HUMAN_PREVIEW="yes";
  const a=researcher("candidate"),other=researcher("other");
  const ed={id:"editor",role:"editor"};
  db.prepare("INSERT INTO desk_accounts(id,role) VALUES('editor','editor')").run();
  const call=(actor,body)=>humanIdentity(new Request(origin+"/review-desk/identity",body ?
    {method:"POST",headers:{origin},body:new URLSearchParams(body)}:{}),env,actor);
  assert.equal(identityMode(env),null);
  assert.equal(reviewMode(env),"human");
  assert.match(await enrolment(env,a),/Apply for free/);
  const profile="https://example.org/faculty/person";
  assert.equal((await call(a,{profile,declare:"yes"})).status,303);
  const {id}=db.prepare("SELECT id FROM referee_applications").get();
  assert.ok((await (await call(a)).text()).includes(id));
  assert.ok(!(await (await call(ed)).text()).includes(id));
  const approve={method:"live meeting",decision:"verified",code:id,expected:profile,independent:"yes",reason:"Recognised in a meeting and checked the institutional entry."};
  await assert.rejects(call(other,approve),{status:403});
  env.ADMIN_ACCOUNTS=a.id;
  await assert.rejects(call(a,approve),{status:409});
  await assert.rejects(call(ed,{...approve,code:"wrong"}),{status:409});
  assert.match(await (await ask(a,"POST",{field:"Statistics",previous:""})).text(),/Verify your identity/);
  assert.equal((await call(ed,approve)).status,303);
  await assert.rejects(call(ed,approve),{status:409});
  assert.equal(isReferee(await signIn(a.id)),false);
  assert.match((await sit(a,"Statistics",1)).html,/Passed with 9/);
  assert.ok(isReferee(await signIn(a.id)));
  assert.match(await enrolment(env,a),/Appointed in Statistics/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM contribution_certificates").get().n,0);
  assert.equal(identityMode(env),null);
  await assert.rejects(ask(a,"GET","field=constructor"),{status:404});
});

test("two public accounts of a year show who somebody is, without an institution or a meeting", async t=>{
  const {env,db,researcher,ask}=fixture();
  delete env.STRIPE_IDENTITY_MODE;
  env.REFEREE_HUMAN_PREVIEW="yes";env.ADMIN_ACCOUNTS="owner";
  const a=researcher("candidate"),other=researcher("other"),admin=researcher("owner"),orcid="0000-0002-1825-0097";
  const call=async(actor,body)=>humanIdentity(new Request(origin+"/review-desk/identity",body ? {method:"POST",headers:{origin},body:new URLSearchParams(body)}:{}),env,actor),text=async(...x)=>(await call(...x)).text();
  // What the two services publish.
  const github={login:"JCarberry",type:"User",name:"Josiah Carberry",bio:"",created_at:"2014-03-01T00:00:00Z",public_repos:12,followers:3},record={history:{claimed:true,"submission-date":{value:Date.parse("2012-11-12")}},
    person:{name:{"given-names":{value:"Josiah"},"family-name":{value:"Carberry"}},biography:null,keywords:{keyword:[]}},"activities-summary":{works:{group:[1,2,3]}}},asked=[];
  const real=globalThis.fetch;
  globalThis.fetch=async u=>{asked.push(String(u));return Response.json(String(u).startsWith("https://api.github.com/users/jcarberry")?github:String(u)==="https://pub.orcid.org/v3.0/"+orcid+"/record"?record:null);};
  t.after(()=>{globalThis.fetch=real;});
  assert.match(await text(a),/You need no institution and no meeting/);
  const sent={github:"https://github.com/JCarberry",orcid,declare:"yes"};
  await assert.rejects(call(a,{...sent,orcid:"0000-0002-1825-0098"}),/ORCID iD/,"a mistyped iD is seen from its last character");
  await assert.rejects(call(a,{...sent,declare:""}),{status:403});
  assert.equal((await call(a,sent)).status,303);
  await assert.rejects(call(a,sent),{status:409});
  const page=await text(a),code=/<pre>(atlas-[0-9a-f]{16})<\/pre>/.exec(page)[1],check=/name="?check"? value="([^"]+)"/.exec(page)[1];
  assert.equal(asked.length,0);
  await assert.rejects(call(a,{check}),/not in your GitHub bio.*not in your ORCID biography/);
  await assert.rejects(call(other,{check}),{status:409},"nobody else can start the check");
  github.bio="Psychoceramics. "+code;
  await assert.rejects(call(a,{check}),/^Error: The code is not in your ORCID biography/);
  record.person.keywords.keyword.push({content:code});
  github.created_at=new Date(Date.now()-100*864e5).toISOString();
  await assert.rejects(call(a,{check}),/It has to be a year old/);
  github.created_at="2014-03-01T00:00:00Z";
  const decide={expected:"https://orcid.org/"+orcid,code:check,method:"two public accounts",decision:"verified",independent:"yes",reason:"Both name the same person and link to the same work."};
  await assert.rejects(call(admin,decide),/has not found the code/);
  assert.equal((await call(a,{check})).status,303);
  assert.match(await text(a),/The code was found on both accounts/);
  const seen=await text(admin);
  for(const part of ["Josiah Carberry","opened 2014-03-01","opened 2012-11-12","12 public repositories, 3 followers","3 works listed"])assert.ok(seen.includes(part),part);
  await assert.rejects(call(admin,{...decide,method:"live meeting"}),/verification method/);
  await assert.rejects(call(other,decide),{status:403});
  assert.equal((await call(admin,decide)).status,303);
  assert.equal(db.prepare("SELECT method FROM referee_applications").get().method,"two public accounts");
  assert.doesNotMatch(await (await ask(a,"GET","field=Statistics")).text(),/Verify your identity/);
  await assert.rejects(call(other,{...sent,github:"someone-else"}),/already belongs to a referee/);
});

import {applyFoundingDecision,resolveApplication} from "./founding-decision.mjs";
import {waiverMethod} from "./referee-eligibility.mjs";

async function foundingFixture(){
  const f=fixture(),{env,db,researcher}=f;
  delete env.STRIPE_IDENTITY_MODE;
  env.REFEREE_HUMAN_PREVIEW="yes";
  env.ADMIN_ACCOUNTS="owner";
  const admin=researcher("owner"),candidate=researcher("founder"),other=researcher("other");
  const profile="https://example.org/member/founder";
  const h=v=>sha("fixture\n"+v);
  const policy={salt:"fixture",owner:await h(admin.id),researcher:await h("person@example.org"),profile:await h(profile)};
  await enrolment(env,candidate);
  db.exec("CREATE TABLE account_email_identities(owner TEXT UNIQUE,email TEXT)");
  db.prepare("INSERT INTO account_email_identities VALUES(?,?)").run(candidate.id,"Person@example.org");
  const call=(actor,body)=>humanIdentity(new Request(origin+"/review-desk/identity",body ?
    {method:"POST",headers:{origin},body:new URLSearchParams(body)}:{}),env,actor);
  await call(candidate,{profile:profile+"/",declare:"yes"});
  db.exec("UPDATE referee_applications SET requested='2026-12-22T12:00:00.000Z'");
  return {...f,call,profile,admin,candidate,other,policy};
}

test("only the original pending application gets an owner waiver, with no verification, role or exam credit",async()=>{
  const {env,db,call,profile,admin,candidate,other,policy,sit,ask}=await foundingFixture();
  const id=db.prepare("SELECT id FROM referee_applications").get().id;
  assert.equal(await resolveApplication(env,policy),"waived for researcher account");
  assert.equal(await resolveApplication(env,policy),"waived for researcher account");
  const row=db.prepare("SELECT * FROM referee_applications").get();
  assert.equal(row.method,waiverMethod);
  assert.equal(row.verifier,null);
  assert.equal(row.decision,null);
  assert.ok(row.decided && row.reason.includes("No independent identity check"));
  assert.match(await enrolment(env,candidate),/owner waived/);
  assert.doesNotMatch(await (await call(admin)).text(),/member\/founder/);
  assert.doesNotMatch(await enrolment(env,candidate),/Review identity requests/);
  assert.match(await (await ask(candidate,"GET","")).text(),/owner waived/);
  await call(candidate,{cancel:id});
  const approval={expected:profile,code:id,independent:"yes",method:"live meeting",reason:"Independently identified by a colleague",decision:"verified"};
  await assert.rejects(call(admin,approval),{status:409});
  assert.equal(db.prepare("SELECT count(*) n FROM referee_identity").get().n,0);
  assert.match((await sit(candidate,"Machine learning theory",2)).html,/8\/10/);
  assert.equal(db.prepare("SELECT count(*) n FROM reviewer_fields").get().n,0);
  await assert.rejects(sit(candidate,"Machine learning theory",1),{status:429});
  db.exec("UPDATE referee_qualifications SET completed_at='2022-01-01T00:00:00Z'");
  assert.match((await sit(candidate,"Machine learning theory",1)).html,/Passed with 9\/10/);
  assert.equal(db.prepare("SELECT role FROM desk_accounts WHERE id='founder'").get().role,"contributor");
  assert.equal(identityMode(env),null);
  assert.match(await (await ask(other,"GET","field=Statistics")).text(),/Verify your identity/);
  await call(other,{profile:"https://example.org/other",declare:"yes"});
  await call(admin,{...approval,expected:"https://example.org/other",code:db.prepare("SELECT id FROM referee_applications WHERE applicant='other'").get().id});
  await sit(other,"Machine learning theory");
  await prepareRounds(env);
  for(const owner of ["owner","founder"]){
    db.prepare("INSERT INTO drafts VALUES(?,?,?,'received',?,'',NULL)").run(owner,owner,"n-"+owner,
      JSON.stringify({mode:"investigation",field:label,milestone:{id:"m1"}}));
    await drawRounds(env,owner);
    const seats=db.prepare("SELECT reviewer FROM referee_assignments WHERE draft=?").all(owner).map(x=>x.reviewer);
    assert.equal(seats.includes(candidate.id),owner!==candidate.id);
  }
});

test("wrong policy, late, duplicate, disabled, decided or changed applicant fails closed",async()=>{
  const {env,db,policy}=await foundingFixture();
  const decide=()=>resolveApplication(env,policy);
  for(const key of ["owner","researcher","profile","salt"])
    assert.doesNotMatch(await resolveApplication(env,{...policy,[key]:"changed"}),/^waived/);
  for(const q of ["UPDATE referee_applications SET requested='2026-12-22T12:14:00.000Z'",
    "UPDATE referee_applications SET decision='declined'","UPDATE desk_accounts SET disabled=1",
    "UPDATE account_email_identities SET email='someone@example.org'",
    "INSERT INTO referee_applications(id,applicant,profile,requested) SELECT 'x','owner',profile,requested FROM referee_applications"]){
    db.exec("SAVEPOINT before_case");db.exec(q);
    assert.doesNotMatch(await decide(),/^waived/);db.exec("ROLLBACK TO before_case; RELEASE before_case");
  }
  db.exec("UPDATE referee_applications SET applicant='owner'");
  assert.equal(await decide(),"waived for administrator");
  db.exec("INSERT INTO referee_applications(id,applicant,profile,requested) VALUES('second','other','https://example.org/other','2026-12-22T12:00:00Z')");
  assert.throws(()=>db.prepare("UPDATE referee_applications SET method=? WHERE id='second'").run(waiverMethod),/UNIQUE/);
  assert.equal(db.prepare("SELECT count(*) n FROM reviewer_fields").get().n,0);
});

test("a changed private selector cannot activate the scheduled decision",async t=>{
  const {env,db,policy}=await foundingFixture();
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-22T12:30:00Z")});
  const prod={...env,PREVIEW_KEY:null,NATIVE_STATE:"active",NATIVE_ORIGIN:"https://atlas.xeroth.ai",
    STAGING:{get:async()=>({json:async()=>policy}),put:()=>assert.fail("No receipt for a changed policy")}};
  await applyFoundingDecision(prod);
  assert.equal(db.prepare("SELECT method FROM referee_applications").get().method,null);
});

test("a prior pass can gain a dated self-report without changing the original receipt or appointment",async()=>{
  const {db,ask,sit,researcher,verify}=fixture();
  const ana=researcher("ana");
  await verify(ana);
  const {answers}=await sit(ana,"Statistics");
  const original=()=>db.prepare("SELECT * FROM referee_qualifications").get();
  const before=original();
  db.exec("DELETE FROM referee_assistance");
  const add={field:"Statistics",attempt:answers.attempt,add:"yes",responsible:"yes",models:"Demo 1",effort:"unavailable"};
  await assert.rejects(ask(ana,"POST",{...add,effort:""}),{code:"effort_required"});
  const page=await (await ask(ana,"POST",add)).text();
  assert.match(page,/Demo 1 · effort unavailable/);
  assert.match(page,/Reported by you/);
  await assert.rejects(ask(ana,"POST",add),{status:409});
  assert.deepEqual(original(),before);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM reviewer_fields").get().n,1);
});

test("a sitting draws ten from a larger set, unseen ones first, with work that is sound and work that is not",async()=>{
  const {db,env,researcher,verify,ask,sit}=fixture(),field="Physics";
  const item=(i,verdict)=>({source:"arXiv 2501.0000"+i+"v1, Theorem "+i,passage:"Passage "+i,work:verdict+" "+i,verdict,...(verdict==="reject"?{fault:"condition left out"}:{})});
  env.STAGING=staging({[field]:[...Array.from({length:4},(_,i)=>item(i,"reject")),...Array.from({length:14},(_,i)=>item(i+4,"accept"))]});
  const eve=researcher("eve");await verify(eve);
  const drawn=[];
  for(let n=0;n<4;n++){
    await sit(eve,field,2);
    drawn.push(JSON.parse(db.prepare("SELECT items FROM referee_qualifications WHERE account='eve' ORDER BY rowid DESC LIMIT 1").get().items));
  }
  for(const items of drawn){
    assert.equal(new Set(items.map(i=>i.work)).size,10);
    assert.ok(items.filter(i=>i.verdict==="reject").length>=3 && items.filter(i=>i.verdict==="accept").length>=3);
    assert.ok(items.every(i=>!("fault" in i)));
  }
  const first=new Set(drawn[0].map(i=>i.work)),again=drawn[1].filter(i=>first.has(i.work));
  assert.ok(again.length<=10-(18-10)+2,"what was not seen before comes first: "+again.length);
  const html=await (await ask(eve,"POST",{field,previous:db.prepare("SELECT id FROM referee_qualifications WHERE account='eve' ORDER BY rowid DESC LIMIT 1").get().id})).text();
  assert.match(html,/Pinned source <code>arXiv 2501\.0000/);
  assert.doesNotMatch(html,/Mission <code>undefined/);
  env.STAGING=staging({[field]:[...Array.from({length:8},(_,i)=>item(i,"reject")),item(8,"accept"),item(9,"accept")]});
  await assert.rejects(ask(eve,"GET","field=Physics"),{status:503},"too little sound work would let anyone pass by rejecting");
});
