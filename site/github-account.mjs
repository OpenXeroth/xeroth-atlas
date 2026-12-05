import {canonical,enc,first,insist,sha,sql} from "./record.mjs";

const namespace="atlas-github-account-v1";
const decode=new TextDecoder("utf-8",{fatal:true});
const invalid=()=>insist(false,"Supply an OpenSSH Ed25519 signature of this challenge",422);
const base64=bytes=>btoa(String.fromCharCode(...bytes));
function reader(bytes){
  let offset=0;
  function take(size){
    if(offset+size>bytes.length)invalid();
    const value=bytes.subarray(offset,offset+size);offset+=size;return value;
  }
  const integer=()=>new DataView(take(4).slice().buffer).getUint32(0);
  const field=()=>take(integer());
  return {take,integer,field,text:()=>decode.decode(field()),end:()=>{if(offset!==bytes.length)invalid();}};
}
function sshString(bytes){
  const size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,bytes.length);
  return [size,bytes];
}
export async function verifyGitHubSignature(armor,message){
  const body=typeof armor==="string" && armor.length<=4096 && /^-----BEGIN SSH SIGNATURE-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END SSH SIGNATURE-----$/.exec(armor.trim());
  if(!body)invalid();
  try{
    const r=reader(Uint8Array.from(atob(body[1].replace(/\s/g,"")),c=>c.charCodeAt(0)));
    if(decode.decode(r.take(6))!=="SSHSIG" || r.integer()!==1)invalid();
    const blob=r.field(),key=reader(blob);
    if(key.text()!=="ssh-ed25519")invalid();
    const pub=key.field();key.end();
    if(pub.length!==32 || r.text()!==namespace || r.field().length!==0)invalid();
    const hash=r.text();if(hash!=="sha512" && hash!=="sha256")invalid();
    const sig=reader(r.field());r.end();
    if(sig.text()!=="ssh-ed25519")invalid();
    const signature=sig.field();sig.end();
    const digest=new Uint8Array(await crypto.subtle.digest(hash==="sha512"?"SHA-512":"SHA-256",enc.encode(message)));
    const signed=new Blob([enc.encode("SSHSIG"),...sshString(enc.encode(namespace)),...sshString(new Uint8Array()),...sshString(enc.encode(hash)),...sshString(digest)]);
    const pk=await crypto.subtle.importKey("raw",pub,"Ed25519",false,["verify"]);
    if(!await crypto.subtle.verify("Ed25519",pk,signature,await signed.arrayBuffer()))invalid();
    return "ssh-ed25519 "+base64(blob);
  }catch{invalid();}
}
async function prepare(env){
  await sql(env,`CREATE TABLE IF NOT EXISTS github_accounts(owner TEXT PRIMARY KEY REFERENCES desk_accounts(id),
    github_id INTEGER NOT NULL UNIQUE,login TEXT NOT NULL,key_sha256 TEXT NOT NULL,linked_at TEXT NOT NULL)`).run();
  await sql(env,`CREATE TABLE IF NOT EXISTS github_link_challenges(owner TEXT PRIMARY KEY REFERENCES desk_accounts(id),
    github_id INTEGER NOT NULL,login TEXT NOT NULL,message TEXT NOT NULL,expires INTEGER NOT NULL)`).run();
}
async function github(path){
  const r=await fetch("https://api.github.com"+path,{headers:{"accept":"application/vnd.github+json","user-agent":"Xeroth Atlas contributor desk"},redirect:"manual",signal:AbortSignal.timeout(10000)});
  insist(r.ok,r.status===404?"GitHub account not found":"GitHub could not verify this account. Try again later.",r.status===404?422:503);
  return r.json();
}
function personal(a){insist(a?.id && !a.agentTarget,"Sign in with your personal Atlas account",403);}
export async function linkedGitHub(env,a){
  personal(a);await prepare(env);
  const linked=await first(env,"SELECT github_id,login,linked_at FROM github_accounts WHERE owner=?",a.id);
  const challenge=linked?null:await first(env,"SELECT login,message,expires FROM github_link_challenges WHERE owner=? AND expires>unixepoch()",a.id);
  return {linked,challenge};
}
export async function beginGitHub(env,a,d){
  personal(a);await prepare(env);
  insist(typeof d.login==="string" && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(d.login),"Enter your GitHub username");
  const u=await github("/users/"+d.login);
  insist(Number.isSafeInteger(u.id) && u.id>0 && u.type==="User" && u.login.toLowerCase()===d.login.toLowerCase(),"Choose a personal GitHub account");
  const exists=await first(env,"SELECT owner FROM github_accounts WHERE github_id=? OR owner=?",u.id,a.id);
  insist(!exists,"This Atlas or GitHub account is already linked",409);
  const message=canonical({purpose:namespace,atlas_origin:env.NATIVE_ORIGIN,atlas_account:a.id,github_id:u.id,login:u.login,nonce:crypto.randomUUID()})+"\n";
  await sql(env,`INSERT INTO github_link_challenges VALUES(?,?,?,?,unixepoch()+900) ON CONFLICT(owner) DO UPDATE SET
    github_id=excluded.github_id,login=excluded.login,message=excluded.message,expires=excluded.expires`,a.id,u.id,u.login,message).run();
  return linkedGitHub(env,a);
}
async function registered(login,key){
  for(const kind of ["ssh_signing_keys","keys"]){
    for(let page=1;;page++){
      const keys=await github("/users/"+login+"/"+kind+"?per_page=100&page="+page);
      if(keys.some(x=>x.key?.trim().split(/\s+/).slice(0,2).join(" ")===key))return true;
      if(keys.length<100)break;
    }
  }
  return false;
}
export async function finishGitHub(env,a,d){
  personal(a);await prepare(env);
  const row=await first(env,"SELECT * FROM github_link_challenges WHERE owner=? AND expires>unixepoch()",a.id);
  insist(row,"Request a fresh GitHub linking challenge",409);
  const key=await verifyGitHubSignature(d.signature,row.message);
  insist(await registered(row.login,key),"This public key is not registered to the selected GitHub account",403);
  const user=await github("/users/"+row.login);
  insist(user.id===row.github_id,"The GitHub account changed during verification",409);
  const digest=await sha(key);
  await env.DB.batch([sql(env,`INSERT OR IGNORE INTO github_accounts SELECT owner,github_id,login,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
      FROM github_link_challenges WHERE owner=? AND message=? AND expires>unixepoch()`,digest,a.id,row.message),
    sql(env,"DELETE FROM github_link_challenges WHERE owner=? AND message=?",a.id,row.message)]);
  const state=await linkedGitHub(env,a);insist(state.linked?.github_id===row.github_id,"An account was linked or the challenge expired",409);
  return state;
}
