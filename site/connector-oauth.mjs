import {processing,reviewPublicity,submissionPublicity} from "./information.mjs";
import {admins,logConnector} from "./admin.mjs";
import {founderActive} from "./founding-review.mjs";
import {AuthorizationError,CimdFetchError,OAuthAuthorizationServer,OAuthResourceServer} from "@cloudflare/workers-oauth-provider";
import {agentAccount,agentAction} from "./agent-keys.mjs";
import {licenceConsent} from "./assisted-milestone.mjs";
import {mcp} from "./mcp.mjs";
import {browserSession} from "./passkeys.mjs";
import {emailLinks,loginPage} from "./account-email.mjs";
import {insist,sha} from "./record.mjs";
import {esc,heading,link,page} from "./views.mjs";

// Atlas is its own authorization server and the only resource it protects is the connector.
function oauth(origin,site){
  const resource=origin+"/mcp";
  const server=new OAuthAuthorizationServer({issuer:origin,resources:[resource],scopesSupported:["offline_access"],clientRegistrationEndpoint:"/oauth/register"});
  const metadata=origin+"/.well-known/oauth-protected-resource/mcp";
  const challenge=(error,description)=>new Response(JSON.stringify({error:error||"unauthorized",error_description:description||"Xeroth Atlas is a scientific research connector. Add this URL in your app’s connector settings, then sign in to Atlas. Setup: "+origin+"/assistants"}),
    {status:401,headers:{"content-type":"application/json","cache-control":"no-store",
      "www-authenticate":'Bearer realm="OAuth"'+(error?', error="'+error+'"':"")+', resource_metadata="'+metadata+'"'}});
  const resourceServer=new OAuthResourceServer({
    resourceMetadata:{resource,authorization_servers:[origin],resource_name:"Xeroth Atlas"},
    validateToken:env=>(audience,token)=>server.validateToken(audience,token,env),
    handler:{async fetch(req,env,ctx){
      // The token resolves to an assistant key; revoking that key from the account's key list ends the sign-in.
      // Older grants can still read tasks. A pre-permissions Worker cannot use a new grant on rollback.
      const key=ctx.props.connectorKey ?? ctx.props.key;
      const researcher=await agentAccount(new Request(origin,{headers:{authorization:"Bearer "+key}}),env).catch(()=>null);
      // Delegated submissions act through the same assistant key as an ordinary request from it.
      const via={request:new Request(origin,{headers:{authorization:"Bearer "+key}}),ctx,origin,
        submit:researcher?.agentTarget==="*" && ctx.props.submit===true,
        review:ctx.props.review===true};
      via.page=site;
      // Consent given before the release of 24 December 2026 named milestone research only. The owner asked that day for his own
      // connections with that consent to make every kind of contribution (#282). Anyone else is asked again by connecting again.
      via.contribute=via.submit && !!site && (ctx.props.contribute===true || !!researcher && (admins(env).includes(researcher.id) || await founderActive(env,researcher.id)));
      if(researcher) await logConnector(env,researcher,req.clone());
      return researcher ? mcp(req,env,researcher,via) : challenge("invalid_token","This assistant key was revoked. Add the connector again.");
    }},
  });
  return {server,resourceServer,challenge};
}
const text=(message,status)=>new Response(message,{status,headers:{"content-type":"text/plain; charset=utf-8","cache-control":"no-store"}});
// Parse failures that name a trusted redirect go back to the client. Everything else is shown here.
function failure(error){
  if(error instanceof AuthorizationError && error.redirectTo)return Response.redirect(error.redirectTo,302);
  if(error instanceof AuthorizationError)return text(error.description||"This sign-in request is not valid. Start again from your assistant.",400);
  if(error instanceof CimdFetchError)return text("This app could not be verified.",400);
  throw error;
}
const recent=a=>(a.passkeySignedAt || a.signedAt)>Math.floor(Date.now()/1000)-300;
// Never apply consent shown for one account to a different browser session.
const sessionProof=(req,handle)=>sha(handle+":"+(req.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith("__Host-atlas_session=")));
async function approvalPage(req,env,api){
  const search=new URL(req.url).search;
  let request,details;
  try{request=await api.parseAuthRequest(req);details=await api.describeConsent(request);}catch(e){return failure(e);}
  const researcher=await browserSession(req,env);
  if(researcher?.role!=="contributor" || !recent(researcher)){
    if(emailLinks(env) && new URL(req.url).origin===env.NATIVE_ORIGIN)return loginPage(req,env,details.clientName || "your assistant");
    const suffix="?next="+encodeURIComponent("/authorize"+search);
    return page("Connect your assistant",heading("Sign in to connect your assistant")+
      "<p><strong>"+esc(details.clientName)+"</strong> wants to connect. Sign in to review the request. Nothing is shared until you approve.</p>"+
      "<p>"+link("/account/passkeys"+suffix,"Sign in with a passkey")+"</p>",200,{"cache-control":"private,no-store","referrer-policy":"no-referrer"});
  }
  const consent=await api.beginConsent(request);
  const shown=page("Connect your assistant",heading("Connect "+details.clientName+" to Xeroth Atlas?")+
    "<p>Research server · <code>"+esc(new URL(req.url).origin)+"/mcp</code></p>"+
    "<p>"+(details.clientDomain ? "Published by <strong>"+esc(details.clientDomain)+"</strong>." : "This app named itself. Atlas has not verified the name.")+
    " After you decide, your browser returns to <strong>"+esc(details.redirectHost)+"</strong>.</p>"+
    (details.redirectIsLoopback ? "<p><strong>This sends access to an app on your own computer.</strong> Continue only if you just started connecting from it.</p>" : "")+
    "<p>You are signed in as <strong>"+esc(researcher.credit)+"</strong>. Your assistant can see your public name, read Atlas and draft in chat. It can stay connected between chats. By default it cannot submit or review work. You can "+link("/account/agents","disconnect it")+" at any time.</p>"+
    processing +
    '<form id="assist-consent" method="post" action="/authorize"><input type="hidden" name="handle" value="'+esc(consent.handle)+'">'+
    '<input type="hidden" name="session" value="'+await sessionProof(req,consent.handle)+'">'+
    '<fieldset><legend>Optional permissions</legend>'+
    '<p>Any permission you select lets the assistant act under your name without asking you again. You remain responsible for the work. You can share a private referee assessment separately from the review desk.</p>'+
    '<p><label><input type="checkbox" name="submit_licensed" value="yes"> Read my submissions and attachments, submit research contributions of every kind, including mission proposals and error reports, and revise my own submissions. '+esc(licenceConsent)+'</label> '+esc(submissionPublicity)+'</p>'+
    '<p><label><input type="checkbox" name="review" value="yes"> Read confidential assignments and submit assigned reviews if I qualify as a referee.</label> '+esc(reviewPublicity)+'</p></fieldset>'+
    '<p><button name="decision" value="approve">Connect assistant</button> <button name="decision" value="deny" formnovalidate>Deny</button></p><p role="status" id="status"></p></form>',
    200,{"cache-control":"private,no-store","content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
  for(const [name,value] of consent.headers)if(name!=="content-security-policy")shown.headers.append(name,value);
  return shown;
}
async function decide(req,env,api){
  insist(req.headers.get("origin")===new URL(req.url).origin,"Cross-origin write refused",403);
  const form=await req.formData(),handle=String(form.get("handle")||"");
  try{
    if(form.get("decision")!=="approve"){
      const denied=await api.denyConsent(req,handle);
      return new Response(null,{status:302,headers:denied.headers});
    }
    const researcher=await browserSession(req,env);
    insist(researcher?.role==="contributor","Sign in with your researcher account",403);
    // The optional submission checkbox carries the licence authorization.
    insist(recent(researcher) && form.get("session")===await sessionProof(req,handle),
      "Sign in again and review this request before connecting.",403);
    const approved=await api.approveConsent(req,handle);
    // Refresh capability only. Research permissions come exclusively from the consent form.
    const scope=approved.request.scope.includes("offline_access")?["offline_access"]:[];
    const client=await api.describeConsent(approved.request);
    const submit=form.get("submit_licensed")==="yes",review=form.get("review")==="yes";
    const access=(submit?"submissions":"drafts")+(review?" + reviews":"");
    const key=await agentAction(env,{id:researcher.id,credit:researcher.credit,role:"contributor"},"issue-agent",
      {agent_label:("Connector ("+access+"): "+(client?.clientName||"assistant")).slice(0,100),agent_target:submit?"*":"none"});
    // Approving a client again replaces its earlier grants, so the assistant keys those grants issued must stop working too.
    const earlier=[];
    for(let page;;){
      const grants=await api.listUserGrants(researcher.id,{cursor:page});
      earlier.push(...grants.items.filter(g=>g.clientId===approved.request.clientId && g.metadata?.key).map(g=>g.metadata.key));
      if(!(page=grants.cursor))break;
    }
    const {redirectTo}=await api.completeAuthorization({request:approved.request,userId:researcher.id,metadata:{key:key.id},scope,props:{connectorKey:key.agent_key,id:key.id,submit,review,contribute:submit}});
    for(const agent_id of earlier)await agentAction(env,{id:researcher.id,credit:researcher.credit,role:"contributor"},"revoke-agent",{agent_id});
    approved.headers.set("location",redirectTo);
    return new Response(null,{status:302,headers:approved.headers});
  }catch(e){return failure(e);}
}
// Returns a Response for connector routes and null for any other path.
export async function connector(req,env,ctx,site){
  const u=new URL(req.url),p=u.pathname;
  const isOauth=p==="/authorize" || p.startsWith("/oauth/") || p.startsWith("/.well-known/oauth-");
  if(p!=="/mcp" && !isOauth)return null;
  insist(env.OAUTH_KV,"Connector sign-in is not enabled on this installation",404);
  const {server,resourceServer,challenge}=oauth(u.origin,site);
  if(p==="/mcp"){
    // Every request needs a token. Without one the 401 points the assistant to sign-in.
    if (req.headers.get("authorization")?.startsWith("Bearer ")) return resourceServer.fetch(req,env,ctx);
    const refused = challenge();
    // Keep the MCP challenge for all clients. Direct browser visits get a useful setup path.
    if (req.method === "GET" && req.headers.get("sec-fetch-mode") === "navigate" && req.headers.get("accept")?.includes("text/html")) {
      return page("Xeroth Atlas connector", heading("Connect to Xeroth Atlas") +
        '<p>This address connects your assistant to scientific papers, claims and missions. Paste it into your app’s connector settings.</p>' +
        '<p><code>' + esc(u.origin) + '/mcp</code></p><p><a class=button href=/assistants>Choose your assistant</a></p>' +
        link("/assistants?app=claude", "Set up Claude") + ' · ' + link("/assistants?app=chatgpt", "Set up ChatGPT"),
        401, {"www-authenticate":refused.headers.get("www-authenticate"),"cache-control":"no-store"});
    }
    return refused;
  }
  if(p.startsWith("/.well-known/oauth-protected-resource"))return resourceServer.fetch(req,env,ctx);
  if(p!=="/authorize")return server.fetch(req,env,ctx);
  const api=server.getOAuthApi(env);
  insist(["GET","HEAD","POST"].includes(req.method),"Method not allowed",405);
  return req.method==="POST" ? decide(req,env,api) : approvalPage(req,env,api);
}
