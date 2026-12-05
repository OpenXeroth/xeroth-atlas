import { screenName } from "./finance/screening.mjs";
import { canonical, first, insist, sha, sql } from "./record.mjs";

function territory(policy, residence, region, network, networkRegion, now) {
  if (!policy || !Array.isArray(policy.countries) || !Array.isArray(policy.subdivisions) ||
      !policy.countries.every(c=>typeof c==="string" && /^[A-Z]{2}$/.test(c)) ||
      !policy.subdivisions.every(c=>typeof c==="string" && /^[A-Z]{2}-[A-Z0-9-]{1,9}$/.test(c)) ||
      typeof policy.version!=="string" || !policy.version || !(Date.parse(policy.valid_until)>now)) return "policy_unavailable";
  if (!residence || !network) return "location_unknown";
  for(const [country,area] of [[residence,region],[network,networkRegion]]) {
    if(policy.countries.includes(country)) return "territory_hold";
    const subdivisions=policy.subdivisions.filter(code=>code.startsWith(country+"-"));
    if(subdivisions.length && !area) return "location_unknown";
    if(subdivisions.includes(country+"-"+area) || subdivisions.includes(area)) return "territory_hold";
  }
  return "clear";
}

export async function screenCertificate(env,row,{name=screenName,request=fetch,now=Date.now()}={}) {
  if(env.ownerRehearsalScreening===true && env.CERTIFICATE_CHAIN_ID==="84532" && env.STRIPE_IDENTITY_MODE==="test" && env.PREVIEW_KEY){
    const clear=row.legal_name==="Atlas Test Contributor";
    return {clear,result:{checked_at:new Date(now).toISOString(),mode:"owner_simulation",policy:"owner-test-only",
      territory:"simulated",name:clear?"simulated_clear":"simulated_hold",wallet:"simulated"}};
  }
  let policy=null;
  try {policy=JSON.parse(env.CERTIFICATE_TERRITORY_POLICY);} catch {}
  const result={checked_at:new Date(now).toISOString(),policy:policy?.version || null,
    territory:territory(policy,row.residence,row.region,row.network_country,row.network_region,now),
    name:"unavailable",wallet:"unavailable"};
  try {
    const match=await name(env,row.legal_name);
    if (["possible-match","clear"].includes(match.result) && match.list && match.listGenerated) {
      result.name=match.result;
      result.name_list=match.list;
      result.name_list_generated=match.listGenerated;
    }
  } catch {}
  if(env.CHAINALYSIS_SANCTIONS_KEY) {
    try {
      const res=await request("https://public.chainalysis.com/api/v1/address/"+row.wallet,{
        redirect:"manual",headers:{accept:"application/json","X-API-Key":env.CHAINALYSIS_SANCTIONS_KEY},
        signal:AbortSignal.timeout(8000)});
      if(res.ok && res.headers.get("content-type")?.includes("application/json")) {
        const body=await res.json();
        if(Array.isArray(body.identifications)) {
          result.wallet=body.identifications.length ? "possible-match" : "clear";
          result.wallet_response_sha256=await sha(canonical(body));
        }
      }
    } catch {}
  }
  return {result,clear:result.territory==="clear" && result.name==="clear" && result.wallet==="clear"};
}

export async function recheckClaim(env,id) {
  const row=await first(env,"SELECT * FROM certificate_claims WHERE id=?",id);
  insist(row && ["awaiting_screening","ready_to_mint"].includes(row.status) && row.deadline>Date.now()/1000,"No current signed claim",409);
  const {result,clear}=await screenCertificate(env,row);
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
