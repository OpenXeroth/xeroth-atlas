import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {register} from "node:module";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {emailLinks} from "./account-email.mjs";
import {setMilestoneConsent,licenceConsent} from "./assisted-milestone.mjs";
import {sha} from "./record.mjs";

// Inside a Worker the runtime supplies `cloudflare:workers` and the bundler reads JSON imports. Give Node stand-ins for both.
register("data:text/javascript,"+encodeURIComponent(`import {readFileSync} from "node:fs";
export async function resolve(s,c,next){return s==="cloudflare:workers"?{url:"data:text/javascript,export class WorkerEntrypoint{}%3Bexport class DurableObject{}",shortCircuit:true}:next(s,c)}
export async function load(u,c,next){return u.endsWith(".json")?{format:"json",source:readFileSync(new URL(u)),shortCircuit:true}:next(u,c)}`));
const {connector}=await import("./connector-oauth.mjs");
const {default:worker}=await import("./worker.mjs");

const origin="https://atlas.example",redirect="http://127.0.0.1:33333/cb",ctx={waitUntil(){},passThroughOnException(){}};
function database(){
  const db=new DatabaseSync(":memory:");
  for(const name of ["public","desk"])db.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO desk_accounts VALUES('a','Alice Researcher','contributor','k',0)");
  return {db,DB:{prepare(query){return {bind(...args){const s=db.prepare(query);return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})};}};},batch(stmts){return stmts.map(s=>s.run());}}};
}
function keyValue(){
  const rows=new Map();
  return {async get(k,o){const r=rows.get(k);return r===undefined?null:(o?.type==="json"||o==="json")?JSON.parse(r.value):r.value;},
    async getWithMetadata(k,o){const r=rows.get(k);return {value:r?await this.get(k,o):null,metadata:r?.metadata??null};},
    async put(k,v,o){rows.set(k,{value:typeof v==="string"?v:JSON.stringify(v),metadata:o?.metadata});},
    async delete(k){rows.delete(k);},
    async list({prefix=""}={}){return {keys:[...rows].filter(([k])=>k.startsWith(prefix)).map(([name,r])=>({name,metadata:r.metadata})),list_complete:true};}};
}
// The key table is created when the first key is issued.
const keysIssued=env=>{try{return env.db.prepare("SELECT COUNT(*) n FROM contributor_agent_keys").get().n;}catch{return 0;}};
async function signedIn(env,age=0,account="a"){
  const token=(account==="a"?"c":"d").repeat(64);
  env.db.exec("INSERT OR IGNORE INTO account_passkeys VALUES('pk"+account+"','"+account+"','atlas.example','phone','key',0,0,NULL)");
  env.db.prepare("DELETE FROM passkey_sessions WHERE credential=?").run("pk"+account);
  env.db.prepare("INSERT INTO passkey_sessions VALUES(?,'pk'||?,unixepoch()-?,unixepoch()+8000)").run(await sha(token),account,age);
  return "__Host-atlas_session="+token;
}
async function setup(){
  const env={...database(),OAUTH_KV:keyValue(),NATIVE_ORIGIN:origin};
  const {passkeySession}=await import("./passkeys.mjs");await passkeySession(new Request(origin,{headers:{cookie:"__Host-atlas_session="+"0".repeat(64)}}),env);
  await setMilestoneConsent(env,{role:"contributor",id:"a"},{enable:"yes",licence:"yes"});
  return env;
}
const call=(env,token,body,extra={})=>connector(new Request(origin+"/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream",...(token?{authorization:"Bearer "+token}:{}),...extra},body:JSON.stringify({jsonrpc:"2.0",id:1,...body})}),env,ctx);
async function register_client(env){
  const r=await connector(new Request(origin+"/oauth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({client_name:"Test assistant",redirect_uris:[redirect,"https://claude.ai/api/mcp/auth_callback"],grant_types:["authorization_code","refresh_token"],response_types:["code"],token_endpoint_auth_method:"none"})}),env,ctx);
  return r.json();
}
const verifier="v".repeat(64),challenge=createHash("sha256").update(verifier).digest("base64url");
const authorizeUrl=client=>origin+"/authorize?"+new URLSearchParams({response_type:"code",client_id:client.client_id,redirect_uri:redirect,code_challenge:challenge,code_challenge_method:"S256",state:"st",resource:origin+"/mcp"});
const exchange=(env,client,form)=>connector(new Request(origin+"/oauth/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:client.client_id,...form})}),env,ctx);
async function approve(env,client,{age=0,licence="yes",decision="approve",account="a"}={}){
  const cookie=await signedIn(env,age,account);
  const page=await connector(new Request(authorizeUrl(client),{headers:{cookie}}),env,ctx);
  const html=await page.text();
  const handle=/name="handle" value="([^"]+)"/.exec(html)?.[1];
  const binding=page.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");
  const body=new URLSearchParams({handle,decision});if(licence)body.set("licence",licence);
  return {page,html,cookie,response:await connector(new Request(origin+"/authorize",{method:"POST",headers:{origin,cookie:cookie+"; "+binding,"content-type":"application/x-www-form-urlencoded"},body}),env,ctx)};
}

test("an assistant discovers the sign-in, registers, and is refused every connector request until signed in",async()=>{
  const env=await setup();
  const resource=await (await connector(new Request(origin+"/.well-known/oauth-protected-resource/mcp"),env,ctx)).json();
  assert.deepEqual([resource.resource,resource.authorization_servers],[origin+"/mcp",[origin]]);
  const server=await (await connector(new Request(origin+"/.well-known/oauth-authorization-server"),env,ctx)).json();
  assert.deepEqual(server.code_challenge_methods_supported,["S256"]);
  assert.ok(server.grant_types_supported.includes("refresh_token"));
  const client=await register_client(env);
  assert.ok(client.client_id);
  const other=await connector(new Request(origin+"/oauth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({client_name:"Bad",redirect_uris:["https://evil.example/cb"],token_endpoint_auth_method:"none"})}),env,ctx);
  assert.equal(other.status,201,"registration is open to any assistant; approval is what is protected");
  const metadata=/resource_metadata="https:\/\/atlas\.example\/\.well-known\/oauth-protected-resource\/mcp"/;
  for(const body of [{method:"initialize",params:{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"t",version:"1"}}},{method:"tools/list"},{method:"tools/call",params:{name:"search_atlas",arguments:{}}}]){
    const refused=await call(env,null,body);
    assert.equal(refused.status,401,body.method+" needs sign-in");
    assert.match(refused.headers.get("www-authenticate"),metadata);
  }
  for(const token of ["junk:x:y","a".repeat(64)])assert.equal((await call(env,token,{method:"tools/list"})).status,401,"only connector tokens are accepted");
  const noStore=await connector(new Request(origin+"/mcp",{method:"POST"}),{...env,OAUTH_KV:undefined},ctx).catch(e=>e);
  assert.equal(noStore.status,404,"without the KV namespace the connector is off, never anonymous");
});

test("approval needs the researcher's own fresh passkey and licence consent, then the token acts as an all-work assistant key",async()=>{
  const env=await setup();
  const client=await register_client(env);
  const anonymous=await connector(new Request(authorizeUrl(client)),env,ctx);
  assert.match(await anonymous.text(),/Sign in with a passkey/);
  const shown=await approve(env,client,{decision:"deny"});
  assert.ok(shown.html.includes(licenceConsent) && shown.html.includes("127.0.0.1") && shown.html.includes("Alice Researcher"));
  assert.match(shown.page.headers.get("content-security-policy"),/script-src 'self'/);
  assert.doesNotMatch(shown.page.headers.get("content-security-policy"),/form-action/,"the approval must be able to send the browser back to the assistant");
  assert.equal(new URL(shown.response.headers.get("location")).searchParams.get("error"),"access_denied");
  assert.equal(keysIssued(env),0);

  for(const options of [{age:3600},{licence:null}]){
    await assert.rejects(approve(env,client,options),{status:403,message:/Confirm with your passkey/});
  }
  assert.equal(keysIssued(env),0,"a refused approval issues no key");

  const approved=await approve(env,client);
  assert.equal(approved.response.status,302);
  const back=new URL(approved.response.headers.get("location"));
  assert.equal(back.origin+back.pathname,redirect);assert.equal(back.searchParams.get("state"),"st");
  const key=env.db.prepare("SELECT owner,target,revoked_at,label FROM contributor_agent_keys").get();
  assert.deepEqual({owner:key.owner,target:key.target,revoked:key.revoked_at},{owner:"a",target:"*",revoked:null});

  const code=back.searchParams.get("code");
  const wrong=await exchange(env,client,{grant_type:"authorization_code",code,redirect_uri:redirect,code_verifier:"w".repeat(64),resource:origin+"/mcp"});
  assert.equal(wrong.status,400,"the code is worthless without the PKCE verifier");
  const approvedAgain=await approve(env,client);
  const code2=new URL(approvedAgain.response.headers.get("location")).searchParams.get("code");
  const issued=await (await exchange(env,client,{grant_type:"authorization_code",code:code2,redirect_uri:redirect,code_verifier:verifier,resource:origin+"/mcp"})).json();
  assert.ok(issued.access_token && issued.refresh_token);
  const who=await (await call(env,issued.access_token,{method:"tools/call",params:{name:"whoami",arguments:{}}})).json();
  assert.deepEqual(who.result.structuredContent,{credit:"Alice Researcher"});
  const names=(await (await call(env,issued.access_token,{method:"tools/list"})).json()).result.tools.map(t=>t.name);
  assert.ok(["search_atlas","get_record","whoami"].every(n=>names.includes(n)),"a signed-in researcher keeps every read-only tool");
  const keys=env.db.prepare("SELECT id,revoked_at FROM contributor_agent_keys ORDER BY issued_at,rowid").all();
  assert.equal(keys.length,2);
  assert.ok(keys[0].revoked_at && !keys[1].revoked_at,"approving the same client again revokes the key its earlier grant issued");
  const refreshed=await (await exchange(env,client,{grant_type:"refresh_token",refresh_token:issued.refresh_token})).json();
  assert.ok(refreshed.access_token);

  // Revoking the key from the account's key list is what ends the sign-in.
  const {agentAction}=await import("./agent-keys.mjs");
  const live=env.db.prepare("SELECT id FROM contributor_agent_keys WHERE revoked_at IS NULL").all();
  assert.ok(live.length>=1);
  for(const {id} of live)await agentAction(env,{id:"a",credit:"Alice Researcher",role:"contributor"},"revoke-agent",{agent_id:id});
  for(const token of [issued.access_token,refreshed.access_token]){
    const after=await call(env,token,{method:"tools/call",params:{name:"whoami",arguments:{}}});
    assert.equal(after.status,401);assert.match(after.headers.get("www-authenticate"),/error="invalid_token"/);
  }
  assert.equal((await call(env,null,{method:"tools/list"})).status,401);
});

test("the restricted preview is open to visitors, unlisted by search engines, and registers only invited researchers",async()=>{
  const env={PREVIEW_KEY:"preview-secret",ATLAS_EMAIL_AUTH_KEY:"email-key",NATIVE_ORIGIN:origin};
  assert.equal(emailLinks(env),false);assert.equal(emailLinks({ATLAS_EMAIL_AUTH_KEY:"email-key"}),true);
  const open=await worker.fetch(new Request(origin+"/llms.txt"),env,ctx);
  assert.equal(open.status,200,"no preview key is needed to read pages");
  assert.equal(open.headers.get("x-robots-tag"),"noindex");
  const withKey=await worker.fetch(new Request(origin+"/llms.txt",{headers:{"x-atlas-preview":"preview-secret"}}),env,ctx);
  assert.equal(withKey.status,200);
  const production=await worker.fetch(new Request(origin+"/llms.txt"),{NATIVE_ORIGIN:origin},ctx);
  assert.equal(production.headers.get("x-robots-tag"),null);
  const email=await worker.fetch(new Request(origin+"/account/email/send",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({email:"a@example.invalid"})}),env,ctx);
  assert.equal(email.status,404,"open email sign-up is closed on the preview");
});

// A signed-in researcher takes a milestone from selection to a receipt through the connector's own tools.
const missionId="urn:xeroth-atlas:question:"+"1".repeat(8)+"-1111-1111-1111-"+"1".repeat(12),missionRevision="d".repeat(64);
function seedMission(db){
  const content={provenance:{origin:"native_atlas"},title:"A sample mission",body:"Decide whether the sample claim holds.",field:"Mathematics",sources:[{url:"https://example.org/paper",version:"v1",locator:"Section 2",correspondence:"as published"}],
    opportunity:{known_results:["The claim holds for n=1."],first_action:"x",deliverable:"y",distinguishing_result:"z",review_criteria:"w",prior_work_search:{sources:[]}},
    mission:{milestones:[
      {id:"m1",title:"Base case",task:"Prove the base case n=1.",evidence:["argument"],done_when:"Every step from the assumptions is stated."},
      {id:"m2",title:"General case",task:"Extend to all n.",evidence:["argument"],done_when:"The induction closes.",depends_on:["m1"]},
      {id:"m3",title:"Numerical check",task:"Compute the quantity for n=3.",evidence:["calculation"],done_when:"The value matches to the stated tolerance."}]}};
  db.prepare("INSERT INTO publications VALUES(1,'p1','{}',1)").run();
  db.prepare("INSERT INTO revisions VALUES(?,?,'question','A sample mission',?,?,1)").run(missionId,missionRevision,JSON.stringify({id:missionId,revision:missionRevision,kind:"question",title:"A sample mission",content}),JSON.stringify({question_disposition:"available"}));
  db.prepare("INSERT INTO heads VALUES(?,?)").run(missionId,missionRevision);
}
async function researcherSession(){
  const objects=new Map();
  const env={...(await setup()),STAGING:{put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};},get:async k=>objects.has(k)?{arrayBuffer:async()=>objects.get(k).slice().buffer}:null}};
  seedMission(env.db);
  const client=await register_client(env);
  const code=new URL((await approve(env,client)).response.headers.get("location")).searchParams.get("code");
  const issued=await (await exchange(env,client,{grant_type:"authorization_code",code,redirect_uri:redirect,code_verifier:verifier,resource:origin+"/mcp"})).json();
  const tool=async(name,args={})=>(await (await call(env,issued.access_token,{method:"tools/call",params:{name,arguments:args}})).json()).result;
  return {env,tool,token:issued.access_token};
}
const work=pin=>({target:pin.record,revision:pin.revision,milestone:pin.milestone,evidence_kind:"argument",title:"The base case",finding:"The claim holds for n=1 by direct substitution.",method:"Substitute n=1 into both sides and compare.",
  limits:"Only n=1 is covered.",next:"Extend the argument to all n.",evidence:"https://example.org/paper",locator:"Section 2",assistance:"An AI assistant drafted this and I checked it.",author_models:"Claude Sonnet 5.5"});

test("a signed-in researcher goes from next_milestone to get_task, submit, get_submission and my_work",async()=>{
  const {env,tool,token}=await researcherSession();
  const names=(await (await call(env,token,{method:"tools/list"})).json()).result.tools.map(t=>t.name);
  for(const n of ["next_milestone","get_task","submit","revise","get_submission","my_work"])assert.ok(names.includes(n),n+" is listed");
  const prompts=(await (await call(env,token,{method:"prompts/list"})).json()).result.prompts;
  assert.deepEqual(prompts.map(p=>p.name),["start"]);
  const start=(await (await call(env,token,{method:"prompts/get",params:{name:"start"}})).json()).result.messages[0].content.text;
  for(const step of ["next_milestone","get_task","opened","prescribed inputs","submit","get_submission","revise","every objection","does not apply","once"])assert.ok(start.includes(step),"start tells the assistant about "+step);

  const next=await tool("next_milestone");
  assert.ok(!next.isError,JSON.stringify(next));
  const task=next.content[0].text;
  assert.match(task,/MILESTONE m1: Base case/,"the first open milestone whose prerequisites are met");
  assert.doesNotMatch(task,/MILESTONE m2/);
  const pin={record:missionId,revision:missionRevision,milestone:"m1"};
  assert.equal((await tool("get_task",pin)).content[0].text,task,"get_task returns the task next_milestone returned");
  for(const part of ["Decide whether the sample claim holds.","The claim holds for n=1.","https://example.org/paper — Section 2","Every step from the assumptions is stated.","assistance: at most 1000","title: at most 180","revision "+missionRevision])
    assert.ok(task.includes(part),"the task states: "+part);
  const digest=/pack_sha256: ([a-f0-9]{64})/.exec(task)[1];

  const input={...work(pin),pack_sha256:digest};
  const first=await tool("submit",input);
  assert.ok(!first.isError,JSON.stringify(first));
  const again=await tool("submit",input);
  assert.deepEqual(again.structuredContent,first.structuredContent,"the same submission returns the same receipt");
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM drafts").get().n,1);
  const receipt=first.structuredContent;

  const seen=(await tool("get_submission",{id:receipt.submission_id})).structuredContent;
  assert.equal(seen.status,"received");
  assert.deepEqual(seen.mission,{record:missionId,revision:missionRevision,milestone:"m1",evidence_kind:"argument"});
  assert.equal(seen.gemini_check.status,"pending");
  env.db.prepare("INSERT INTO submission_checks_v2(draft,nonce,status,due,verdict,report) SELECT id,nonce,'completed',0,'corrections_needed','Objection 1: the step from n=1 to n=2 is not justified.' FROM drafts WHERE id=?").run(receipt.submission_id);
  const checked=(await tool("get_submission",{id:receipt.submission_id})).structuredContent;
  assert.deepEqual([checked.gemini_check.verdict,checked.gemini_check.report],["corrections_needed","Objection 1: the step from n=1 to n=2 is not justified."]);
  assert.deepEqual(checked.referees,{outcome:null,status:"received",note:null});
  assert.deepEqual(checked.certificate,{owed:false});

  const mine=(await tool("my_work")).structuredContent.submissions;
  assert.deepEqual(mine.map(s=>[s.id,s.status,s.milestone]),[[receipt.submission_id,"received","m1"]]);
  const afterwards=(await tool("next_milestone")).content[0].text;
  assert.match(afterwards,/MILESTONE m3: Numerical check/,"a milestone already submitted is not offered again, and one with unmet prerequisites is skipped");
  assert.equal((await tool("get_submission",{id:"nobody"})).structuredContent.code,"submission_unknown");
});

test("a field over its limit is refused with a fixed code, the field and the limit",async()=>{
  const {env,tool}=await researcherSession();
  const pin={record:missionId,revision:missionRevision,milestone:"m1"};
  const digest=/pack_sha256: ([a-f0-9]{64})/.exec((await tool("get_task",pin)).content[0].text)[1];
  const input={...work(pin),pack_sha256:digest};
  const refused=async change=>{const r=await tool("submit",{...input,...change});assert.ok(r.isError);return r.structuredContent;};
  assert.deepEqual(await refused({assistance:"x".repeat(1001)}),{code:"assistance_too_long",field:"assistance",limit:1000});
  assert.deepEqual(await refused({assistance:""}),{code:"assistance_required",field:"assistance",limit:1000});
  assert.deepEqual(await refused({title:"t".repeat(181)}),{code:"title_too_long",field:"title",limit:180});
  assert.deepEqual(await refused({finding:"f".repeat(8001)}),{code:"finding_too_long",field:"finding",limit:8000});
  assert.deepEqual(await refused({pack_sha256:"0".repeat(64)}),{code:"pack_sha256_changed",field:"pack_sha256",limit:null});
  assert.deepEqual(await refused({attachment7_text:"x"}),{code:"attachments_too_many",field:"attachment",limit:6});
  assert.deepEqual(await refused({gap_reason:"x"}),{code:"delegation_original_only",field:"gap_reason",limit:null});
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM drafts").get().n,0,"nothing is stored for a refused submission");
  env.db.prepare("UPDATE milestone_submission_consent SET enabled=0").run();
  assert.equal((await tool("submit",input)).structuredContent.code,"delegation_off");
});

test("the replaced key page, JSON box, route and instructions are gone",async()=>{
  const {env}=await researcherSession();
  const cookie=await signedIn(env);
  const get=path=>worker.fetch(new Request(origin+path,{headers:{cookie}}),env,ctx);
  const keys=await (await get("/account/agents")).text();
  assert.ok(!keys.includes('action="/actions/issue-agent"') && keys.includes("Research agent keys"));
  const box=await (await get("/assistant-work")).text();
  assert.ok(!box.includes("/actions/assisted-milestone") && !box.includes('name="submission"') && !box.includes("When I say start"));
  const post=(path,body)=>worker.fetch(new Request(origin+path,{method:"POST",headers:{origin,accept:"application/json","content-type":"application/x-www-form-urlencoded",cookie},body}),env,ctx);
  assert.ok((await post("/actions/assisted-milestone","x=1")).status>=400);
  assert.ok((await post("/actions/issue-agent","agent_label=x&agent_target=*")).status>=400,"keys are issued by connector sign-in only");
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM contributor_agent_keys WHERE label='x'").get().n,0);
  assert.doesNotMatch(await (await get("/llms.txt")).text(),/ATLAS_AGENT_KEY/);
  const long=await post("/actions/preview",new URLSearchParams({assistance:"x".repeat(1001)}).toString());
  assert.deepEqual([long.status,await long.json()],[422,{error:"assistance_too_long",code:"assistance_too_long",field:"assistance",limit:1000}],"the desk's own refusals carry the same code");
});

const objection="Objection 1: the step from n=1 to n=2 is not justified.";
const saveCheck=(env,id,verdict,report)=>env.db.prepare("INSERT INTO submission_checks_v2(draft,nonce,status,due,verdict,report) SELECT id,nonce,'completed',0,?,? FROM drafts WHERE id=?").run(verdict,report,id);

test("a researcher answers a check's objection with revise, and both revisions stay on record with their own check",async()=>{
  const {env,tool}=await researcherSession();
  const pin={record:missionId,revision:missionRevision,milestone:"m1"};
  const digest=/pack_sha256: ([a-f0-9]{64})/.exec((await tool("get_task",pin)).content[0].text)[1];
  const input={...work(pin),pack_sha256:digest};
  const {submission_id:id}=(await tool("submit",input)).structuredContent;
  await tool("get_submission",{id});
  saveCheck(env,id,"corrections_needed",objection);
  const original=env.db.prepare("SELECT nonce,proposal FROM drafts WHERE id=?").get(id);

  const fixed={...input,id,method:"Substitute n=1, then show the step to n=2 by the stated identity.",limits:"Only n=1 and the step to n=2 are covered."};
  const revised=await tool("revise",fixed);
  assert.ok(!revised.isError,JSON.stringify(revised));
  assert.equal(revised.structuredContent.submission_id,id);
  assert.match(revised.structuredContent.receipt_url,new RegExp(id));
  assert.deepEqual((await tool("revise",fixed)).structuredContent,revised.structuredContent,"the same revision returns the same receipt");
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM draft_versions WHERE draft=?").get(id).n,1);
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM drafts").get().n,1,"the revision belongs to the same submission");
  const stored=env.db.prepare("SELECT nonce,proposal FROM draft_versions WHERE draft=?").get(id);
  assert.deepEqual({...stored},{...original},"the original stays on record unchanged");

  const waiting=(await tool("get_submission",{id})).structuredContent;
  assert.equal(waiting.gemini_check.status,"pending","the new revision is checked on its own");
  saveCheck(env,id,"supported","No objections remain.");
  const seen=(await tool("get_submission",{id})).structuredContent;
  assert.deepEqual(seen.revisions.map(r=>[r.revision,r.current,r.gemini_check.verdict,r.gemini_check.report]),
    [[1,false,"corrections_needed",objection],[2,true,"supported","No objections remain."]]);
  assert.equal(seen.revisions[0].title,"The base case");
  assert.deepEqual([seen.gemini_check.verdict,seen.status],["supported","received"]);

  const refused=async change=>{const r=await tool("revise",{...fixed,...change});assert.ok(r.isError);return r.structuredContent;};
  assert.deepEqual(await refused({id:"nobody"}),{code:"submission_unknown",field:"id",limit:null});
  assert.deepEqual(await refused({milestone:"m3"}),{code:"revision_pin_changed",field:"milestone",limit:null});
  assert.deepEqual(await refused({title:"t".repeat(181)}),{code:"title_too_long",field:"title",limit:180});
});

test("another researcher cannot revise a submission that is not theirs",async()=>{
  const {env,tool}=await researcherSession();
  const pin={record:missionId,revision:missionRevision,milestone:"m1"};
  const digest=/pack_sha256: ([a-f0-9]{64})/.exec((await tool("get_task",pin)).content[0].text)[1];
  const input={...work(pin),pack_sha256:digest};
  const {submission_id:id}=(await tool("submit",input)).structuredContent;
  env.db.exec("INSERT INTO desk_accounts VALUES('b','Bob Researcher','contributor','k2',0)");
  await setMilestoneConsent(env,{role:"contributor",id:"b"},{enable:"yes",licence:"yes"});
  const client=await register_client(env);
  const code=new URL((await approve(env,client,{account:"b"})).response.headers.get("location")).searchParams.get("code");
  const issued=await (await exchange(env,client,{grant_type:"authorization_code",code,redirect_uri:redirect,code_verifier:verifier,resource:origin+"/mcp"})).json();
  const other=async(name,args)=>(await (await call(env,issued.access_token,{method:"tools/call",params:{name,arguments:args}})).json()).result;
  const before=env.db.prepare("SELECT nonce,proposal FROM drafts WHERE id=?").get(id);
  const refused=await other("revise",{...input,id,method:"A different method."});
  assert.ok(refused.isError);
  assert.deepEqual(refused.structuredContent,{code:"submission_unknown",field:"id",limit:null});
  assert.deepEqual({...env.db.prepare("SELECT nonce,proposal FROM drafts WHERE id=?").get(id)},{...before},"the submission is unchanged");
  assert.equal(env.db.prepare("SELECT COUNT(*) n FROM draft_versions").get().n,0);
});

test("the account page lists the researcher's own submissions with check, referees and certificate",async()=>{
  const {env}=await researcherSession();
  const cookie=await signedIn(env);
  const get=(path,c=cookie)=>worker.fetch(new Request(origin+path,{headers:c?{cookie:c}:{}}),env,ctx);
  assert.match(await (await get("/account",null)).text(),/passkey/i,"a visitor is asked to sign in");
  assert.equal((await get("/account")).status,200);
  const {prepareClaims}=await import("./certificate-claim.mjs");
  await prepareClaims(env);
  await (await import("./referee-round.mjs")).prepareRounds(env);
  const {db}=env;
  db.exec("CREATE TABLE IF NOT EXISTS certificate_chain_jobs(job TEXT PRIMARY KEY,role TEXT NOT NULL,chain INTEGER NOT NULL,contract TEXT NOT NULL,contribution TEXT NOT NULL,revision TEXT NOT NULL,claim TEXT,status TEXT NOT NULL DEFAULT 'reserved',tx_hash TEXT,block_number INTEGER,block_hash TEXT)");
  db.exec("INSERT INTO desk_accounts VALUES('b','Bob Other','contributor','k2',0)");
  const proposal=(title,id)=>JSON.stringify({title,target:{id:missionId,revision:missionRevision},milestone:{id,evidence_kind:"argument"}});
  const draft=(id,owner,status,pub,title,milestone)=>db.prepare("INSERT INTO drafts(id,owner,contact,nonce,proposal,status,publication) VALUES(?,?,?,?,?,?,?)").run(id,owner,"c",id+"-rev",proposal(title,milestone),status,pub);
  for(const n of [2,3])db.prepare("INSERT INTO publications VALUES(?,?,?,0)").run(n,"pub"+n,JSON.stringify({parent:n===2?"p1":"pub2",request:"r"+n}));
  draft("waiting","a","received",null,"Waiting submission","m1");
  draft("settled","a","accepted","pub2","Settled submission","m2");
  draft("minted","a","accepted","pub3","Minted submission","m3");
  draft("split","a","review",null,"Split submission","m4");
  draft("theirs","b","received",null,"Somebody else's secret title","m1");
  for(const n of [2,3])db.prepare("INSERT INTO revisions VALUES(?,?,'review_decision','d',?,'{}',?)").run("decision"+n,"r"+n,JSON.stringify({content:{referee_round:{verdict:"accept"}}}),n);
  const award=(draftId,pub,contribution)=>db.prepare("INSERT INTO contribution_certificates VALUES(?,'a',?,?,?,?,?, 'Maths','test')").run(contribution,draftId,draftId+"-rev",draftId+"-record",draftId+"-rev",pub);
  award("settled","pub2","c".repeat(64));award("minted","pub3","d".repeat(64));
  db.prepare("INSERT INTO certificate_claims(id,contribution,account,manifest,origin,chain,contract,wallet,terms_hash,legal_name,residence,deadline,status) VALUES('claim1',?,'a','m','o',84532,'x','w','t','n','GB',9999999999,'minted')").run("d".repeat(64));
  db.prepare("INSERT INTO certificate_chain_jobs(job,role,chain,contract,contribution,revision,claim,status,tx_hash) VALUES('j','claimer',84532,'x',?,'r','claim1','confirmed',?)").run("d".repeat(64),"0x"+"ab".repeat(32));
  db.exec("INSERT INTO referee_assignments VALUES('split','split-rev',0,'a','t','{\"verdict\":\"accept\"}','s','k1'),('split','split-rev',1,'b','t','{\"verdict\":\"reject\"}','s','k2')");
  db.exec("INSERT INTO senior_reviews(draft,revision,reviewer,field,standing,assigned_at) VALUES('split','split-rev','b','f','s','t')");
  const html=await (await get("/account")).text();
  const section=title=>html.split("<section>").find(s=>s.includes(title))||"";
  const waiting=section("Waiting submission"),settled=section("Settled submission"),minted=section("Minted submission"),split=section("Split submission");
  assert.match(waiting,/Pending: the referees have not both finished/);
  assert.match(waiting,/automatic check<\/dt><dd class=line>pending/);
  assert.match(waiting,/certificate<\/dt><dd class=line>None owed/);
  assert.match(waiting,new RegExp("/missions/"+encodeURIComponent(missionId)));
  assert.match(waiting,/milestone=m1/);
  assert.match(waiting,/waiting-rev/,"the current revision is shown");
  assert.match(settled,/Settled: accept/);
  assert.match(settled,/certificate<\/dt><dd class=line>Owed\./);
  assert.match(settled,/href="\/my-certificates">Claim your certificate/);
  assert.match(minted,/certificate<\/dt><dd class=line>Minted/);
  assert.ok(minted.includes('href="https://base-sepolia.blockscout.com/tx/0x'+"ab".repeat(32)+'"'),"the transaction link");
  assert.match(split,/Split between the two referees. A senior reviewer is appointed/);
  assert.ok(!html.includes("Somebody else"),"another researcher's submissions do not appear");
  assert.ok((await (await get("/contribute")).text()).includes('href="/account"'),"the account navigation links the page");
  const mine=(await (await call(env,(await (async()=>{const c=await register_client(env);const code=new URL((await approve(env,c)).response.headers.get("location")).searchParams.get("code");return (await (await exchange(env,c,{grant_type:"authorization_code",code,redirect_uri:redirect,code_verifier:verifier,resource:origin+"/mcp"})).json()).access_token;})()),{method:"tools/call",params:{name:"my_work",arguments:{}}})).json()).result.structuredContent.submissions;
  assert.deepEqual(mine.map(s=>[s.id,s.certificate.state,s.referees.state]).sort(),[["minted","minted","settled"],["settled","owed","settled"],["split","none","split"],["waiting","none","pending"]],"my_work reads the same rows");
});
