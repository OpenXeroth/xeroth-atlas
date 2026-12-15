import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {register} from "node:module";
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
  db.exec("CREATE TABLE desk_accounts(id PRIMARY KEY,credit,role,key_hash,disabled DEFAULT 0); INSERT INTO desk_accounts VALUES('a','Alice Researcher','contributor','k',0)");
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
async function signedIn(env,age=0){
  const token="c".repeat(64);
  env.db.exec("INSERT OR IGNORE INTO account_passkeys VALUES('pk','a','atlas.example','phone','key',0,0,NULL)");
  env.db.prepare("DELETE FROM passkey_sessions").run();
  env.db.prepare("INSERT INTO passkey_sessions VALUES(?,'pk',unixepoch()-?,unixepoch()+8000)").run(await sha(token),age);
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
async function approve(env,client,{age=0,licence="yes",decision="approve"}={}){
  const cookie=await signedIn(env,age);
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
