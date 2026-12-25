import {reviewEligibility,waiverMethod,waiverNote} from "./referee-eligibility.mjs";
import {all,first,insist,sql,words} from "./record.mjs";
import {esc,hidden,link,page} from "./views.mjs";
import {reviewPublicity} from "./information.mjs";
import {broadFields} from "./referee-fields.mjs";
import {prepareCertificates,reviewMode} from "./contribution-certificates.mjs";
import {accountMethod,accounts,accountsOf,alreadyUsed,checkAccounts,codeFor,keepAccounts,prepareAccounts} from "./public-accounts.mjs";

const route = "/review-desk/identity";
const privateHeaders = {"cache-control":"private,no-store"};
const form = (body, label) => '<form method=post action="'+route+'">'+body+"<button>"+label+"</button></form>";
const canVerify = (env,a) => a.role==="editor" ||
  String(env.ADMIN_ACCOUNTS || "").split(",").map(x=>x.trim()).includes(a.id);
const eligible = a => ["contributor","reviewer"].includes(a.role);

export function introduction() {
  return '<h1>Become an Atlas referee</h1><p class=lead>Check a researcher’s evidence against the original sources. You can still contribute your own work.</p>'+
    '<ol><li>Sign in and show who you are, for free. Two public accounts of your own are enough, a GitHub account and an ORCID record that are at least a year old. You can also name a public professional profile, and an independent editor checks it with you. The founding administrator has a single documented exception to the identity step. Everyone takes the same field assessment.</li>'+
    '<li>Pass a private assessment in your field. You need at least 9 correct verdicts out of 10. Your AI assistant can do all ten. Keep the items private and take responsibility for the answers.</li>'+
    '<li>Return here for assignments. You can start as soon as you qualify. Atlas draws eligible referees as they become available. Neither can be the author. Decline conflicts before reviewing. Each submission needs two reports. When no second referee is available, two separate chats with your assistants can write both, and you take responsibility for them. Reports stay sealed until both are in. If they disagree, the author is asked to correct the work or answer the objection.</li></ol>'+
    '<p>'+esc(reviewPublicity)+'</p>'+
    '<p>Fields available for assessment include '+broadFields.map(esc).join(", ")+'. No payment, wallet or certificate is required. Certificate issuance is off.</p>'+
    '<p>There is no guaranteed waiting time. An editor handles delays and disputes. The first review stays sealed until the second verdict arrives.</p>'+
    '<p>'+link("/privacy","How Atlas handles your information")+'</p>';
}
async function prepare(env) {
  await prepareCertificates(env);
  await env.DB.batch([
    sql(env,"CREATE UNIQUE INDEX IF NOT EXISTS one_application ON referee_applications(applicant) WHERE decision IS NULL OR decision='verified'"),
    sql(env,"CREATE UNIQUE INDEX IF NOT EXISTS one_verified_profile ON referee_applications(profile) WHERE decision='verified'")]);
  await prepareAccounts(env);
}
export async function enrolment(env,a) {
  if (reviewMode(env)!=="human") return link(route,"Referee identity verification")+" · "+link("/review-desk/qualification","Qualify as a referee");
  await prepare(env);
  const row=await first(env,"SELECT decision,method,decided FROM referee_applications WHERE applicant=? ORDER BY rowid DESC LIMIT 1",a.id);
  const fields=await all(env,"SELECT field FROM reviewer_fields WHERE reviewer=? AND mode='human' ORDER BY field",a.id);
  const waived=row?.method===waiverMethod && row.decided;
  const verified=row?.decision==="verified";
  return (eligible(a) ? '<section><h2>Your referee status</h2><p>'+
    (waived ? (fields.length ? "Founding identity waiver recorded." : waiverNote) : verified ? "Identity verified." : row && !row.decision ? "Identity check pending." : "Identity check needed.")+
    (fields.length ? " Appointed in "+fields.map(f=>esc(f.field)).join(", ")+"." : "")+'</p><p>'+
    (fields.length ? "You can review now, even before a second referee qualifies. When no second referee is available, "+link("/review-desk/assistants","two chats with your assistants")+" can write both reports. "+link("/assistants","Connect one with review permission")+" and ask it to review. You remain responsible for its work.</p><p>" : "")+
    (verified || waived ? link("/review-desk/qualification","Choose a field or resume assessment") :
      link(route,row && !row.decision ? "View your verification code" : "Apply for free identity verification"))+'</p></section>' : "")+
    (canVerify(env,a) ? "<p>"+link(route,"Review identity requests")+"</p>" : "");
}

// The program has compared the code. What is left is a judgement about two public pages.
function accountCheck(r,named){
  const line=(label,address,f)=>"<li>"+link(address,label)+(f?" · "+esc(f.name)+" · opened "+esc(f.opened)+" · "+esc(f.holds):"")+"</li>";
  return "<h3>"+esc(r.credit)+"</h3><p>Two public accounts · "+esc(r.requested)+(named.checked?" · the code was on both on "+esc(named.checked.slice(0,10)):" · the code has not been found on both yet")+"</p><ul>"+
    line("GitHub "+named.github,"https://github.com/"+named.github,named.found?.github)+line("ORCID "+named.orcid,"https://orcid.org/"+named.orcid,named.found?.orcid)+"</ul>"+
    form(hidden("expected",r.profile)+hidden("code",r.id)+hidden("method",accountMethod)+
      '<label>Say why the two belong to one person who has no other referee account. The applicant sees a refusal. Exclude private details.<textarea required minlength=20 maxlength=600 name=reason></textarea></label>'+
      '<label><input required type=checkbox name=independent value=yes> I am a different person, independent of this applicant, and have looked at both accounts.</label>'+
      '<label>Decision<select required name=decision><option value="">Choose</option><option value=declined>Decline</option>'+(named.checked?"<option value=verified>Verify</option>":"")+"</select></label>","Record decision");
}
export async function humanIdentity(req,env,a) {
  insist(a && !a.agentKey && (eligible(a)||canVerify(env,a)) && a.role!=="mission_reader" &&
    !req.headers.has("authorization"),"Use your own browser account",403);
  insist(reviewMode(env)==="human","Human verification unavailable",403);
  insist(["GET","POST"].includes(req.method),"Use GET or POST",405);
  await prepare(env);
  if(req.method==="POST") {
    insist(req.headers.get("origin")===env.NATIVE_ORIGIN,"Unrecognised form origin",403);
    const body=await req.text();
    insist(body.length<4096,"Application too large",413);
    const data=new URLSearchParams(body), now=new Date().toISOString();
    if(data.has("github")) {
      insist(eligible(a) && data.get("declare")==="yes","Confirm this is your only referee account",403);
      const named=accounts(data),id=crypto.randomUUID();
      insist(!await alreadyUsed(env,named,id),"One of these accounts already belongs to a referee",409);
      const inserted=await sql(env,"INSERT OR IGNORE INTO referee_applications(id,applicant,profile,requested) VALUES(?,?,?,?)",
        id,a.id,"https://orcid.org/"+named.orcid,now).run();
      insist(inserted.meta.changes,"Application already pending or complete",409);
      await keepAccounts(env,id,named);
    } else if(data.has("check")) {
      const row=await first(env,"SELECT id FROM referee_applications WHERE id=? AND applicant=? AND decision IS NULL AND decided IS NULL",data.get("check"),a.id);
      insist(row,"No open application of yours",409);
      if(env.INTAKE_LIMIT)insist((await env.INTAKE_LIMIT.limit({key:"accounts:"+a.id})).success,"Too many checks. Try again in a minute.",429);
      await checkAccounts(env,row.id);
    } else if(data.has("profile")) {
      insist(eligible(a) && data.get("declare")==="yes","Confirm this is your only referee account",403);
      let profile;
      try { profile=new URL(data.get("profile")); } catch {}
      insist(profile?.protocol==="https:" && !profile.username && !profile.password && !profile.search &&
        !profile.hash && profile.pathname!=="/" && profile.href.length<=500,"Use a public HTTPS profile without query parameters");
      const inserted=await sql(env,"INSERT OR IGNORE INTO referee_applications(id,applicant,profile,requested) VALUES(?,?,?,?)",
        crypto.randomUUID(),a.id,profile.href.replace(/\/$/,""),now).run();
      insist(inserted.meta.changes,"Application already pending or complete",409);
    } else if(data.has("cancel")) {
      await sql(env,"UPDATE referee_applications SET decision='cancelled',decided=? WHERE id=? AND applicant=? AND decision IS NULL AND decided IS NULL",now,data.get("cancel"),a.id).run();
    } else {
      insist(canVerify(env,a) && data.get("independent")==="yes","Independent verifier required",403);
      const method=data.get("method"), decision=data.get("decision"), id=data.get("code")?.trim(),named=await accountsOf(env,id||"");
      insist((named ? [accountMethod] : ["live meeting","institutional contact"]).includes(method) && ["verified","declined"].includes(decision),"Choose the verification method and decision");
      if(named && decision==="verified"){
        insist(named.found && Date.now()-Date.parse(named.checked)<30*864e5,"The program has not found the code on both accounts in the last 30 days",409);
        insist(!await alreadyUsed(env,named,id),"One of these accounts already belongs to a referee",409);
      }
      const reason=words(data.get("reason"),"Verification record",600);
      insist(reason.length>=20,"Document the independent check");
      // The applicant must show the code via a separately verified channel.
      const row=await first(env,`SELECT applicant FROM referee_applications
        WHERE id=? AND profile=? AND applicant<>? AND decision IS NULL AND decided IS NULL`,id||"",data.get("expected")||"",a.id);
      insist(row,"No matching independent application",409);
      const updates=[sql(env,`UPDATE referee_applications SET verifier=?,decision=?,method=?,reason=?,decided=?
        WHERE id=? AND decision IS NULL AND decided IS NULL AND applicant<>? AND EXISTS
        (SELECT 1 FROM desk_accounts WHERE id=applicant AND disabled=0 AND role IN ('contributor','reviewer'))`,
        a.id,decision,method,reason,now,id,a.id)];
      if(decision==="verified") updates.push(sql(env,`INSERT INTO referee_identity(account,mode,attempt,verified_at)
        SELECT applicant,'human',id,decided FROM referee_applications WHERE id=? AND decision='verified' AND verifier=? AND decided=?`,id,a.id,now));
      await env.DB.batch(updates);
      insist(await first(env,"SELECT 1 FROM referee_applications WHERE id=? AND verifier=? AND decided=? AND decision=?",id,a.id,now,decision),"Request already decided or account inactive",409);
    }
    return new Response(null,{status:303,headers:{...privateHeaders,location:route}});
  }
  let html="<h1>Free referee identity check</h1>";
  if(eligible(a)){
    const row=await first(env,"SELECT * FROM referee_applications WHERE applicant=? ORDER BY rowid DESC LIMIT 1",a.id);
    if(row?.method===waiverMethod && row.decided)html+="<p>"+waiverNote+" "+link("/review-desk/qualification","Take your field assessment")+"</p>";
    else if(row?.decision==="verified")html+="<p>Verified. "+link("/review-desk/qualification","Take your field assessment")+"</p>";
    else if(row && !row.decision && await accountsOf(env,row.id)){
      const named=await accountsOf(env,row.id),code=await codeFor(row.id);
      html+=named.checked ? "<p>The code was found on both accounts on "+esc(named.checked.slice(0,10))+". You can take it away. An administrator now confirms that the two belong to one person who has no other referee account.</p>" :
        "<p>Put this code in the bio of "+link("https://github.com/"+named.github,"your GitHub account")+" and in the biography of "+link("https://orcid.org/"+named.orcid,"your ORCID record")+", visible to everyone. Then ask Atlas to look.</p><pre>"+esc(code)+"</pre>"+form(hidden("check",row.id),"Look at both accounts");
      html+=form(hidden("cancel",row.id),"Cancel request");
    }
    else if(row && !row.decision) html+="<p>Waiting for an independent check of "+esc(row.profile)+". An editor or administrator will contact you through your public institution or meet you directly. Give them this code during the check only.</p><pre>"+esc(row.id)+"</pre>"+
      form(hidden("cancel",row.id),"Cancel request");
    else html+=(row?.decision==="declined"?"<p>Declined. "+esc(row.reason)+" You can apply again.</p>":"")+
      "<p>There are two ways, both free. Do not send ID documents, passwords or private contact details. Atlas keeps the accounts, the profile and the decision privately.</p><h2>With two public accounts of your own</h2>"+
      "<p>You need no institution and no meeting. The accounts have to be at least a year old. Atlas gives you a code to put on both, and a program looks for it.</p>"+
      form('<label>GitHub username<input required name=github maxlength=80></label><label>ORCID iD<input required name=orcid maxlength=60 placeholder="0000-0002-1825-0097"></label>'+
        '<label><input required name=declare type=checkbox value=yes> Both accounts belong to me. I have only one referee account and agree to keep reviews confidential and decline conflicts.</label>',"Get the code")+
      "<h2>With a public profile</h2><p>Use your university, employer or professional directory page with an independent way to reach you. An editor meets you or writes to you through it.</p>"+
      form('<label>Public profile URL<input required type=url name=profile maxlength=500 placeholder="https://university.example/people/your-name"></label>'+
        '<label><input required name=declare type=checkbox value=yes> This profile belongs to me. I have only one referee account and agree to keep reviews confidential and decline conflicts.</label>',"Request an independent check");
  }
  if(canVerify(env,a)){
    const active=await all(env,`SELECT f.field,count(DISTINCT f.reviewer) AS n
      FROM reviewer_fields f JOIN desk_accounts a ON a.id=f.reviewer AND a.disabled=0
      JOIN ${reviewEligibility("human")} i ON i.account=f.reviewer AND i.mode=f.mode
      WHERE f.mode='human' GROUP BY f.field`);
    html+="<h2>Field appointments</h2><p>Conflicts, holds and prior work can reduce the eligible pool for each draw. A split between two separately appointed referees requires a senior reviewer.</p><ul>"+
      broadFields.map(f=>"<li>"+esc(f)+" · "+(active.find(x=>x.field===f)?.n||0)+" appointed</li>").join("")+"</ul>";
    const pending=await all(env,`SELECT a.id,a.profile,a.requested,d.credit FROM referee_applications a JOIN desk_accounts d ON d.id=a.applicant
      WHERE a.decision IS NULL AND a.decided IS NULL AND a.applicant<>? AND d.disabled=0 ORDER BY a.rowid LIMIT 50`,a.id);
    html+="<h2>Independent checks</h2><p>Verify the institution and identity independently. Use a directory contact you find yourself or a live meeting with a known person. Match the code, check for duplicate identities and decline conflicts. Never ask for a password or ID upload.</p>"+
      ((await Promise.all(pending.map(async r=>({r,named:await accountsOf(env,r.id)})))).map(({r,named})=>named ? accountCheck(r,named) : "<h3>"+esc(r.credit)+"</h3><p>"+esc(r.profile)+" · "+esc(r.requested)+"</p>"+
        form(hidden("expected",r.profile)+'<label>Code from applicant<input name=code required></label><label>Method<select name=method><option>live meeting</option><option>institutional contact</option></select></label>'+
          '<label>Document your check and decision. The applicant sees a refusal. Exclude private details.<textarea required minlength=20 maxlength=600 name=reason></textarea></label>'+
          '<label><input required type=checkbox name=independent value=yes> I am a different person, independent of this applicant, and have checked their identity and account.</label>'+
          '<label>Decision<select required name=decision><option value="">Choose</option><option value=declined>Decline</option><option value=verified>Verify</option></select></label>',"Record decision")).join("")||"<p>No other applications pending.</p>");
  }
  return page("Referee identity",html+link("/review-desk","Review desk"),200,privateHeaders);
}
