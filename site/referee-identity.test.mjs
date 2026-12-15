import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {refereeIdentity,refereeReturn} from "./referee-identity.mjs";

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE desk_accounts(id TEXT PRIMARY KEY); INSERT INTO desk_accounts VALUES('alice'),('bob')");
  const DB={prepare(q){const stmt=db.prepare(q); return {bind(...args){return {
    run:async()=>({meta:{changes:stmt.run(...args).changes}}), first:async()=>stmt.get(...args),
  };}};}};
  const origin="https://preview.example";
  const env={DB,NATIVE_ORIGIN:origin,STRIPE_IDENTITY_KEY:"fixture",STRIPE_REFEREE_PRICE:"price_test",STRIPE_IDENTITY_MODE:"test"};
  const facts={paid:false,verified:false,actor:"alice",mode:false,created:0,createdCheckouts:0};
  let attempt;
  const stripe=async(url,options)=>{
    assert.equal(options.redirect,"manual");
    const path=new URL(url).pathname;
    if(options.method==="POST") {
      assert.ok(options.headers["Idempotency-Key"]);
      attempt=options.body.get("metadata[atlas_attempt]");
      assert.equal(options.body.get("client_reference_id"),"alice");
    }
    const common={client_reference_id:facts.actor,metadata:{atlas_attempt:attempt},livemode:facts.mode};
    if(path.startsWith("/v1/checkout/")) {
      if(options.method==="POST") { facts.createdCheckouts++; assert.equal(options.body.get("line_items[0][price]"),"price_test"); }
      return Response.json({...common,object:"checkout.session",mode:"payment",id:"cs_test_123",status:facts.paid?"complete":"open",payment_status:facts.paid?"paid":"unpaid",url:"https://checkout.stripe.com/c/pay/123"});
    }
    if(options.method==="POST"){facts.created++; assert.equal(options.body.get("options[document][require_matching_selfie]"),"true");}
    return Response.json({...common,object:"identity.verification_session",type:"document",options:{document:{require_matching_selfie:true}},
      status:facts.verified?"verified":"requires_input",id:"vs_123",url:"https://verify.stripe.com/start/x"});
  };
  const call=(method,callerOrigin=origin,account="alice")=>refereeIdentity(new Request(origin+"/review-desk/identity",
    {method,headers:{origin:callerOrigin}}),env,{id:account,role:"contributor"},stripe);
  return {db,facts,env,call};
}

test("identity is account-bound, follows payment, and records no document or role",async()=>{
  const {db,facts,call}=fixture();
  assert.match(await (await call("GET")).text(),/Start verification/);
  assert.equal((await call("POST")).headers.get("location"),"https://checkout.stripe.com/c/pay/123");
  assert.equal(facts.created,0);
  await call("POST"); assert.equal(facts.createdCheckouts,1);
  facts.paid=true;
  assert.equal((await call("POST")).headers.get("location"),"https://verify.stripe.com/start/x");
  assert.equal(facts.created,1);
  facts.verified=true;
  await call("POST"); await call("POST");
  assert.equal(facts.created,1);
  const row=db.prepare("SELECT * FROM referee_identity").get();
  assert.deepEqual(Object.keys(row).sort(),["account","attempt","checkout","mode","session","verified_at"]);
  assert.ok(row.verified_at);assert.equal(row.mode,"test");
  assert.match(await (await call("GET")).text(),/test-mode verification is complete/);
  assert.doesNotMatch(await (await call("GET",undefined,"bob")).text(),/is complete/);
});

test("foreign origins, mismatched subjects and test responses on the live route fail closed",async()=>{
  const {facts,call,env}=fixture();
  await assert.rejects(call("POST","https://other.example"),{status:403});
  facts.actor="bob";
  await assert.rejects(call("POST"),{status:502});
  facts.actor="alice";
  env.STRIPE_IDENTITY_MODE="live";
  await assert.rejects(call("POST"),{status:502});
  delete env.STRIPE_IDENTITY_KEY;
  await assert.rejects(call("POST"),{status:503});
});

test("a browser returning from Stripe can resume from Atlas without exposing account state",async()=>{
  const landing = refereeReturn();
  assert.equal(landing.headers.get("referrer-policy"),"same-origin");
  assert.match(await landing.text(), /<form method="post" action="\/review-desk\/identity">/);
  const {call}=fixture();
  const desk = await call("GET");
  assert.equal(desk.headers.get("referrer-policy"),"same-origin");
  assert.match(desk.headers.get("content-security-policy"), /form-action 'self' https:\/\/checkout.stripe.com https:\/\/verify.stripe.com;/);
});

test("when Stripe refuses a call, Atlas logs why but not the key, and the visible message gives Stripe's error code",async()=>{
  const {env}=fixture();
  const origin="https://preview.example";
  const refusing=async()=>Response.json({error:{type:"invalid_request_error",code:"resource_missing",message:"No such price: 'price_test'"}},{status:400});
  const logged=[],original=console.error;
  console.error=(...a)=>logged.push(a.join(" "));
  let failure;
  try{
    env.STRIPE_IDENTITY_KEY="sk_secret_fixture";
    failure=await refereeIdentity(new Request(origin+"/review-desk/identity",{method:"POST",headers:{origin}}),env,{id:"alice",role:"contributor"},refusing).catch(e=>e);
  }finally{console.error=original;}
  assert.equal(failure.status,502);
  assert.equal(failure.message,"Stripe could not complete this step. Stripe's reason: resource_missing. You can retry.");
  assert.equal(logged.length,1);
  for(const part of ["400","invalid_request_error","resource_missing","No such price","checkout/sessions"])assert.ok(logged[0].includes(part),part);
  assert.ok(!logged[0].includes("sk_secret_fixture"));
});
