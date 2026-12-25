// An identity check that needs no institution and no meeting. The applicant puts a code that Atlas gives them on two public
// accounts of their own, a GitHub account and an ORCID record, each opened at least a year ago. A program reads both. It shows
// that one person has held the two for that long. An administrator then says whether they belong to the same person and
// whether that person already has a referee account.
import {publicGitHub} from "./public-github.mjs";
import {all,canonical,first,insist,sha,sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS referee_public_accounts(application TEXT PRIMARY KEY REFERENCES referee_applications(id),
  github TEXT NOT NULL,orcid TEXT NOT NULL,found TEXT,checked TEXT)`;
export const accountMethod="two public accounts";
export const oldEnough=365;
const day=864e5;
export const prepareAccounts=env=>sql(env,table).run();
export const codeFor=async id=>"atlas-"+(await sha(canonical(["public accounts",id]))).slice(0,16);

// The last character of an ORCID iD is a check digit (ISO 7064, 11-2).
function realOrcid(id){
  const digits=id.replaceAll("-","");
  let total=0;
  for(const d of digits.slice(0,15))total=(total+Number(d))*2;
  const last=(12-total%11)%11;
  return digits[15]===(last===10?"X":String(last));
}
export function accounts(d){
  const github=/^(?:https:\/\/github\.com\/)?@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/?$/.exec(String(d.get("github")||"").trim())?.[1];
  const orcid=/^(?:https:\/\/orcid\.org\/)?(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\/?$/.exec(String(d.get("orcid")||"").trim())?.[1];
  insist(github,"Give your GitHub username");
  insist(orcid && realOrcid(orcid),"Give your ORCID iD, such as 0000-0002-1825-0097");
  return {github:github.toLowerCase(),orcid};
}
export async function keepAccounts(env,id,{github,orcid}){
  await prepareAccounts(env);
  await sql(env,"INSERT INTO referee_public_accounts(application,github,orcid) VALUES(?,?,?)",id,github,orcid).run();
}

async function onGitHub(env,login,code){
  const u=await publicGitHub(env,"/users/"+login);
  insist(u.type==="User" && u.login?.toLowerCase()===login,"Choose a personal GitHub account");
  return {name:u.name||u.login,opened:u.created_at.slice(0,10),code:String(u.bio||"").includes(code),holds:u.public_repos+" public repositories, "+u.followers+" followers"};
}
async function onOrcid(orcid,code){
  const r=await fetch("https://pub.orcid.org/v3.0/"+orcid+"/record",{headers:{accept:"application/json","user-agent":"Xeroth Atlas (https://atlas.xeroth.ai)"},redirect:"manual",signal:AbortSignal.timeout(15000)});
  insist(r.ok,r.status===404?"ORCID has no public record with this iD":"ORCID did not answer. Try again in a few minutes.",r.status===404?422:503);
  const d=await r.json(),name=d.person?.name,written=[d.person?.biography?.content,...(d.person?.keywords?.keyword||[]).map(k=>k.content)].join(" ");
  insist(d.history?.claimed && !d.history["deactivation-date"],"This ORCID record is not in use by its owner");
  const works=d["activities-summary"]?.works?.group?.length||0;
  return {name:[name?.["given-names"]?.value,name?.["family-name"]?.value].filter(Boolean).join(" ")||"no public name",opened:new Date(d.history["submission-date"].value).toISOString().slice(0,10),code:written.includes(code),holds:works+" works listed"};
}
// What the two services say. The answer is kept only when both hold the code and are old enough.
export async function checkAccounts(env,id){
  const row=await accountsOf(env,id);
  insist(row,"This application names no public accounts",409);
  const code=await codeFor(id),found={github:await onGitHub(env,row.github,code),orcid:await onOrcid(row.orcid,code)};
  const wrong=[];
  for(const [key,label,place] of [["github","GitHub","bio"],["orcid","ORCID","biography or keywords, visible to everyone"]]){
    if(!found[key].code)wrong.push("The code is not in your "+label+" "+place+".");
    if(Date.now()-Date.parse(found[key].opened)<oldEnough*day)wrong.push("Your "+label+" account was opened on "+found[key].opened+". It has to be a year old. Until then, choose the check through a profile.");
  }
  insist(!wrong.length,wrong.join(" "),409);
  await sql(env,"UPDATE referee_public_accounts SET found=?,checked=? WHERE application=?",canonical(found),new Date().toISOString(),id).run();
}
export async function accountsOf(env,id){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='referee_public_accounts'"))return null;
  const row=await first(env,"SELECT * FROM referee_public_accounts WHERE application=?",id);
  return row && {...row,found:row.found && JSON.parse(row.found)};
}
// Nobody becomes a referee twice through the same account.
export async function alreadyUsed(env,{github,orcid},id){
  return (await all(env,`SELECT a.applicant FROM referee_public_accounts p JOIN referee_applications a ON a.id=p.application
    WHERE a.decision='verified' AND p.application<>? AND (p.github=? OR p.orcid=?)`,id,github,orcid)).length>0;
}
