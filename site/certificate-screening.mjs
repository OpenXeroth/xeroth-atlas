import {logMail} from "./admin.mjs";
import territoryPolicy from "./certificate-territory-policy.json" with {type:"json"};
import { screenName, screenWallet } from "./finance/screening.mjs";
import { canonical, first, insist, sql } from "./record.mjs";

function territory(policy, residence, region, network, networkRegion) {
  if (!policy || !Array.isArray(policy.countries) || !Array.isArray(policy.subdivisions) ||
      !policy.countries.every(c=>typeof c==="string" && /^[A-Z]{2}$/.test(c)) ||
      !policy.subdivisions.every(c=>typeof c==="string" && /^[A-Z]{2}-[A-Z0-9-]{1,9}$/.test(c)) ||
      typeof policy.version!=="string" || !policy.version) return "policy_unavailable";
  if (!residence || !network) return "location_unknown";
  for(const [country,area] of [[residence,region],[network,networkRegion]]) {
    if(policy.countries.includes(country)) return "territory_hold";
    const subdivisions=policy.subdivisions.filter(code=>code.startsWith(country+"-"));
    if(subdivisions.length && !area) return "location_unknown";
    if(subdivisions.includes(country+"-"+area) || subdivisions.includes(area)) return "territory_hold";
  }
  return "clear";
}

/// A match on the full name or first and last names holds the claim unless every listed date of birth differs.
export async function screenCertificate(env,row,{name=screenName,wallet=screenWallet,policy=territoryPolicy,now=Date.now()}={}) {
  if(env.ownerRehearsalScreening===true && env.CERTIFICATE_CHAIN_ID==="84532" && env.STRIPE_IDENTITY_MODE==="test" && env.PREVIEW_KEY){
    const clear=row.legal_name==="Atlas Test Contributor";
    return {clear,result:{checked_at:new Date(now).toISOString(),mode:"owner_simulation",policy:"owner-test-only",
      territory:"simulated",name:clear?"simulated_clear":"simulated_hold",wallet:"simulated"}};
  }
  const result={checked_at:new Date(now).toISOString(),policy:policy?.version || null,
    territory:territory(policy,row.residence,row.region,row.network_country,row.network_region),
    name:"unavailable",wallet:"unavailable"};
  try {
    const match=await name(env,row.legal_name,row.date_of_birth);
    if (["possible-match","clear"].includes(match.result) && match.list && match.listGenerated) {
      result.name=match.result;
      result.name_list=match.list;
      result.name_list_generated=match.listGenerated;
      result.name_matches=match.matches??[];
      result.name_cleared_by_birth_date=match.cleared_by_birth_date??[];
    }
  } catch {}
  try {
    const match=await wallet(env,row.wallet);
    if (["possible-match","clear"].includes(match.result) && match.list && match.listGenerated) {
      result.wallet=match.result;
      result.wallet_list=match.list;
      result.wallet_list_generated=match.listGenerated;
      result.wallet_match=match.match??null;
    }
  } catch {}
  return {result,clear:result.territory==="clear" && result.name==="clear" && result.wallet==="clear"};
}

const held=result=>result.territory==="territory_hold" || result.name==="possible-match" || result.wallet==="possible-match";
const missing=result=>[result.name==="unavailable" && "UK Sanctions List (name screening)",
  result.wallet==="unavailable" && "OFAC digital currency address list (wallet screening)"].filter(Boolean);
const line=value=>String(value ?? "none").replace(/[\r\n]+/g," ");

/// Emails the operator what an OFSI report needs, or, when `waiting` is set, which screening list Atlas is missing.
export async function notifyOperator(env,row,result,send=sendEmail,waiting=false) {
  const lists=missing(result);
  const lines=[waiting ? "A certificate claim cannot be screened because a sanctions list is unavailable: "+lists.join("; ")+"."
    : "A certificate claim has been held by sanctions screening.","",
    "Claimant name: "+row.legal_name,"Date of birth: "+(row.date_of_birth||"not given"),
    "Declared country: "+row.residence+(row.region?" ("+row.region+")":""),
    "Network location: "+(row.network_country||"unknown")+(row.network_region?" ("+row.network_region+")":""),
    "Wallet: "+row.wallet,"Claim: "+row.id,"Screened at: "+result.checked_at,"",
    "Territory result: "+result.territory,"Name result: "+result.name,"Wallet result: "+result.wallet];
  for(const m of result.name_matches||[])
    lines.push("Matched UK Sanctions List entry: "+m.id+" "+m.name+", dates of birth "+(m.dates_of_birth.join(", ")||"none listed"));
  if(result.wallet_match)
    lines.push("Matched OFAC entry: "+result.wallet_match.id+" "+result.wallet_match.name+", "+result.wallet_match.asset+" address");
  await send(env,(waiting ? "Screening list missing for certificate claim: " : "Held certificate claim: ")+line(row.legal_name),lines.map(line).join("\r\n"));
}

async function sendEmail(env,subject,body) {
  const to=env.CERTIFICATE_OPERATOR_EMAIL,from=env.CERTIFICATE_EMAIL_FROM;
  if(!env.CLAIM_EMAIL || !to || !from) throw Error("Operator email is not configured");
  const {EmailMessage}=await import("cloudflare:email");
  const raw=["From: "+from,"To: "+to,"Subject: "+subject,"Message-ID: <"+crypto.randomUUID()+"@"+from.split("@")[1]+">",
    "Date: "+new Date().toUTCString(),"MIME-Version: 1.0","Content-Type: text/plain; charset=utf-8","",body].join("\r\n");
  await env.CLAIM_EMAIL.send(new EmailMessage(from,to,raw));
  await logMail(env,from,to,subject,body);
}

export async function recheckClaim(env,id,{send}={}) {
  const row=await first(env,"SELECT * FROM certificate_claims WHERE id=?",id);
  insist(row && ["awaiting_screening","ready_to_mint"].includes(row.status) && row.deadline>Date.now()/1000,"No current signed claim",409);
  const {result,clear}=await screenCertificate(env,row);
  if(held(result)) {
    const before=await first(env,"SELECT receipt FROM certificate_screenings WHERE claim=? ORDER BY seq DESC LIMIT 1",row.id);
    const told=before && JSON.parse(before.receipt).operator_notified===true;
    if(!told) try {await notifyOperator(env,row,result,send);result.operator_notified=true;} catch {result.operator_notified=false;}
    else result.operator_notified=true;
  }
  const lists=missing(result);
  if(lists.length) {
    const earlier=await sql(env,"SELECT receipt FROM certificate_screenings WHERE claim=?",row.id).all();
    if(earlier.results.some(r=>JSON.parse(r.receipt).missing_list_notified===true)) result.missing_list_notified=true;
    else try {await notifyOperator(env,row,result,send,true);result.missing_list_notified=true;} catch {result.missing_list_notified=false;}
  }
  const status=clear ? "ready_to_mint" : "awaiting_screening";
  const note=canonical(result);
  const updates=await env.DB.batch([
    sql(env,`INSERT INTO certificate_screenings(claim,receipt) SELECT id,? FROM certificate_claims
      WHERE id=? AND status IN ('awaiting_screening','ready_to_mint') AND deadline>unixepoch()`,note,row.id),
    sql(env,`UPDATE certificate_claims SET status=? WHERE id=? AND status IN ('awaiting_screening','ready_to_mint')
      AND deadline>unixepoch()`,status,row.id),
    sql(env,"SELECT status,deadline FROM certificate_claims WHERE id=?",row.id),
  ]);
  const saved=updates[2].results[0];
  insist(saved && saved.deadline>Date.now()/1000,"Claim expired",409);
  return {id:row.id,status:saved.status};
}
