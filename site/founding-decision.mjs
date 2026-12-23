// One scheduled migration. No request handler or application form can grant
// an exception. The private selector is committed by this release, so a new
// object, owner or application cannot be substituted later.
import {all,first,sha,sql} from "./record.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {reviewEligibility,waiverMethod} from "./referee-eligibility.mjs";

export const pin="b9f83d0ee41fb4ae83912dde428d2ae40f54860479da6856bf668fb9ba0fedb2";
const prefix="referee-qualification/founding-20261222.";
const cutoff="2026-12-22T12:13:00.000Z";
const reason="The owner authorised this single existing founding application on 22 December 2026. No independent identity check. Private exam and conflict rules unchanged. Decision "+pin;

export async function applyFoundingDecision(env) {
  if (env.NATIVE_ORIGIN!=="https://atlas.xeroth.ai" || env.NATIVE_STATE!=="active" ||
      env.PREVIEW_KEY || reviewMode(env)!=="human" || Date.now()>=Date.parse("2026-12-22T14:00:00Z")) return;
  const request=await env.STAGING.get(prefix+"policy.json");
  if (!request) return;
  const {salt,owner,researcher,profile}=await request.json();
  if (await sha(JSON.stringify({salt,owner,researcher,profile}))!==pin) return;
  const result=await resolveApplication(env,{salt,owner,researcher,profile});
  // Only the outcome goes into private staging. Never export the code or address.
  await env.STAGING.put(prefix+"receipt.json",JSON.stringify({result,pin}),
    {httpMetadata:{contentType:"application/json"},onlyIf:{etagDoesNotMatch:"*"}});
}

// Called only after authenticating the immutable selector above.
export async function resolveApplication(env,policy) {
  const digest=value=>sha(policy.salt+"\n"+value);
  const admins=String(env.ADMIN_ACCOUNTS||"").split(",").map(x=>x.trim()).filter(Boolean);
  if(admins.length!==1 || await digest(admins[0])!==policy.owner) return "administrator mismatch";
  const exists=await first(env,"SELECT 1 FROM sqlite_master WHERE name='referee_applications' AND type='table'");
  if (!exists) return "no application";
  const rows=await all(env,`SELECT r.id,r.applicant,r.profile,r.method,r.decided,lower(e.email) AS email
    FROM referee_applications r JOIN desk_accounts a ON a.id=r.applicant
    LEFT JOIN account_email_identities e ON e.owner=a.id
    WHERE r.decision IS NULL AND r.verifier IS NULL AND r.requested<?
      AND a.role IN ('contributor','reviewer') AND a.disabled=0 AND a.id<>?`,
    cutoff,env.MISSION_READER_ACCOUNT||"");
  const matches=[];
  for (const row of rows) {
    if(row.applicant!==admins[0] && (!row.email || await digest(row.email)!==policy.researcher)) continue;
    if(await digest(row.profile.toLowerCase().replace("https://linkedin.com/","https://www.linkedin.com/"))===policy.profile)
      matches.push(row);
  }
  if(matches.length!==1) return matches.length ? "ambiguous" : "no matching pending application";
  const r=matches[0], now=new Date().toISOString();
  if(!r.decided) {
    await env.DB.batch([
      sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS sole_founding_waiver ON referee_applications(method) WHERE method='${waiverMethod}'`),
      sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS cleared_profile ON referee_applications(profile) WHERE decision='verified' OR method='${waiverMethod}'`),
      sql(env,`UPDATE OR IGNORE referee_applications SET method=?,reason=?,decided=?
        WHERE id=? AND applicant=? AND profile=? AND requested<? AND decision IS NULL
          AND method IS NULL AND verifier IS NULL AND decided IS NULL
          AND EXISTS(SELECT 1 FROM desk_accounts WHERE id=? AND disabled=0 AND role IN ('contributor','reviewer'))
          AND (applicant=? OR EXISTS(SELECT 1 FROM account_email_identities WHERE owner=? AND lower(email)=?))
          AND NOT EXISTS(SELECT 1 FROM referee_identity WHERE account=? AND mode='human' AND verified_at IS NOT NULL)
          AND NOT EXISTS(SELECT 1 FROM reviewer_fields WHERE reviewer=? AND mode='human')`,
        waiverMethod,reason,now,r.id,r.applicant,r.profile,cutoff,r.applicant,admins[0],r.applicant,r.email,r.applicant,r.applicant)
    ]);
  }
  const approved=await first(env,`SELECT 1 FROM referee_applications r
    JOIN ${reviewEligibility("human")} i ON i.account=r.applicant AND i.waived=1
    WHERE r.id=? AND r.applicant=? AND r.method=? AND r.reason=?`,r.id,r.applicant,waiverMethod,reason);
  return approved ? (r.applicant===admins[0] ? "waived for administrator" : "waived for researcher account") : "not applied";
}
