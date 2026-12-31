import {statements,checkList,outcomes} from "./claim-check.mjs";
import {suggestedSource} from "./revision-loop.mjs";
import {reviseMission} from "./mission-revision.mjs";
import {teamRoute,teamPage} from "./paired-review.mjs";
import {deskPage,submissionPage} from "./review-desk.mjs";
import {activityPage,logged} from "./desk-activity.mjs";
import {fieldAdvice,subject,subjectField} from "./referee-fields.mjs";
import {effortField} from "./ai-disclosure.mjs";
import {discovery,privacy,participation,processing} from "./information.mjs";
import { missionPrograms } from "./mission-programs.mjs";
import { enrolment, humanIdentity, introduction } from "./referee-enrolment.mjs";
import { coveredFields, reviewMode } from "./contribution-certificates.mjs";
import { atlasText } from "./atlas-copy.mjs";
import { assistantsPage } from "./assistants.mjs";
import { integrityResponse } from "./writer-integrity.mjs";
import {companions} from "./evidence-context.mjs";
import { calculationInterface, interfaceText } from "./calculation-replay.mjs";
import { advanceCheck, checkReceipt } from "./submission-check.mjs";
import { savePreview, savedPreview, previewPage } from "./contribution-preview.mjs";
import { inspectPullReview } from "./pull-review.mjs";
import { documentPack } from "./document-credit.mjs";
import { linkedGitHub } from "./github-account.mjs";
import { auditPack, currentAudit, publishAudits } from "./random-audit.mjs";
import { challengePack, challengeSource } from "./scientific-challenge.mjs";
import { myExchanges, responsePack, questionState } from "./author-response.mjs";
import { metadataFor, metadataFields, metadataPack } from "./metadata-correction.mjs";
import { calculatorPack, receiveCalculator } from "./calculator-trial.mjs";
import { portPack } from "./contributor-proof-port.mjs";
import { disproofPack } from "./target-disproof.mjs";
import { publishBlindReadings } from "./blind-reading-publication.mjs";
import { contributorPage } from "./contributor-page.mjs";
import { serviceHealth } from "./service-health.mjs";
import { blindContributorPack, blindWork } from "./blind-contributor.mjs";
import { statementPack, statementsOf } from "./formal-statement.mjs";
import { priorWorkSearch, priorWorkPack } from "./prior-work-search.mjs";
import { calculationReviewPack, publishCodeReviews } from "./calculation-review.mjs";
import { missionReviewPack, publishMissionReviews } from "./mission-review.mjs";
import { submissionHistory, submissionsPage, needsReviewField } from "./submission-history.mjs";
import { publishSeniorCredits, seniorReviewPack } from "./senior-service.mjs";
import { errorReviewPack, publishErrorReviewCredits } from "./error-review-service.mjs";
import { privateDrawPage, editorPairHistory, pendingPairAudits } from "./referee-draws.mjs";
import { prepareRounds as prepareRefereeDrawHistory } from "./referee-round.mjs";
import { readMissionProposalPack } from "./desk.mjs";
import { requireHistoricalSubmission } from "./historical-submission.mjs";
import { scientificCorrectionPack } from "./scientific-correction.mjs";
import { effects, errorReportPack } from "./error-report.mjs";
import { readingReviewPack, publishReadingCredits } from "./reading-review.mjs";
import { replicationPack, replicationForm } from "./independent-replication.mjs";
import { measurementPack, measurementForm } from "./measurement.mjs";
import { explanationPack } from "./record-explanation.mjs";
import { printedNumberPack } from "./printed-number.mjs";
import { readingGapPack, listReadingGaps } from "./source-reading-gap.mjs";
import { sourceClaimPack, listSourceClaims } from "./source-claim.mjs";
import { missionGaps } from "./gap-resolution.mjs";
import { gapFields, gapScriptIntegrity } from "./gap-return.mjs";
import { admitPaper } from "./admit-paper.mjs";
import { passageRoute } from "./source-passage.mjs";
import { milestonePack, readMilestonePack } from "./milestone-pack.mjs";
import { proofOpeningQueue, receiveOpening } from "./proof-opening.mjs";
import { receiveProof } from "./proof-admission.mjs";
import { receiveCalculation, nextCodeReviewProgram } from "./calculation-admission.mjs";
import { reportedTestPage } from "./reported-test.mjs";
import { fisherCheck } from "./fisher.mjs";
import { certificateRegister } from "./certificate-register.mjs";
import { certificateTransactions, explorerTx, ledgerOperation } from "./certificate-ledger.mjs";
import { requireGoogleJob } from "./google-job.mjs";
import { receiveOfac, refreshSanctionsIfDue } from "./finance/screening.mjs";
import { claimProgress, claimStatuses, claimTerms, claimWindow } from "./certificate-claim.mjs";
import { publicAcceptance } from "./acceptance-manifest.mjs";
import { historicalMission } from "./public-mission.mjs";
import { proofSource, sourceAvailable, sourcePath } from "./proof-sources.mjs";
import { myCertificates } from "./contribution-certificates.mjs";
import { leanReceipts } from "./lean-receipts.mjs";
import { pooledCounts } from "./rounded-counts.mjs";
import { syncCorpus, corpus } from "./aether.mjs";
import { proofPage, proofReturns } from "./proof-returns.mjs";
import { formalTarget } from "./library.mjs";
import { currentLibrary } from "./reference.mjs";
import { bindings, manage } from "./native-store.mjs";
import { admin, ownerLink, receiveFeed } from "./admin.mjs";
import { authorMailRoute, receiveMail, stopRoute } from "./author-mail.mjs";
export { AtlasWriter } from "./native-store.mjs";
import returnSchema from "../schemas/contribution-return.json";
import legacy from "../examples/legacy-routes.json";
import { privateRecovery } from "./private-recovery.mjs";
import { qualification } from "./referee-qualification.mjs";
import { refereeIdentity, refereeReturn, refereeReturnPath } from "./referee-identity.mjs";
import { reviewPage } from "./review-queue.mjs";
import { privateFile } from "./attachments.mjs";
import { internalPublication } from "./import-publication.mjs";
import { observe } from "./watch.mjs";
import { receiveFormalIndex } from "./current-formal-index.mjs";
import { catalogueReturn } from "./current-formal-index.mjs";
import { dependencies } from "./connections.mjs";
import { homePage, papersPage, paperPage, findingsPage, takePartPage, aboutPage, collection } from "./public.mjs";
import { searchAll, searchPage } from "./search.mjs";
import { jobsApi, tasksPage } from "./job-queue.mjs";
import { raised, raisedApi, raisedPage } from "./raised-questions.mjs";
import { instructionsApi, instructionsPage } from "./instructions.mjs";
import { readers, readersPage } from "./readers.mjs";
import { findingsList } from "./findings.mjs";
import { observedExport, query, librarySearch, currentFormalSearch, latestTheorems, checkpoint } from "./api.mjs";
import { recoveryPage } from "./researcher-recovery.mjs";
import { accountEmail, contributionTask, loginPage, emailLinks } from "./account-email.mjs";
import { googleClient } from "./researcher-login.mjs";
import { passkeys } from "./passkeys.mjs";
import { agentPage, checkAgentRoute } from "./agent-keys.mjs";
import { account, action, processScienceDecisions } from "./desk.mjs";
import { flush } from "./publication.mjs";
import { connector } from "./connector-oauth.mjs";
import {fieldLimits} from "./assisted-milestone.mjs";
import {learnedHelp,splitResult} from "./open-question.mjs";
import { publicSources, missionView, missionBrief, missionList, missionsPage, missionPage, assistantMilestonePage, proposePage, howPage, milestonesOf, evidenceKinds } from "./missions.mjs";
import { Failure, all, first, insist, fields, inPaper, markdown, sha } from "./record.mjs";
import { esc, url, link, entry, pre, dl, page, heading, listing, field, hidden, form, showRecord } from "./views.mjs";
const json = (v, status = 200, extra = {}) =>
  Response.json(v, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extra,
    },
  });
const txt = (v) =>
  new Response(v, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-cache",
    },
  });
const login = (env, task = "", nested = false) => {
  const suffix=task?"?"+task:"";
  return (nested ? "<h2>Sign in to Atlas</h2>" : heading("Sign in to Atlas"))+
    (emailLinks(env)?'<p><a class="button" href="'+esc("/account/email"+suffix)+'">'+ (googleClient(env)?"Continue with Google or email":"Continue with email")+'</a></p><p>Use a one-time link or your password. New here? The link lets you create an account.</p>':"")+
    "<p>"+link("/account/passkeys"+suffix,"Sign in with a passkey")+"</p>";
};
const archivePath =
  /^(certificates\/sha256\/[a-f0-9]{64}\.json|channels\/stable\.json|releases\/[a-f0-9]{64}\/(?:manifest\.json|records-00000\.jsonl\.gz)|objects\/sha256\/[a-f0-9]{2}\/[a-f0-9]{64}|records\/urn(?:%3A|:)xeroth-atlas(?:%3A|:)[a-z_]+(?:%3A|:)[a-f0-9-]{36}\/[a-f0-9]{64}\.json|imports\/formalpedia\/[a-f0-9]{40}\/(?:manifest\.json|catalogue\.sqlite\.gz))$/i;
async function archive(req, env, key) {
  insist(archivePath.test(key), "Unknown archive path", 404);
  const o = await env.ARCHIVE.get(key);
  insist(o, "Unknown archive object", 404);
  return new Response(req.method === "HEAD" ? null : o.body, {
    headers: {
      "content-type": key.endsWith(".json")
        ? "application/json"
        : key.endsWith(".gz")
          ? "application/gzip"
          : "text/plain; charset=utf-8",
      "cache-control":
        key === "channels/stable.json"
          ? "no-cache"
          : "public,max-age=31536000,immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
    },
  });
}
async function site(req, env, ctx, viaConnector = false) {
  // The connector reads two forms for a researcher who allowed it to submit. Keys open no other page.
  if (!viaConnector || !["/contribute", "/missions/propose"].includes(new URL(req.url).pathname)) checkAgentRoute(req);
  const u = new URL(req.url),
    p = u.pathname,
    sp = u.searchParams,
    cp = () => checkpoint(env);
  if (u.hostname === "aether.xeroth.ai") {
    const exact = legacy.routes.find(
      (r) =>
        r.action === "redirect_exact_bytes" && new URL(r.path).pathname === p,
    );
    // The old Aether hostname now only forwards: a known file goes to its archived copy, anything else to Atlas.
    if (!exact || !["GET", "HEAD"].includes(req.method)) return Response.redirect("https://atlas.xeroth.ai/", 301);
    const target = new URL(exact.destination);
    target.search = u.search;
    return Response.redirect(target.href, 308);
  }
  if (p === "/api/v1/software") {
    if (req.method !== "GET" && req.method !== "HEAD")
      return json({error:"Use GET or HEAD"},405,{allow:"GET, HEAD"});
    // Only the public source revision. A publication has its own software pin.
    const commit = env.SOFTWARE_COMMIT;
    const known = typeof commit === "string" && /^[a-f0-9]{40}$/.test(commit);
    const response = json({software_commit:known ? commit : null},known ? 200 : 503);
    return req.method === "HEAD" ? new Response(null,response) : response;
  }
  // Pages from before the public site was rebuilt send readers to the page that now does their job.
  if (["GET","HEAD"].includes(req.method)) {
    if(p==="/privacy") return privacy();
    if(p==="/terms") return participation();
    if(p==="/robots.txt" || p==="/sitemap.xml") return discovery(env,p);
  }
  const moved = {"/investigations":"/missions", "/explore": "/papers", "/proofs": "/papers", "/library": "/papers", "/changes": "/papers",
    "/work": "/missions", "/prior-work": "/missions/propose", "/governance": "/about", "/licensing": "/terms", "/questions": "/missions" };
  const movedTo = moved[p] || (/^\/(fields|datasets)\//.test(p) ? "/papers" : /^\/work\//.test(p) ? "/missions" : null);
  if (movedTo && ["GET", "HEAD"].includes(req.method)) return Response.redirect(u.origin + movedTo, 301);
  if (p === "/checks/lean" || p.startsWith("/checks/lean/challenges/") || p.startsWith("/checks/lean/solutions/") || (p === "/api/v1/checks/lean" || p === "/api/v1/checks/lean/ports" || p === "/api/v1/checks/lean/references")) return leanReceipts(req);
  if (p === "/checks/reported-test" || p === "/api/v1/checks/reported-test") return reportedTestPage(req);
  if (p === "/checks/fisher-exact" || p === "/api/v1/checks/fisher-exact") return fisherCheck(req);
  if (p === "/checks/pooled-counts") return pooledCounts(req);
  if (p === refereeReturnPath && req.method === "GET") return refereeReturn();
  if (p === "/admin" || p.startsWith("/admin/")) return admin(req, bindings(env));
  if (p === "/internal/admin-sign-in") return ownerLink(req, bindings(env));
  if (p.startsWith("/internal/admin-feed/")) return receiveFeed(req, env, p.slice("/internal/admin-feed/".length));
  // Frozen bindings point at the transfer source. Never acknowledge an opt-out
  // there or let a campaign read a stale suppression list.
  if (env.NATIVE_STATE === "frozen" && (p === "/mail/stop" || p.startsWith("/internal/author-mail/")))
    return json({error:"Mail is paused during transfer. Please retry shortly."},503,{"retry-after":"60"});
  if (p.startsWith("/internal/author-mail/")) return authorMailRoute(req, bindings(env), p.slice("/internal/author-mail/".length));
  if (p === "/mail/stop") return stopRoute(req, bindings(env));
  if(p==="/internal/submission-check"){
    insist(req.method==="POST" && env.NATIVE_STATE==="active" && env.NATIVE_ORIGIN===u.origin,"Check service unavailable",403);
    await requireGoogleJob(req,env.SUBMISSION_CHECK_GOOGLE_SUB,u.origin+p);
    return json(await advanceCheck(bindings(env),await req.json()));
  }
  if(p==="/internal/calculator-trial" || p==="/internal/mission-proof-queue" || p==="/internal/calculation-program" || p==="/internal/milestone-calculation" || p==="/internal/milestone-proof" || p==="/internal/mission-proof-opening") {
    insist(req.method==="POST" && env.NATIVE_STATE==="active" && env.NATIVE_ORIGIN===u.origin,"Scientific writer unavailable",403);
    await requireGoogleJob(req,env.MILESTONE_PROOF_GOOGLE_SUB,u.origin+p);
    if(p==="/internal/mission-proof-queue")return json(await proofOpeningQueue(bindings(env),(await req.json()).after));
    if(p==="/internal/calculator-trial")return json(await receiveCalculator(bindings(env),await req.json()));
    if(p==="/internal/calculation-program")return json(await nextCodeReviewProgram(bindings(env)));
    if(p==="/internal/milestone-calculation")return json(await receiveCalculation(bindings(env),await req.json()));
    // The checkers have settled what they can. The decision follows at once.
    const report=await req.json(),kept=await (p==="/internal/milestone-proof" ? receiveProof : receiveOpening)(bindings(env),report);
    ctx.waitUntil(processScienceDecisions(bindings(env),ctx,report.draft));
    return json(kept);
  }
  const ledgerRoute = /^\/internal\/certificate-ledger\/(recorder|relayer)\/(next|deliver|complete)$/.exec(p);
  if (ledgerRoute) {
    insist(req.method === "POST" && env.NATIVE_STATE === "active", "Certificate ledger unavailable", 403);
    const [,role,action] = ledgerRoute;
    const origin=env.NATIVE_ORIGIN;
    insist(origin === u.origin,"Unknown ledger host",403);
    await requireGoogleJob(req,env["CERTIFICATE_"+role.toUpperCase()+"_SUBJECT"],origin+"/internal/certificate-ledger/"+role);
    return json(await ledgerOperation(bindings(env),role,action,await req.json()));
  }
  if (p === "/internal/screening/ofac") return receiveOfac(req, env);
  if (p.startsWith("/internal/aether/"))
    return syncCorpus(req, bindings(env), p.slice("/internal/aether/".length));
  if (p === "/internal/proof-returns") return Response.json(
    {error:"The historical theorem import is closed.",register:"/api/v1/proof-returns"},
    {status:410,headers:{"cache-control":"no-store"}},
  );
  if (p === "/internal/integrity") return integrityResponse(req, env);
  if (p.startsWith("/internal/recovery/")) return privateRecovery(req, env, p.slice("/internal/recovery/".length));
  if (p.startsWith("/internal/formal-index/")) return receiveFormalIndex(req,env,p.slice("/internal/formal-index/".length));
  if (p.startsWith("/internal/native/")) {
    const made = await manage(req, env, p.slice("/internal/native/".length));
    return made instanceof Response ? made : json(made);
  }
  if (env.NATIVE_STATE === "frozen" && req.method === "POST")
    return json(
      { error: "The contribution writer is transferring. Retry shortly." },
      503,
      { "retry-after": "60" },
    );
  env = bindings(env);
  const signIn = await connector(req, env, ctx, (r) => site(r, env, ctx, true));
  if (signIn) return signIn;
  if (
    ["/internal/flush", "/internal/observe", "/internal/publication"].includes(
      p,
    ) &&
    req.method === "POST"
  ) {
    insist(
      env.PUBLISHER_KEY &&
        req.headers.get("authorization") === "Bearer " + env.PUBLISHER_KEY,
      "Publisher role required",
      403,
    );
    if (p === "/internal/publication")
      return json(await internalPublication(req, env));
    if (p === "/internal/observe") return json(await observe(env));
    await processScienceDecisions(env,ctx);
    await publishReadingCredits(env);
    await publishCodeReviews(env);
    await publishMissionReviews(env);
    await publishBlindReadings(env);
    await publishAudits(env);
    await publishErrorReviewCredits(env);
    await publishSeniorCredits(env);
    await flush(env);
    return json(await cp());
  }
  if (p==="/api/v1/health") return json(await serviceHealth(env),200,{"cache-control":"no-store"});
  if (p==="/account/recover") return recoveryPage(req,env);
  if (p==="/account/invite" || p==="/account/email" || p.startsWith("/account/email/")) return accountEmail(req,env);
  if (p==="/account/passkeys" || p.startsWith("/account/passkeys/")) return passkeys(req,env,await account(req,env));
  if(p==="/api/v1/checks/publisher-passage")return admitPaper(req,env,await account(req,env));
  if (p === "/checks/source-passage" || p === "/api/v1/checks/source-passage") return passageRoute(req);
  if(p==="/api/v1/reading-gaps" || p==="/api/v1/task-packs/reading-gap"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return Response.json(p.endsWith("/reading-gap") ? await readingGapPack() : await listReadingGaps(env,new URL(req.url).searchParams));
  }
  if(p==="/api/v1/findings"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return Response.json(await findingsList(env,new URL(req.url).searchParams));
  }
  if(p==="/api/v1/claim-checks"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    const key=sp.get("record"),rev=sp.get("revision");
    insist(key && /^[0-9a-f]{64}$/.test(rev),"Name the record and exact revision",400);
    const r=(await query(env,"records/"+url(key)+"/revisions/"+rev,sp)).record;
    insist(r,"Unknown public record",404);
    return Response.json({record:r.id,revision:r.revision,claims:await checkList(env,r)});
  }
  if(p==="/api/v1/source-claims"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return Response.json(await listSourceClaims(env,new URL(req.url).searchParams));
  }
  if(p==="/api/v1/confirmed-error-impacts"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return json(await query(env,"confirmed-error-impacts",sp));
  }
  if(p==="/api/v1/task-packs/scientific-correction" || p==="/api/v1/scientific-corrections"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    if(p.endsWith("/scientific-correction"))return json(await scientificCorrectionPack());
    return json(await query(env,"scientific-corrections",sp));
  }
  if(p==="/api/v1/task-packs/accepted-challenge" && ["GET","HEAD"].includes(req.method))return json(await challengePack());
  if(p==="/api/v1/task-packs/error-report" && ["GET","HEAD"].includes(req.method))return Response.json(await errorReportPack());
  if(p==="/api/v1/task-packs/senior-review" && ["GET","HEAD"].includes(req.method))return Response.json(await seniorReviewPack());
  if(p==="/api/v1/task-packs/prior-work" && ["GET","HEAD"].includes(req.method))return json(await priorWorkPack());
  if(p==="/api/v1/prior-work/search" && ["GET","HEAD"].includes(req.method))
    return json(await priorWorkSearch(env,sp));
  if(p==="/api/v1/task-packs/merged-document" && ["GET","HEAD"].includes(req.method))return json(await documentPack());
  if(p==="/api/v1/task-packs/random-audit" && ["GET","HEAD"].includes(req.method))return json(await auditPack(env));
  if(["/scientific-audits","/api/v1/desk/random-audit"].includes(p)){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    const a=await account(req,env);
    if(!a && p==="/scientific-audits")return page("Scientific audits",login(env));
    const data=await currentAudit(env,a),r=data.assignment,headers={"cache-control":"private,no-store"};
    if(p.startsWith("/api/"))return json(data,200,headers);
    return page("Scientific audits",heading("Scientific audits")+link("/api/v1/task-packs/random-audit","Read the audit requirements")+
      (r ? "<p>"+link("/records/"+url(r.target.id)+"/revisions/"+r.target.revision,"Open the assigned revision")+" · "+
        link(r.decision?"/records/"+url(r.decision.id)+"/revisions/"+r.decision.revision:"/api/v1/certificates/"+r.subject+"/manifest.json","Inspect its original acceptance")+"</p>"+
        (r.self_audit?"<p>Self-audit. You participated in this result or its decision. Your report will be labelled publicly.</p>":"")+
        (data.opinions.length ? "<h2>Sealed scientific assessments</h2>"+data.opinions.map(r=>dl(r)).join("") : "")+
        form("submit-scientific-audit",hidden("assignment",r.id)+hidden("subject",r.subject)+hidden("revision",r.target.revision)+hidden("manifest_sha256",r.manifest_sha256)+
          field("audit_evidence","Exact evidence you inspected",true)+field("audit_method","Check you performed",true)+
          '<label>Audit outcome<select name=outcome required><option value="">Choose the result</option><option value=supported>Supported within scope</option><option value=challenge_warranted>Challenge warranted</option><option value=insufficient_evidence>Insufficient evidence</option></select></label>'+
          field("audit_finding","What did the check show?",true)+field("audit_limits","What remains uncertain?",true)+field("disclosure","Assistance and independence",true)+
          (r.self_audit?'':'<label><input type=checkbox name=independent value=yes required> I did not participate in the original contribution or decision.</label>')+'<label><input type=checkbox name=licence value=yes required> Release this report under CC BY 4.0.</label>',"Submit audit") :
        (sp.has("empty")?"<p>There are no eligible accepted items in your appointed fields.</p>":"")+form("draw-scientific-audit","","Draw an accepted item")),200,headers);
  }
  if(p==="/api/v1/task-packs/blind-reading")return json(await blindContributorPack());
  if(p==="/api/v1/desk/blind-reading" || p==="/blind-reading"){
    const work=await blindWork(env,await account(req,env));
    if(p.startsWith("/api/"))return json(work);
    const a=work.assignment;
    return page("Blind reading",heading("Blind reading")+link("/api/v1/task-packs/blind-reading","Read the task instructions")+
      (a?pre(a.declaration)+form("submit-blind-reading",hidden("token",a.token)+hidden("declaration_sha",a.declaration_sha)+
      ["reading","assumptions","conclusion","limits"].map(k=>field(k,({reading:"Plain-English statement",assumptions:"Domain and assumptions",conclusion:"Conclusion",limits:"Limits"})[k],true)).join("")+
      '<label><input required type="checkbox" name="unseen" value="yes"> I have not seen the paper or its Atlas record for this task</label>'+
      field("reviewer_models","Models used, one per line (leave empty if you used none)",true,"",false)+effortField+'<label><input required type="checkbox" name="licence" value="yes"> Atlas may publish my reading under CC BY 4.0</label>',"Submit reading")+
      form("submit-blind-reading",hidden("token",a.token)+hidden("return","yes"),"Return this assignment"):
      form("draw-blind-reading","","Draw a declaration")),200,{"cache-control":"private,no-store"});
  }
  if(p==="/api/v1/task-packs/author-response" && ["GET","HEAD"].includes(req.method))return json(await responsePack());
  if(["/author-correspondence","/api/v1/desk/author-correspondence"].includes(p)){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    const a=await account(req,env);
    if(!a && p==="/author-correspondence")return page("Author correspondence",login(env));
    insist(a && !a.agentTarget,"Sign in to read your correspondence",403);
    const data=await myExchanges(env,a,sp.get("before"));
    const headers={"cache-control":"private,no-store","referrer-policy":"same-origin"};
    if(p.startsWith("/api/"))return json(data,200,headers);
    const pin=sp.get("record"),revision=sp.get("revision");
    const state=pin && revision ? await questionState(env,a,pin,revision) : null;
    return page("Author correspondence",heading("Author correspondence")+
      (state==="author" ? "<p>You are the author of the original Atlas work. Questions addressed to you appear below.</p>" : state==="asked" ? "<p>You have already contacted the author about this report.</p>" : "")+
      (state==="available" ? form("ask-record-author",hidden("target",pin)+hidden("revision",revision)+
        field("question","Question for the original Atlas author",true)+
        '<label><input type=checkbox name=share value=yes required> I agree to publication of this question if the author releases the reply.</label>',"Send question to the author’s Atlas inbox") : "")+
      data.results.map(r=>"<article>"+link("/records/"+url(r.report)+"/revisions/"+r.revision,"Confirmed error report")+"<blockquote>"+esc(r.question)+"</blockquote>"+
        (r.reply ? "<p>"+esc(r.reply)+"</p><p>"+(r.consent==="publish"?"Author permits publication":"Private response")+"</p>" : "<p>Awaiting the author’s reply.</p>")+
        (r.can_reply && !r.reply ? form("answer-record-author",hidden("exchange",r.id)+field("reply","Your reply",true)+
         '<label>Permission<select name=consent required><option value="">Choose who can read this</option><option value=private>Keep between the correspondents</option><option value=publish>Publish my exact reply and public credit with the question</option></select></label>',"Record reply") : "")+
        (!r.can_reply && r.consent==="publish" && !r.publication ? link("/contribute?"+new URLSearchParams({task_type:"21",record:r.report,revision:r.revision,exchange:r.id}),"Submit this exchange for review") : "")+"</article>").join("")+
      (data.before?link("/author-correspondence?before="+data.before,"Earlier exchanges"):""),200,headers);
  }
  if(p==="/api/v1/task-packs/metadata-correction" && ["GET","HEAD"].includes(req.method))return json(await metadataPack());
  if(p==="/api/v1/task-packs/calculator" && ["GET","HEAD"].includes(req.method))return json(await calculatorPack());
  if(p==="/api/v1/task-packs/proof-port" && ["GET","HEAD"].includes(req.method))return json(await portPack());
  if(p==="/api/v1/task-packs/target-disproof" && ["GET","HEAD"].includes(req.method))return json(await disproofPack());
  if(p==="/api/v1/task-packs/formal-statement" && ["GET","HEAD"].includes(req.method))return json(await statementPack());
  if(p==="/api/v1/task-packs/fidelity-review" && ["GET","HEAD"].includes(req.method))return json(await missionReviewPack(7));
  if(p==="/api/v1/task-packs/calculation-review" && ["GET","HEAD"].includes(req.method))return json(await calculationReviewPack());
  if (["/api/v1/task-packs/proposal-review","/api/v1/task-packs/milestone-review"].includes(p) && ["GET","HEAD"].includes(req.method))
    return json(await missionReviewPack(p.endsWith("proposal-review") ? 24 : 26));
  if(p==="/api/v1/task-packs/error-review" && ["GET","HEAD"].includes(req.method))return Response.json(await errorReviewPack());
  if(p==="/api/v1/task-packs/reading-review" && ["GET","HEAD"].includes(req.method))return Response.json(await readingReviewPack(Number(sp.get("task_type"))));
  if(p==="/api/v1/task-packs/independent-replication" && ["GET","HEAD"].includes(req.method))return Response.json(await replicationPack());
  if(p==="/api/v1/task-packs/measurement" && ["GET","HEAD"].includes(req.method))return Response.json(await measurementPack());
  if(p==="/api/v1/task-packs/explanation" && ["GET","HEAD"].includes(req.method))return Response.json(await explanationPack());
  if(p==="/api/v1/task-packs/printed-number" && ["GET","HEAD"].includes(req.method))return Response.json(await printedNumberPack());
  if(p==="/api/v1/task-packs/source-claim"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return Response.json(await sourceClaimPack());
  }
  if(p===teamRoute){
    const a=await account(req,env);
    if(!a && req.method==="GET")return page("Reviews by your assistants",login(env,"next=/review-desk",true));
    return teamPage(req,env,a);
  }
  if (p === "/review-desk/qualification") {
    const a = await account(req,env);
    if (!a && req.method === "GET") return page("Referee qualification",login(env,"next=/review-desk"));
    return qualification(req,env,a);
  }
  if (p === "/review-desk/identity") {
    const a = await account(req,env);
    if (!a && req.method === "GET") return page("Referee identity",login(env,"next=/review-desk"));
    if (reviewMode(env)==="human") return humanIdentity(req,env,a);
    return refereeIdentity(req,env,a);
  }
  if(p.startsWith("/contributions/") && req.method==="GET"){
    const a=await account(req,env);insist(a,"Sign in to see your submission",401);
    const row=await first(env,"SELECT id,nonce,status,feedback,proposal FROM drafts WHERE id=? AND owner=?",p.slice(15),a.id);
    insist(row,"Submission unavailable",404);
    const f=JSON.parse(row.proposal);
    const target=f.target;
    const mission=f.milestone && await first(env,"SELECT title FROM revisions WHERE id=? AND revision=?",target.id,target.revision);
    const related=await companions(env,row.id,f);
    return page("Submission receipt",heading(f.title||"Your contribution")+"<p>Submission ID: "+esc(row.id)+"</p><p>Status: <strong>"+esc(row.status)+"</strong></p>"+
      (f.milestone?"<h2>Mission milestone</h2><p>"+link("/missions/"+url(target.id),mission?.title||target.id)+" · "+esc(f.milestone.id)+" · "+esc(f.milestone.pack?.body?.title||"")+" · "+esc(f.milestone.evidence_kind)+"</p>":"")+
      (f.milestone?.pack?"<h2>Requirements at submission</h2>"+pre(f.milestone.pack):"")+
      (related.length?"<h2>Related evidence</h2>"+related.map(x=>link("/contributions/"+x.id,x.kind+" · "+x.id)).join(" · "):"")+
      (target?"<p>"+link("/records/"+url(target.id)+"/revisions/"+url(target.revision),"Exact target revision")+"</p>":"")+
      (row.status==="received"?"<p>Atlas has received your work for review. A decision or request for changes will appear in your submission history.</p>":"")+
      (await checkReceipt(env,row,f))+(row.feedback?"<p>"+esc(row.feedback)+"</p>":"")+link("/contribute#submissions","Your submissions"),200,{"cache-control":"private,no-store"});
  }
  if(p.startsWith("/contribution-preview/") && req.method==="GET"){
    const a=await account(req,env),id=p.slice("/contribution-preview/".length);
    return previewPage(id,await savedPreview(env,a?.id,id));
  }
  if (req.method === "POST") {
    if (req.headers.has("origin"))
      insist(
        req.headers.get("origin") === u.origin,
        "Cross-origin write refused",
        403,
      );
    else if (!req.headers.has("authorization") && p !== "/mcp")
      throw new Failure(403, "Origin or account authorization required");
    insist(p.startsWith("/actions/"), "Unknown write route", 404);
    if (env.INTAKE_LIMIT) {
      const ok = await env.INTAKE_LIMIT.limit({
        key: req.headers.get("cf-connecting-ip") || "local",
      });
      if (!ok.success)
        return json({ error: "Rate limit" }, 429, { "retry-after": "60" });
    }
    let d = await fields(
        req,
        ["/actions/preview", "/actions/submit"].includes(p),
      ),
      name = p.slice(9);
    if(name==="submit" && d.saved_preview){
      const a=await account(req,env),saved=await savedPreview(env,a?.id,d.saved_preview);
      d={...saved.input,preview:saved.preview,attest:d.attest};
    }
    const reviewing=["assess","recuse","rerun-prior-work","process-sealed","decide","review-question","draw-scientific-audit","submit-scientific-audit"].includes(name)?await account(req,env):null;
    const { data, cookie } = reviewing ? await logged(env,reviewing,name,d,()=>action(req, env, name, d, ctx)) : await action(req, env, name, d, ctx);
    if(name==="submit" && data.id){
      data.receipt_url="/contributions/"+url(data.id);
      if(!req.headers.get("accept")?.includes("application/json"))return new Response(null,{status:303,headers:{location:data.receipt_url,"cache-control":"no-store"}});
    }
    if(name==="preview" && (d.save_preview==="yes" || !req.headers.get("accept")?.includes("application/json"))){
      const a=await account(req,env);
      const id=await savePreview(env,a.id,d,data);
      const path="/contribution-preview/"+id;
      if(req.headers.get("accept")?.includes("application/json"))return json({...data,preview_url:path,saved_preview:id},200,{"cache-control":"private,no-store"});
      return new Response(null,{status:303,headers:{location:path,"cache-control":"no-store"}});
    }
    const headers = {"cache-control":"private,no-store",...(cookie ? {"set-cookie":cookie} : {})};
    if (req.headers.get("accept")?.includes("application/json"))
      return json(data, 200, headers);
    if(name==="revoke-agent") return page("Assistant disconnected", heading("Assistant disconnected") +
      "<p>This connection can no longer access your account. Previous submissions stay on file.</p>" +
      link("/account/agents","Manage connections") + " · " + link("/assistants","Connect another assistant"), 200, headers);
    if(name==="claim-document" || name==="claim-maintainer-review")return new Response(null,{status:303,headers:{location:"/records/"+url(data.record)+"/revisions/"+data.revision,"cache-control":"private,no-store"}});
    if(name==="start-github-link" || name==="finish-github-link")return new Response(null,{status:303,headers:{location:"/account/github","cache-control":"private,no-store"}});
    if(name==="draw-scientific-audit" || name==="submit-scientific-audit"){
      if(name==="submit-scientific-audit")await flush(env);
      const location=name==="submit-scientific-audit"?"/records/"+url(data.record)+"/revisions/"+data.revision:"/scientific-audits"+(data.assignment?"":"?empty=1");
      return new Response(null,{status:303,headers:{location,"cache-control":"private,no-store"}});
    }
    if(["ask-record-author","answer-record-author"].includes(name))return new Response(null,{status:303,headers:{location:"/author-correspondence","cache-control":"private,no-store"}});
    if(name==="draw-blind-reading" || name==="submit-blind-reading"){
      const message=name==="draw-blind-reading" && !data.assignment ? "No eligible declaration is available." : data.digest ? "Your reading is sealed for comparison." : data.returned ? "Assignment returned." : "";
      if(!message)return new Response(null,{status:303,headers:{location:"/blind-reading","cache-control":"no-store"}});
      return page("Blind reading",heading("Blind reading")+"<p>"+esc(message)+"</p>"+link("/blind-reading","Return to blind readings"),200,headers);
    }
    if (name === "preview" || name === "mission-preview") {
      const confirm =
        Object.entries(d)
          .map(([k, v]) => hidden(k, v))
          .join("") +
        hidden("preview", data.preview) +
        "<label><input type=checkbox name=attest value=yes required> I can share the prose under CC BY 4.0 and submitted proofs under Apache-2.0.</label>";
      return page(
        name === "preview"
          ? "Contribution preview"
          : "Mission proposal preview",
        heading(
          name === "preview"
            ? "Contribution preview"
            : "Mission proposal preview",
        ) +
          (data.source_notices?.length?"<h2>Sources to check before submission</h2>"+data.source_notices.map(x=>"<p>"+esc(x)+"</p>").join(""):"")+
          dl(data.public_fields) +
          form(
            name === "preview" ? "submit" : "mission-submit",
            confirm,
            "Submit for review",
          ),
      );
    }
    if(name==="rerun-prior-work")return page("Assigned search rerun",heading("Assigned search rerun")+
      "<p>"+esc(data.result.query)+" · "+data.result.results.length+" matching records shown"+(data.result.truncated?" (truncated)":"")+".</p>"+
      data.result.results.map(r=>"<p>"+link("/records/"+url(r.id)+"/revisions/"+r.revision,r.title)+"</p>").join("")+
      "<p>Copy this receipt into your assessment.</p>"+pre(data.replay_receipt)+link("/review-desk","Return to your review"),
      200,{"cache-control":"private,no-store"});
    return page(
      "Contribution desk",
      heading(name === "register" ? "Your account key" : "Contribution desk") +
        (data.personal_key
          ? "<p>Keep this key privately to sign in again.</p>" +
            pre(data.personal_key)
          : dl(data)) +
        link(
          "/contribute" +
            (cookie && d.record ? "?record=" + url(d.record) : ""),
          "Contribution desk",
        ),
      200,
      headers,
    );
  }
  insist(
    req.method === "GET" || req.method === "HEAD",
    "Method not supported",
    405,
  );
  if (u.hostname === "archive.atlas.xeroth.ai" || archivePath.test(p.slice(1)))
    return archive(req, env, p.slice(1));
  if (p === "/downloads")
    return page("Downloads",heading("Downloads") +
      "<p>To follow a claim, start with "+link("/papers","the paper catalogue")+". For offline analysis, use the public archive in a fresh directory.</p>"+
      "<h2>Public record</h2><p>"+link("https://archive.atlas.xeroth.ai/channels/stable.json","Current archive pointer (JSON)")+" · "+
      link("https://github.com/OpenXeroth/xeroth-atlas/blob/main/docs/operations.md","Restore instructions")+"</p>"+
      "<h2>Formal proofs</h2><p>"+link("/proof-returns","Historical proofs and submissions")+" · "+link("/checks/lean","Replay receipts")+" · "+
      link("/api/v1/imports/formalpedia","Formalpedia export and index status (JSON)")+"</p>");
  if (p === "/llms.txt")
    return txt(
      "Xeroth Atlas\nAtlas (https://atlas.xeroth.ai) is a public scientific record run by Xeroth AI Limited. It reads published papers, records each claim with its source location, checks claims by Lean proof or recalculation, and lists reported concerns and their recorded checks.\nPapers: /papers lists every paper Atlas has read; /papers/{arXiv id} shows its claims, their status and reported concerns. Findings: /findings, and as data /api/v1/findings?since={date}. The other pages as data: /api/v1/collections and /api/v1/collections/{arXiv id}.\nWhat a printed result rests on and what rests on it: /api/v1/connections?paper={arXiv id}&result=Theorem 2. One search over papers, claims, errors, missions and theorems: /search and /api/v1/search?q=.\nMissions are open research questions split into milestones that an assistant can work on: /missions, and /api/v1/missions with a brief for each at /api/v1/missions/{id}/brief. Other open work on the papers, such as reading part of one or repairing a false result: /tasks and /api/v1/jobs.\nThe texts that Atlas gives an assistant for each kind of work, with their versions: /instructions. How often each model misses a planted fault: /readers. Every address with its parameters: /openapi.json.\nThe Xeroth Atlas connector serves scientific research only. Use /assistants for setup. Verify the full endpoint with atlas_connection. Stop if this tool is missing or the address differs. To contribute, the researcher adds https://atlas.xeroth.ai/mcp to their assistant’s connector settings, signs in on Atlas and checks the permissions before connecting. The start prompt takes the most useful open piece of work and prepares a draft by default. Only explicit submission permission enables submit, revise, get_submission and my_work. Review access is separate. Without the connector, copy a milestone's task from its page into any chat and submit the evidence on the milestone's page. Check the review decision for each published contribution. A published investigation can still lack referee acceptance for the milestone.\nCalculators: /checks/reported-test checks a printed test statistic and probability; /checks/fisher-exact a two-by-two table; /checks/pooled-counts rounded subgroup and pooled counts. The MCP tools check_reported_test, check_fisher_exact and check_pooled_proportion do the same.\nNever ask to see or print a secret. If a key was pasted into a chat, the researcher revokes it at /account/agents.",
    );
  if (p === "/missions" || p === "/api/v1/missions") {
    const params = new URLSearchParams(sp);
    params.set("limit", sp.get("limit") || "24");
    const result = await query(env, "questions", params);
    const list = await missionList(env, result.results);
    const next = new URLSearchParams(sp);
    next.set("after", result.next || "");
    next.set("snapshot", result.snapshot);
    if (p.startsWith("/api/"))
      return json({
        results: list,
        next: result.next,
        snapshot: result.snapshot,
        propose_url: "https://atlas.xeroth.ai/missions/propose",
        evidence_kinds: evidenceKinds,
        checkpoint: result.checkpoint,
      });
    return missionsPage(list, sp, result.next ? next : null);
  }
  if(p==="/api/v1/task-packs/mission-proposal"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return json(await readMissionProposalPack(env,Object.fromEntries(sp)));
  }
  if (p === "/api/v1/task-pack") return json(await readMilestonePack(env,Object.fromEntries(sp)));
  if (p === "/missions/propose") {
    const a = await account(req, env);
    const anchor = sp.get("record")
      ? (await query(env, "records/" + url(sp.get("record")), sp)).record
      : null;
    if(sp.has("revision"))insist(anchor?.revision===sp.get("revision"),"The mission source revision changed",409);
    const question=sp.get("question") && (await raised(env)).find(q=>q.id===sp.get("question"));
    insist(question || !sp.get("question"),"The map does not raise this question any more",404);
    return proposePage(a, anchor,anchor || question?null:await suggestedSource(env,a),question,await coveredFields(env));
  }
  if (p === "/missions/how") return howPage();
  if (p === "/missions/questions" || p.startsWith("/missions/questions/")) return raisedPage(env, decodeURIComponent(p.slice(20)), sp);
  if (p === "/api/v1/raised-questions" || p.startsWith("/api/v1/raised-questions/")) return json(await raisedApi(env, decodeURIComponent(p.slice(25)), sp));
  const program=/^\/api\/v1\/missions\/([^/]+)\/programs\/([a-f0-9]{64})$/.exec(p);
  if(program) {
    const id=decodeURIComponent(program[1]),rev=sp.get("revision");
    insist(/^urn:xeroth-atlas:question:[a-f0-9-]{36}$/.test(id) && /^[0-9a-f]{64}$/.test(rev||""),"Invalid mission pin",400);
    const result=await query(env,"questions/"+url(id)+"/revisions/"+rev,new URLSearchParams());
    const file=(await missionPrograms(result.record)).find(f=>f.sha256===program[2]);
    insist(file,"Program unavailable",404);
    return new Response(file.text,{headers:{"content-type":"text/plain; charset=utf-8","x-content-type-options":"nosniff",
      "content-disposition":'attachment; filename="'+file.name+'"'}});
  }
  const missionRoute =
    /^\/(api\/v1\/)?missions\/(urn(?::|%3A)xeroth-atlas(?::|%3A)question(?::|%3A)[a-f0-9-]{36})(\/brief|\/assistant)?$/i.exec(
      p,
    );
  if (missionRoute) {
    const id = decodeURIComponent(missionRoute[2]);
    const view = await query(env, "questions/" + url(id), new URLSearchParams());
    const m = await missionView(env, view);
    if (missionRoute[3] === "/assistant") {
      insist(!missionRoute[1],"Unknown mission resource",404);
      const step=m.milestones.find(x=>x.id===sp.get("milestone"));
      insist(step,"Unknown milestone",404);
      // All evidence kinds share this exact record and its resolved public sources.
      const sources=await publicSources(env,view.record);
      const packs=await Promise.all(step.evidence.map(kind=>milestonePack(view.record,step.id,kind,sources)));
      return assistantMilestonePage(m,step.id,packs);
    }
    if (missionRoute[3]) return txt(missionBrief(m));
    if (missionRoute[1]) return json(m);
    return missionPage(m, await account(req, env));
  }
  if (p === "/review-desk/draws") {
    const a=await account(req,env);
    insist(a?.role==="editor","Editor account required",403);
    await prepareRefereeDrawHistory(env);
    const history=await privateDrawPage(env,a,sp);
    const holds=await pendingPairAudits(env,a,Number(sp.get("audit_after")||0));
    const month=new Date().toISOString().slice(0,7);
    const pair=sp.has("first") ? await editorPairHistory(env,a,sp) : null;
    return page("Referee assignment history",heading("Referee assignment history")+
      (history.reciprocal_check ? "" : "<p>The automatic reciprocal-pair check is awaiting operator configuration.</p>")+
      "<p>Each draw records who could take the open seats at that instant. Monthly comparisons exclude planted controls. A verdict enters the comparison after both referees seal their reports.</p>"+
      (holds.results.length ? "<h2>Restricted pairs and certificate audits</h2><ul>"+holds.results.map(h=>
          "<li>"+link("/review-desk/draws?"+new URLSearchParams({first:h.first,second:h.second,month:h.month}),h.first+" · "+h.second)+
          " · "+esc(String(h.certificates-h.checked))+" of "+esc(String(h.certificates))+" awaiting audit</li>").join("")+"</ul>"+
          (holds.next ? link("/review-desk/draws?audit_after="+holds.next,"More restricted pairs") : "") : "<p>No pairs restricted.</p>")+
      (pair ? pre(pair)+pair.certificate_audits.filter(x=>!x.disposition).map(x=>
        "<p>"+link("/records/"+url(x.record)+"/revisions/"+x.revision,"Inspect the scientific record")+
        " · "+link("/api/v1/certificates/"+x.contribution+"/manifest.json","Acceptance manifest")+"</p>"+
        form("audit-pair-certificate",hidden("first",pair.first)+hidden("second",pair.second)+hidden("revision",x.revision)+hidden("contribution",x.contribution)+
          '<label>Audit outcome<select name="outcome"><option value="supported">Supported</option><option value="requires_correction">Requires correction</option></select></label>'+
          field("evidence","Evidence inspected and reason",true),"Record certificate audit")).join("") : "")+"<ul>"+history.results.map(draw=>"<li>"+esc(draw.drawn_at)+" · "+esc(draw.field)+" · "+
        draw.selected.map(id=>link("/review-desk/draws?"+new URLSearchParams({first:draw.owner,second:id,month:draw.drawn_at.slice(0,7)}),id)).join(", ")+
        " drawn from "+esc(String(draw.eligible.length))+" eligible for "+esc(draw.draft)+"</li>").join("")+"</ul>"+
      (history.next ? link("/review-desk/draws?after="+history.next,"Next draws") : "")+
      '<form method="get"><label>First account<input name="first" required></label><label>Second account<input name="second" required></label><label>Calendar month<input type="month" name="month" required value="'+month+'"></label><button>Compare both directions</button></form>',200,{"cache-control":"private,no-store"});
  }
  if (p === "/api/v1/desk/referee-draws" || p === "/api/v1/desk/referee-pair" || p === "/api/v1/desk/referee-pair-audits") {
    const a=await account(req,env);
    insist(a?.role==="editor","Editor account required",403);
    await prepareRefereeDrawHistory(env);
    if(p.endsWith("referee-pair-audits"))return json(await pendingPairAudits(env,a,Number(sp.get("after")||0)),200,{"cache-control":"private,no-store"});
    return json(p.endsWith("referee-pair") ? await editorPairHistory(env,a,sp) : await privateDrawPage(env,a,sp),200,{"cache-control":"private,no-store"});
  }
  if (p === "/api/v1/desk/queue") {
    const a = await account(req, env);
    return json(await reviewPage(env, a, false, sp.get("after") || "", Number(sp.get("limit") ?? 50)));
  }
  if (p === "/certificates" || p === "/api/v1/certificates") return certificateRegister(req,env);
  const certificate = /^\/api\/v1\/certificates\/([a-f0-9]{64})\/manifest[.]json$/.exec(p);
  if (certificate) {
    const receipt = await publicAcceptance(env,certificate[1]);
    return new Response(receipt.bytes,{headers:{"content-type":"application/json; charset=utf-8",
      "x-atlas-sha256":receipt.digest,"cache-control":"no-cache"}});
  }
  if (p === "/my-certificates" || p === "/account/certificates") {
    const a=await account(req,env);
    if (!a) return page("Your certificates",heading("Your certificates")+login(env,"",true));
    const rows=await myCertificates(env,a);
    const transactions = rows.length ? await certificateTransactions(env,a) : new Map();
    const claims = rows.length ? await claimStatuses(env,a) : new Map();
    return page("Your certificates",heading("Your certificates")+
      (rows.length ? rows.map(r => {
        const claim=claims.get(r.contribution);
        const open=!r.proof_award_hold && ((r.mode==="test" && env.PREVIEW_KEY && env.CERTIFICATE_CHAIN_ID==="84532") ||
          (r.mode==="live" && env.CERTIFICATE_CHAIN_ID==="8453"));
        const lapsed=claim?.status==="expired";
        const fields=hidden("contribution",r.contribution);
        return "<section><h2>"+link("/records/"+url(r.record)+"/revisions/"+r.revision,r.title || "Read the accepted contribution")+"</h2>"+
          dl({field:r.field,contribution:r.contribution,revision:r.revision,network:r.mode==="test"?"Base Sepolia":"Base"})+
          link("/api/v1/certificates/"+r.contribution+"/manifest.json","Certificate acceptance manifest")+" · "+
          link("/releases/"+r.publication+"/manifest.json","Publication receipt")+
          (transactions.get(r.contribution)||[]).map(tx=>"<p>"+link(explorerTx(tx.chain,tx.tx_hash),
            (tx.role==="recorder"?"Acceptance record":"Certificate claim")+" · "+tx.status)+"</p>").join("")+
          (env.ownerRehearsalScreening===true?"<p>Owner test screening uses synthetic names. Atlas Test Contributor clears the test. Atlas Test Hold places the claim on hold.</p>":"")+
          (claim ? dl({claim:lapsed?"expired":claim.status.replaceAll("_"," "),wallet:claim.wallet,expires:new Date(claim.deadline*1000).toISOString()}) : "")+
          (claim && !lapsed ? "<p>"+esc(claimProgress(claim,(transactions.get(r.contribution)||[]).find(t=>t.role!=="recorder")))+"</p>" : "")+
          (claim?.waiting_on_atlas && !lapsed ? "<p>Screening is waiting on Atlas, not on you. A sanctions list Atlas must keep up to date is unavailable. That is Atlas's to fix, and you need not do anything. Use Check screening status later.</p>" : "")+
          (open && (!claim || claim.status==="prepared" || lapsed)
            ? '<form data-certificate-claim="prepare" method="post" action="/actions/certificate-prepare">'+fields+
              '<label>Legal name<input name="legal_name" required maxlength="200" autocomplete="name"></label>'+
              '<label>Date of birth (kept private, used only for sanctions screening)<input name="date_of_birth" type="date" required autocomplete="bday"></label>'+
              '<label>Country of residence (two-letter code)<input name="residence" required maxlength="2" autocomplete="country"></label>'+
              '<label>Residence region code, if applicable<input name="region" maxlength="12"></label>'+
              '<p>A claim stays open for '+claimWindow/86400+' days after you sign it. Atlas records your accepted work and mints the certificate into your wallet within that time. If it lapses, nothing is lost: prepare a new claim.</p>'+
              '<label><input type="checkbox" name="terms" value="yes" required> '+esc(claimTerms)+'</label>'+
              '<button>Connect wallet and sign claim</button><output role="status"></output></form>' : "")+
          (open && claim?.status==="awaiting_screening" && !lapsed ?
            '<form data-certificate-claim="screen" method="post" action="/actions/certificate-screen">'+fields+hidden("id",claim.id)+
            '<button>Check screening status</button><output role="status"></output></form>' : "")+
          (open && claim && !lapsed && ["prepared","awaiting_screening","ready_to_mint"].includes(claim.status) ?
            '<form data-certificate-claim="cancel" method="post" action="/actions/certificate-cancel">'+fields+hidden("id",claim.id)+
            '<button>Cancel claim request</button><output role="status"></output></form>' : "")+
          (r.proof_award_hold ? "<p>This proof predates target qualification. Its original scientific decision is preserved. Certificate claims are on hold.</p>" : !open ? "<p>Claims on this network are closed. Your entitlement is recorded.</p>" : "")+"</section>";
      }).join("")+'<script src="/certificate-claim.js" defer></script>' :
        "<p>You have no accepted contributions with a certificate entitlement.</p>"),200,{
          "cache-control":"private,no-store",
          "content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        });
  }
  if (p === "/api/v1/desk/certificates") {
    return json({results:await myCertificates(env,await account(req,env))});
  }
  if (p === "/api/v1/desk/mine") {
    return json(await submissionHistory(env, await account(req, env), sp.get("after"), Number(sp.get("limit") ?? 100)));
  }
  if (p === "/api/v1/return-schema.json") return json(returnSchema);
  if (p === "/api/v1/account") {
    const a = await account(req, env);
    insist(a, "Sign in to view your account", 401);
    return json(a);
  }
  if (/^\/aether(?:\/|$)/.test(p)) {
    u.pathname = p.replace(/^\/aether/, "/collections");
    return Response.redirect(u.href, 308);
  }
  if (p === "/papers") return papersPage(env, sp);
  if (/^\/papers\/[^/]+$/.test(p)) return paperPage(env, decodeURIComponent(p.slice(8)), sp);
  if (p === "/findings") return findingsPage(env, sp);
  if (p === "/search") return searchPage(env, sp);
  if (p === "/api/v1/search") return json(await searchAll(env, sp));
  if (p === "/tasks") return tasksPage(env, sp);
  if (p === "/api/v1/jobs") return json(await jobsApi(env, sp));
  if (p === "/instructions" || /^\/instructions\/[a-z0-9-]+$/.test(p)) return instructionsPage(env, p.slice(14));
  if (p === "/api/v1/instructions" || /^\/api\/v1\/instructions\/[a-z0-9-]+$/.test(p)) return json(await instructionsApi(env, p.slice(21)));
  if (p === "/readers") return readersPage(env);
  if (p === "/api/v1/readers") return json(await readers(env));
  if (p === "/api/v1/connections") return json(await dependencies(env, { paper: sp.get("paper") || "", result: sp.get("result") || "", direction: sp.get("direction") }));
  if (p === "/take-part") return takePartPage();
  if (p === "/about") return aboutPage();
  // A paper's address from before the papers pages leads to its paper page; its working files stay at ?view=files.
  // Collection pages from before the papers pages lead to the paper pages; the JSON API stays at /api/v1/collections.
  if (/^\/(collections|aether)(\/[^/]+)?$/.test(p) && ["GET", "HEAD"].includes(req.method)) {
    const slug = p.split("/")[2];
    const keep = new URLSearchParams([...sp].filter(([k]) => (slug ? ["record", "view", "download", "snapshot"] : ["q"]).includes(k)));
    return Response.redirect(u.origin + "/papers" + (slug ? "/" + slug : "") + ([...keep].length ? "?" + keep : ""), 308);
  }
  const corpusRoute =
    /^\/(api\/v1\/)?(?:collections|aether)(?:\/([^/]+))?$/.exec(p);
  if (corpusRoute) {
    const slug = corpusRoute[2] && decodeURIComponent(corpusRoute[2]);
    return json(await collection(env, sp, slug));
  }
  const sourcesRoute = /^\/api\/v1\/proof-sources\/([a-f0-9]{40})\/([a-f0-9-]{36})(?:\/(statement\.lean|submissions)\b(?:\/([a-f0-9-]{36})\/(original\.lean|exported\.lean))?)?$/.exec(p);
  if (sourcesRoute) {
    const [,snapshot,id,kind,submission,variant]=sourcesRoute;
    insist((kind==="submissions")===Boolean(submission),"Unknown proof source path",404);
    insist(req.method==="GET" || req.method==="HEAD","Use GET",405);
    return proofSource(env,snapshot,id,kind,submission,variant);
  }
  const submissionRoute=/^\/(api\/v1\/)?proof-submissions\/([a-f0-9-]{36})$/.exec(p);
  if(submissionRoute){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    const found=await requireHistoricalSubmission(env,submissionRoute[2]);
    return submissionRoute[1]?json(found):Response.redirect(found.record,302);
  }
  const returnsRoute =
    /^\/(api\/v1\/)?proof-returns(?:\/([a-f0-9-]{36}))?$/.exec(p);
  if (returnsRoute) {
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    const data = await proofReturns(env, sp, returnsRoute[2]);
    if (!returnsRoute[1] && !data.record) return proofPage(data,sp);
    if (data.record) {
      if (env.PUBLISHED_ARCHIVE || env.REFERENCE_MODE==="upstream") {
        try {
          if(await sourceAvailable(env,data.record.id)) {
            data.source_files=sourcePath(data.record.id);
          } else {
            data.source_files_status="absent from licensed export";
          }
        } catch (err) {
          if (err.status!==503) throw err;
          data.source_files_status="archive unavailable";
        }
      }
      if (!returnsRoute[1]) return proofPage(data,sp);
      const generation = await observedExport(env);
      if (generation) {
        try {
          data.catalogue = await catalogueReturn(env,generation,data.record);
        } catch (e) {
          if (e.status !== 503) throw e;
          data.catalogue = {snapshot:generation.snapshot,matched:null,availability:"index_pending"};
        }
      }
      data.related_questions = await all(
        env,
        `WITH RECURSIVE users(id,revision) AS (
        SELECT id,revision FROM revisions WHERE kind='statement' AND json_extract(body,'$.content.formal.theorem_id')=? AND json_extract(body,'$.content.formal.environment.mathlib')=?
        UNION SELECT e.id,e.revision FROM users u JOIN relations e ON e.target=u.id AND e.consumed=u.revision WHERE e.type IN ('explores','requires','interprets','proves','disproves','answers'))
        SELECT v.id,v.revision,v.title FROM users JOIN heads USING(id,revision) JOIN revisions v USING(id,revision) WHERE v.kind='question' ORDER BY v.id`,
        data.record.id,
        data.record.environment,
      );
      const native = await first(
        env,
        `SELECT v.id FROM heads h JOIN revisions v USING(id,revision)
        WHERE v.kind='statement' AND json_extract(v.body,'$.content.formal.theorem_id')=?
        AND json_extract(v.body,'$.content.formal.environment.mathlib')=? LIMIT 1`,
        data.record.id,
        data.record.environment,
      );
      if (native) data.atlas_record = native.id;
      else if (env.REFERENCE_MODE === "upstream") {
        const library = await currentLibrary(env);
        const item = await formalTarget(
          env,
          library.snapshot,
          data.record.environment,
          data.record.id,
        );
        if (item) data.atlas_record = item.atlas_id;
      }
    }
    if (!data.record && sp.get("mission") && (env.PUBLISHED_ARCHIVE || env.REFERENCE_MODE === "upstream")) {
      data.mission = await historicalMission(env, sp.get("mission"));
    }
    return json(data);
  }
  if (p === "/api/v1/library/current") return json(await currentFormalSearch(env,sp));
  if (p === "/api/v1/library/live") return json(await latestTheorems(env, sp));
  if (p === "/api/v1/library") return json(await librarySearch(env, sp));
  if (p === "/api/v1/records") {
    const [records, research] = await Promise.all([
      query(env, "records", sp),
      corpus(env, new URLSearchParams({ q: sp.get("q") || "" })),
    ]);
    const collections = {
      url: "/api/v1/collections",
      snapshot: research.snapshot,
      counts: research.counts,
      families: research.families,
      matching_collections: research.total,
    };
    return json({ ...records, collections });
  }
  if (p === "/api/v1/questions") return json(await query(env, "questions", sp));
  if (p.startsWith("/api/v1/")) return json(await query(env, p.slice(8), sp));
  if (p === "/") return homePage(env);
  if (p === "/missions/new") {
    const chosen =
      sp.get("record") || (await query(env, "questions", sp)).results[0]?.id;
    insist(chosen, "Choose a question", 404);
    const r = (await query(env, "questions/" + url(chosen), sp)).record;
    const base = hidden("record", r.id) + hidden("revision", r.revision);
    return page(
      "Mission sources",
      heading("Mission sources") +
        "<p>" + esc(r.content.title) + "</p>" +
        link("/missions/propose?record=" + url(r.id), "Propose an Atlas mission") +
        "<h2>Link existing public work</h2>" +
        link("/api/v1/questions/" + url(r.id) + "/package?captain=existing", "Download the pinned package") +
        form("mission", base + hidden("captain", "existing") +
          "<label>Atlas or historical mission permalink<input type=url name=mission></label><label>Public theorem UUID<input name=target></label><label>Full Mathlib revision<input name=environment></label>",
          "Verify and link public work"),
    );
  }
  if (p.startsWith("/missions/"))
    return page(
      "Public mission or target",
      heading("Public mission or target") +
        dl(await query(env, p.slice(1), sp)),
    );
  if (/^\/(records|questions|investigations|proofs)\//.test(p)) {
    const alias = await first(env, "SELECT id FROM aliases WHERE path=?", p);
    if (alias) {
      u.pathname = "/records/" + url(alias.id);
      return Response.redirect(u.href, 302);
    }
    const md = p.endsWith(".md"),
      v = await query(env, (md ? p.slice(0, -3) : p).slice(1), sp);
    if (md) {
      insist(v.record, "Unknown brief", 404);
      return txt(markdown(v.record, v));
    }
    return page(
      atlasText(v.record?.content.title || v.target?.title || "Record"),
      showRecord(v),
    );
  }
  if (p.startsWith("/draft-files/")) {
    const [, , id, h] = p.split("/");
    return privateFile(env, await account(req, env), id, h);
  }
  if(["/account/github","/account/github/review","/account/github/challenge.txt"].includes(p)){
    insist(req.method==="GET","Use GET",405);
    const a=await account(req,env),headers={"cache-control":"private,no-store","referrer-policy":"same-origin"};
    if(!a)return page("GitHub account",login(env),401,headers);
    if(p.endsWith("/review")){
      const {evidence,status}=await inspectPullReview(env,Number(sp.get("pull")),Number(sp.get("review")));
      const labels={self_review:"The reviewer contributed to this pull request. It cannot earn maintainer-review credit.",
        reviewed_commit_unavailable:"The reviewed commit could not be recovered from this pull request.",
        unresolved_authorship:"The complete set of contributors could not be established.",
        attributed:"The review and contributors are identifiable. A claim also checks the reviewer's linked account, appointment and related accounts."};
      return page("Inspect a GitHub review",heading("Inspect a GitHub review")+"<p>"+esc(labels[status])+"</p>"+
        link("https://github.com/OpenXeroth/xeroth-atlas/pull/"+evidence.pull+"#pullrequestreview-"+evidence.review,"Open the submitted GitHub review")+
        dl({reviewed_commit:evidence.reviewed_commit,submitted:evidence.submitted_at,review:evidence.state}),200,headers);
    }
    const {linked,challenge}=await linkedGitHub(env,a);
    if(p.endsWith(".txt")){
      insist(challenge,"Request a fresh challenge",404);
      return new Response(challenge.message,{headers:{...headers,"content-type":"text/plain; charset=utf-8","content-disposition":'attachment; filename="atlas-github-challenge.txt"'}});
    }
    const start=form("start-github-link",field("login","GitHub username"),"Request a challenge");
    return page("GitHub account",heading("GitHub account")+'<form method="get" action="/account/github/review">'+field("pull","Atlas pull request number")+field("review","GitHub review ID")+'<button>Inspect a submitted review</button></form>'+(linked ? "<p>Linked to "+link("https://github.com/"+encodeURIComponent(linked.login),linked.login)+".</p>"+form("claim-document",field("pull","Merged Atlas pull request number")+field("path","Merged document path")+
        '<label><input type="checkbox" name="licence" value="yes" required> Publish the attribution of my contribution and its merged documentation.</label>',"Claim merged documentation")+form("claim-maintainer-review",field("pull","Atlas pull request number")+field("review","Submitted GitHub review ID")+
        '<label><input type="checkbox" name="licence" value="yes" required> Publish my attribution and the text of my GitHub review and inline comments under CC BY 4.0.</label>',"Claim maintainer review") :
      (challenge ? "<p>Use an Ed25519 key registered on "+esc(challenge.login)+" to sign this file within 15 minutes. Keep your private key on your own computer.</p>"+
        link("/account/github/challenge.txt","Download the challenge")+pre("ssh-keygen -Y sign -n atlas-github-account-v1 -f ~/.ssh/id_ed25519 atlas-github-challenge.txt")+
        form("finish-github-link",'<label>Paste the contents of atlas-github-challenge.txt.sig<textarea name="signature" required></textarea></label>',"Verify GitHub account") : "")+start),200,headers);
  }
  if (p === "/account") {
    const signed=await account(req,env);
    if(!signed && emailLinks(env) && u.origin===env.NATIVE_ORIGIN)return loginPage(req,env);
    return submissionsPage(signed,env,sp.get("after"),login(env));
  }
  if (p === "/account/agents") {
    const signed = await account(req,env);
    if (!signed) return new Response(null, {status:302, headers:{
      location:"/account?next=%2Faccount%2Fagents", "cache-control":"private,no-store"
    }});
    return agentPage(env,signed);
  }
  if (p === "/contribute") {
    const a = await account(req, env);
    if (!a)
      return page(
        "Contribute",
        login(env,contributionTask(sp)),
      );
    const edit = sp.get("revise")
      ? await first(
          env,
          "SELECT id,nonce,proposal,feedback,status FROM drafts WHERE id=? AND owner=? AND status IN ('revision requested','received')",
          sp.get("revise"),
          a.id,
        )
      : null;
    const old = edit ? JSON.parse(edit.proposal) : {};
    insist(!sp.has("revise") || edit && (edit.status==="revision requested" || needsReviewField(edit.status,old)), "No editable submission", 404);
    if(old.mode==="mission")return reviseMission(edit,old);
    const id =
      (old.new_source ? "new" : old.target?.id) ||
      sp.get("record");
    const revision=old.target?.revision || sp.get("revision");
    insist(!revision || /^[0-9a-f]{64}$/.test(revision),"Invalid target revision");
    const r = !id || id==="new" ? null : (await query(env,"records/"+url(id)+(revision?"/revisions/"+revision:""),sp)).record;
    const challenge=r && (old.scientific_challenge || sp.get("task_type")==="33") ? await challengeSource(env,r) : null;
    insist(sp.get("task_type")!=="33" || challenge,"Select a published and accepted contribution",409);
    let metadata=null;
    if(r && (old.metadata_correction || sp.get("task_type")==="35")){
      const key=old.metadata_correction ? old.metadata_correction.field+"."+old.metadata_correction.index : sp.get("metadata_field")||"title.0";
      const selected=metadataFields(r.content).find(m=>m.field+"."+m.index===key);
      insist(selected,"Unknown metadata field",422);
      const last=(await metadataFor(env,r,Number.MAX_SAFE_INTEGER)).find(m=>m.field===selected.field && m.index===selected.index);
      metadata={...selected,key,value:last?.value??selected.value,previous:last?.revision||""};
    }
    const statementSource=r?.content.source_claim && (sp.get("task_type")==="5" || old.formal_statement) ? r.content.source_claim : null;
    let attachedPassage=old.source_passage;
    if(statementSource && !attachedPassage) {
      const h=statementSource.receipt_sha256;
      const object=await env.ARCHIVE.get("objects/sha256/"+h.slice(0,2)+"/"+h);
      insist(object,"The recorded source attachment is unavailable",503);
      const raw=await object.arrayBuffer();
      insist(await sha(raw)===h,"The recorded source attachment changed",503);
      attachedPassage=JSON.parse(new TextDecoder().decode(raw));
    }
    const steps=r?.kind==="question" ? milestonesOf(r,await statementsOf(env,r)) : [], toState=steps.filter(m=>m.unstated);
    const selectedStep=steps.find(x=>x.id===sp.get("milestone"));
    const replayStep=steps.find(x=>x.id===(old.milestone?.id || sp.get("milestone")));
    const replayInterface=(old.milestone?.evidence_kind || sp.get("evidence_kind") || "calculation")==="calculation" && calculationInterface(r,replayStep);
    const replayText=replayInterface && interfaceText(replayInterface);
    const milestoneOnly=selectedStep && !edit && !sp.has("task_type");
    const checkNumber=old.claim_check?.number || (sp.get("task_type")==="claim_check" ? Number(sp.get("claim_number")) : null);
    const checking=checkNumber && r && statements(r)[checkNumber-1];
    if(old.claim_check || sp.get("task_type")==="claim_check")insist(checking,"Choose a claim on the published revision",422);
    const earlierGaps=r?.kind==="question" ? await missionGaps(env,r) : [];
    const following = await all(
      env,
      "SELECT r.id,r.title,r.kind,r.seq,EXISTS(SELECT 1 FROM qualified_heads q WHERE q.id=r.id AND q.revision=r.revision) AS needs_review FROM followers f JOIN heads h ON h.id=f.record JOIN revisions r ON r.id=h.id AND r.revision=h.revision WHERE f.account=? ORDER BY r.seq DESC LIMIT 50",
      a.id,
    );
    const {results: pending, next: nextSubmission} = await submissionHistory(env, a, sp.get("submission_after"), 30, true);
    const historyParams = new URLSearchParams(sp);
    if (nextSubmission) historyParams.set("submission_after", nextSubmission);
    return page(
      "Contribute",
      heading("Contribute a finding") + (!edit && !sp.has("record") ? '<p><a class=button href=/assistants>Connect an AI assistant</a></p>' : "") + link("/author-correspondence","Your author correspondence")+" · "+ (a.role==="contributor"?link("/blind-reading","Read an anonymous Lean declaration")+" · ":"")+ link("/account","Your submissions")+" · "+link("/account/passkeys","Manage passkeys")+" · "+link("/account/agents","Manage assistants")+" · "+link("/account/github","Link your GitHub account") +
        (!id ? "<p>"+link("/missions","Choose a mission and milestone")+" · "+link("/contribute?record=new","Start from a new source")+"</p>" : (
        (selectedStep?"<h2>"+esc(selectedStep.title)+"</h2><p>Mission: "+link("/missions/"+url(r.id),atlasText(r.content.title))+" · "+esc(selectedStep.id)+"</p>":"")+
        (r
          ? "<p>Working from " + entry(r.id, atlasText(r.content.title))
          : "<p>Starting an investigation from a cited source") +
        " as " +
        esc(a.credit) +
        ".</p>" +
        (r
          ? "<p>" +
            link(
              "/contribute?record=new",
              "Start an investigation from a new source",
            ) +
            "</p>"
          : "") +
        form(
          "preview",
          (edit
            ? "<p>" +
              esc(edit.feedback) +
              ". Reattach any files for this revision.</p>" +
              hidden("revise", edit.id) +
              hidden("previous", edit.nonce)+field("revision_response","How you corrected or rebutted each objection",true,"",false)
            : "") +
            (checking ? "<h2>Check claim "+checkNumber+"</h2><blockquote>"+esc(checking)+"</blockquote>"+
              "<p>Use the evidence URL and locator to identify the exact source version and passage. Explain your check, assumptions and any correction. This is a separate investigation. It does not complete a milestone or change the original record.</p>"+
              '<label><input type="radio" name="task_type" value="claim_check" checked> Submit this claim check</label>'+
              hidden("claim_number",String(checkNumber))+(subject(r.content.field)?"":subjectField("claim_field","Research field",old.field))+
              '<label>What does the evidence show?<select name="claim_outcome"><option value="">Choose</option>'+
              outcomes.map(x=>'<option value="'+x+'"'+(old.claim_check?.outcome===x?' selected':'')+'>'+esc(x)+'</option>').join("")+'</select></label>' : "")+
            hidden("target", r?.id || "new") +
            (r
              ? hidden("revision", r.revision) + (r.kind === "source" && !checking && !subject(r.content.field) ? subjectField("field", "Research field", old.field) : "")
              : field("field", "Research field. " + fieldAdvice(await coveredFields(env)), false, old.field || "")) +
            "<label>Contribution type<select name=mode><option value=investigation>Investigation</option><option value=correction"+(old.mode==="correction"?" selected":"")+">Correction</option></select></label>" +
            (r?.kind === "question"
              ? "<label>Mission milestone<select name=milestone><option value=''>No single milestone</option>" +
                steps
                  .map(
                    (m) =>
                      '<option value="' +
                      m.id +
                      '"' +
                      ((old.milestone?.id || sp.get("milestone")) === m.id
                        ? " selected"
                        : "") +
                      ">" +
                      esc(m.id + ". " + m.title) +
                      "</option>",
                  )
                  .join("") +
                "</select></label><label>Kind of evidence<select name=evidence_kind><option value=''>Choose for a milestone</option>" +
                Object.entries(evidenceKinds).filter(([k])=>!selectedStep || selectedStep.evidence.includes(k))
                  .map(
                    ([k, label]) =>
                      '<option value="' +
                      k +
                      '"' +
                      ((old.milestone?.evidence_kind || sp.get("evidence_kind")) === k ? " selected" : "") +
                      ">" +
                      esc(label) +
                      "</option>",
                  )
                  .join("") +
                "</select></label>"+(replayText?"<p>"+esc(replayText)+"</p>":"")+(steps.some(m=>m.evidence.includes("experiment")) ?
                  '<details'+(sp.get("evidence_kind")==="experiment" || old.experiment ? " open":"")+'><summary>Register a computational experiment</summary><p>Describe your prediction under finding, your protocol under method, and uncertainty under limitations. Attach one Python program. Print the quantity, value and unit on one tab-separated line. Atlas records the registration time and runs it twice. A contrary result can be accepted.</p>'+
                  field("experiment_quantity","Quantity as printed",false,old.experiment?.quantity||"",false)+field("experiment_prediction","Predicted decimal, at the planned precision",false,old.experiment?.printed||"",false)+field("experiment_unit","Unit as printed",false,old.experiment?.unit||"",false)+"</details>":"")+gapFields(old.gap)+(earlierGaps.length
                  ? "<details open><summary>Resolve an earlier obstacle</summary><ul>"+earlierGaps.map(g=>"<li>"+esc(g.milestone)+" · "+link("/records/"+url(g.id),g.title)+"</li>").join("")+"</ul>"+
                    '<label>What happened?<select name="gap_outcome"><option value="">Choose if completing the affected milestone</option><option value="supplied">The missing input or clarification was supplied</option><option value="refuted">The original task was already possible</option></select></label>'+
                    '<label>Evidence of what changed since the original decision<textarea name="gap_explanation">'+esc(old.gap_resolution?.explanation||"")+'</textarea></label><label>Versioned evidence URL<input name="gap_evidence" type="url" value="'+esc(old.gap_resolution?.source||"")+'"></label></details>' : "")
              : "") +
            field("title", "Title", false, old.title || "") +
            field(
              "finding",
              "Scientific finding or suggested correction",
              true,
              (selectedStep || old.milestone ? splitResult(old.body).finding : old.body || ""),
            ) +
            field("method", "Method and assumptions", true, old.method || "") +
            field(
              "evidence",
              sp.has("milestone")?"Public HTTPS evidence link (optional with an attached file)":"Public HTTPS evidence link",
              false,
              old.source || (statementSource ? "https://arxiv.org/abs/"+statementSource.paper : toState.length && sp.get("task_type")==="5" ? "https://atlas.xeroth.ai/missions/"+url(r.id) : ""),!sp.has("milestone"),
            ) +
            field(
              "locator",
              "Version and source locator",
              false,
              old.locator || (statementSource ? "Original source passage at UTF-8 byte "+statementSource.offset : toState.length && sp.get("task_type")==="5" ? "Mission revision "+r.revision : ""),
            ) +
            (milestoneOnly ? "" : '<details'+(old.source_claim || sp.get("task_type")==="1"?' open':'')+'><summary>Record one claim from a paper</summary><label><input type="radio" name="task_type" value="1"'+(old.source_claim || sp.get("task_type")==="1"?' checked':'')+'> Submit this finding as one source-bound claim</label>'+
            hidden("claim_pack_sha256",(await sourceClaimPack()).sha256)+
            field("claim_conditions","Conditions stated by the paper",true,old.source_claim?.conditions||"",false)+
            field("claim_definitions","Definitions needed to interpret the claim",true,old.source_claim?.definitions||"",false)+
            field("claim_units","Units, including dimensionless quantities",false,old.source_claim?.units||"",false)+
            field("claim_regime","Range or regime where the claim applies",true,old.source_claim?.regime||"",false)+
            '<p>Attach the exact source passage below.</p></details>'+
            '<details'+(old.reading_gap || sp.get("task_type")==="2"?' open':'')+'><summary>Record a reading gap</summary><label><input type="radio" name="task_type" value="2"'+(old.reading_gap || sp.get("task_type")==="2"?' checked':'')+'> Submit this finding as a gap in the paper reading</label>'+
            hidden("reading_pack_sha256",(await readingGapPack()).sha256)+
            '<label>Reason<select name="reading_gap_kind"><option value="">Choose a reason</option>'+[["figure_only","Value shown only in a figure"],["undefined_symbol","Undefined symbol"]].map(([k,t])=>'<option value="'+k+'"'+(old.reading_gap?.kind===k?' selected':'')+'>'+t+'</option>').join("")+'</select></label>'+
            field("reading_item","Quantity or symbol",false,old.reading_gap?.item||"",false)+
            field("reading_locator","Figure, panel or first use of the symbol",false,old.reading_gap?.locator||"",false)+
            field("reading_search","Where you searched and what you found",true,old.reading_gap?.search||"",false)+
            field("reading_limit","What the available material leaves unresolved",true,old.reading_gap?.limit||"",false)+
            '<p>Attach a verified passage from the figure caption or symbol’s use below.</p></details>'+
            (r?.content.error_report ? '<details'+(old.scientific_correction || sp.get("task_type")==="20"?' open':'')+'><summary>Correct the reported statement</summary><label><input type="radio" name="task_type" value="20"'+(old.scientific_correction || sp.get("task_type")==="20"?' checked':'')+'> Submit a corrected statement for fidelity review</label>'+
              hidden("correction_pack",(await scientificCorrectionPack()).sha256)+hidden("correction_error_sha256",r.content.error_report.sha256)+
              '<blockquote>'+esc(r.content.error_report.quote)+'</blockquote><p>'+esc(r.content.error_report.argument)+'</p>'+
              link("/records/"+url(r.content.error_report.target.id)+"/revisions/"+r.content.error_report.target.revision,"Read the original revision")+
              '<p>Give the full replacement in the finding, its derivation in the method, and its conditions in the limitations.</p></details>' : "")+
            (r ? '<details'+(challenge || old.error_report || sp.get("task_type")==="18"?' open':'')+'><summary>'+ (challenge ? "Challenge the accepted result" : "Report an error")+'</summary>'+
              (challenge ? '<label><input type="radio" name="task_type" value="33" checked> Submit a challenge to this acceptance</label>'+
                link(challenge.contribution ? "/api/v1/certificates/"+challenge.contribution+"/manifest.json" : "/records/"+url(r.id)+"/revisions/"+r.revision,"Read the original acceptance")+hidden("challenged_acceptance",challenge.manifest_sha256)+
                hidden("challenge_pack",(await challengePack()).sha256)+field("challenge_consequence","Which conclusions change if the objection is upheld?",true,old.scientific_challenge?.consequence||"",false) :
                '<label><input type="radio" name="task_type" value="18"'+(old.error_report || sp.get("task_type")==="18"?' checked':'')+'> Report an error in this revision</label>')+
              hidden("error_pack",(await errorReportPack()).sha256)+(subject(r.content.field)?"":subjectField("error_research_field","Research field",old.field))+
              '<label>Evidence<select name="error_kind">'+[["reasoned_argument","A written argument"],["numerical_recheck","A calculation that contradicts it"],["lean_counterexample","A counterexample checked in Lean"]].map(([k,label])=>'<option value="'+k+'"'+(old.error_report?.kind===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label>'+
              '<details'+(old.error_report?.counterexample?" open":"")+'><summary>For a counterexample in Lean</summary><p>State in Lean that the printed claim is false, with every condition that the source prints and no others. End the theorem with := by sorry. Attach the file that proves it.</p>'+
              field("error_lean_theorem","Full name of the theorem",false,old.error_report?.counterexample?.theorem||"",false)+field("error_lean_statement","The Lean statement",true,old.error_report?.counterexample?.source||"",false)+
              '<label>Lean library<select name="error_lean_environment">'+[["standard","Lean alone"],["mathlib","Lean with Mathlib"]].map(([k,label])=>'<option value="'+k+'"'+(old.error_report?.counterexample?.profile===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label></details>'+
              '<label>Source field<select name="error_field">'+(await errorReportPack()).body.fields.filter(k=>typeof r.content[k]==="string").map(k=>'<option'+(old.error_report?.field===k?' selected':'')+'>'+k+'</option>').join("")+'</select></label>'+
              '<details><summary>Read the original text</summary>'+pre(Object.fromEntries((await errorReportPack()).body.fields.filter(k=>typeof r.content[k]==="string").map(k=>[k,r.content[k]])))+'</details>'+
              field("error_quote","Exact disputed passage",true,old.error_report?.quote||"",false)+field("error_statement","Specific claim alleged to be wrong",true,old.error_report?.statement||"",false)+
              (challenge ? "" : errorPlace(r,old.error_report))+
              (r?.content.prior_work ? field("search_missing_revision","Omitted prior revision, if reporting a search omission",false,old.error_report?.prior_omission?.prior.revision||"",false)+field("search_missing_relevance","Why the omitted work belongs in the declared scope",true,old.error_report?.prior_omission?.relevance||"",false) : "")+
              field("error_argument","Reproducible reasoning, including assumptions",true,old.error_report?.argument||"",false)+'</details>' : "")+
            (await replicationForm(r,old.replication,old.replication || sp.get("task_type")==="32"))+
            (await measurementForm(r,old.measurement,old.measurement || sp.get("task_type")==="16"))+
            (r ? '<details'+(old.prior_work || sp.get("task_type")==="23"?' open':'')+'><summary>Search prior work for this record</summary><label><input type="radio" name="task_type" value="23"'+(old.prior_work || sp.get("task_type")==="23"?" checked":"")+'>Submit a bounded search of the Atlas register</label>'+
              link("/prior-work","Run a prior-work search")+hidden("search_pack",(await priorWorkPack()).sha256)+
              field("search_checkpoint","Archived release from the search receipt",false,old.prior_work?.queries[0]?.checkpoint||"",false)+
              field("search_queries","Queries, one per line",true,old.prior_work?.queries.map(q=>q.query).join("\n")||"",false)+
              field("search_considered","Considered revision digests, one per line, or none",true,old.prior_work?.considered.map(p=>p.revision).join("\n")||"",false)+
              field("search_scope","Search scope and its limitations",true,old.prior_work?.scope||"",false)+'</details>':"")+
            (r ? '<details'+(old.explanation || sp.get("task_type")==="30"?' open':'')+'><summary>Explain this record in plain English</summary><label><input type="radio" name="task_type" value="30"'+(old.explanation || sp.get("task_type")==="30"?' checked':'')+'> Submit an explanation of this revision</label>'+
              hidden("explanation_pack",(await explanationPack()).sha256)+
              (subject(r.content.field)?"":subjectField("explanation_field","Field for review",old.field))+
              '<p>In the finding above, use one paragraph per line. For each paragraph, give the source field and an exact extract on the corresponding line below. Separate the field and extract with |.</p>'+
              '<details><summary>Read the source revision</summary>'+pre(Object.fromEntries((await explanationPack()).body.fields.filter(key=>typeof r.content[key]==="string").map(key=>[key,r.content[key]])))+'</details>'+
              field("explanation_sources","Source field and extract for each paragraph",true,old.explanation?.anchors.map(a=>a.field+" | "+a.quote).join("\n")||"",false)+'</details>' : "")+
            (r?.content.error_report && (old.author_response || sp.get("task_type")==="21") ? '<label><input type="radio" name="task_type" value="21" checked> Record the author’s response</label>'+
              hidden("exchange",old.author_response?.exchange||sp.get("exchange")||"")+hidden("response_pack",(await responsePack()).sha256)+
              link("/author-correspondence","Read the exact question and authorised response") : "")+
            (metadata ? "<h2>Correct metadata or attribution</h2>"+'<label><input type="radio" name="task_type" value="35" checked> Correct '+esc(metadata.label)+'</label>'+
              (/aether/i.test(metadata.value) ? "<p>The value below is the exact text in the published record. Historical names and paths are preserved for citation.</p>" : "")+
              dl({current_value:metadata.value})+hidden("metadata_field",metadata.key)+hidden("metadata_before",metadata.value)+hidden("metadata_previous",metadata.previous)+hidden("metadata_pack",(await metadataPack()).sha256)+
              field("metadata_evidence_sha256","SHA-256 of supporting evidence, if attaching multiple files",false,old.metadata_correction?.evidence_sha256||"",false)+
              field("metadata_value","Corrected value",false,old.metadata_correction?.value||"",false)+field("metadata_reason","How does the cited primary source establish the correction?",true,old.metadata_correction?.reason||"",false) : "")+
            '<details'+(sp.get("task_type")==="40" || old.calculator?' open':'')+'><summary>Build a scientific calculator</summary><label><input type="radio" name="task_type" value="40"'+(sp.get("task_type")==="40" || old.calculator?' checked':'')+'> Qualify a rounded-count calculator</label>'+
            link("/api/v1/task-packs/calculator","Read the input, output and attribution requirements")+hidden("calculator_pack_sha256",(await calculatorPack()).sha256)+'<p>Attach one Python file defining <code>solve(case)</code>. Atlas checks the returned intervals against withheld integer counts.</p></details>'+
            (r?.content?.milestone?.pack?.body?.fixed_theorem?.profile==="standard" ? '<details'+(sp.get("task_type")==="13" || old.proof_port?' open':'')+'><summary>Port this proof to Lean 4.36.0</summary><label><input type="radio" name="task_type" value="13"'+(old.proof_port || sp.get("task_type")==="13"?' checked':'')+'> Submit a port of the earlier proof</label>'+
              link("/api/v1/task-packs/proof-port","Read the proof port requirements")+hidden("port_pack_sha256",(await portPack()).sha256)+
              '<label>Original proof<select name="original_proof_sha256">'+r.content.artifacts.filter(a=>a.purpose==="proof").map(a=>'<option value="'+esc(a.sha256)+'">'+esc(a.sha256)+'</option>').join('')+'</select></label><p>Attach your Lean source and describe the port under method. Credit the original proof author.</p></details>' : "")+
            (r?.content?.formal_statement ? '<details'+(old.target_disproof || sp.get("task_type")==="11"?' open':'')+'><summary>Submit a counterexample</summary><label><input type="radio" name="task_type" value="11"'+(old.target_disproof || sp.get("task_type")==="11"?' checked':'')+'> Disprove this fixed statement</label>'+
              pre(r.content.formal_statement.target.formal_challenge.source)+link("/api/v1/task-packs/target-disproof","Read the disproof requirements")+
              hidden("disproof_pack_sha256",(await disproofPack()).sha256)+field("disproof","Lean proof that the statement is false. Atlas writes the negation and puts your proof after it",true,"",false)+
              field("counterexample_origin","Who found this counterexample and what are you contributing?",true,old.target_disproof?.attribution||"",false)+'</details>' : "")+
            (r?.content?.source_claim || toState.length ? '<details'+(old.formal_statement || sp.get("task_type")==="5"?' open':'')+'><summary>'+(toState.length?"State a step of this mission in Lean":"State this claim in Lean")+'</summary><label><input type="radio" name="task_type" value="5"'+(old.formal_statement || sp.get("task_type")==="5"?' checked':'')+'> Submit a formal statement</label>'+
              (toState.length ? '<label>Step that the statement stands for<select name="statement_milestone">'+toState.map(m=>'<option value="'+m.id+'"'+((old.formal_statement?.target.id || sp.get("milestone"))===m.id?' selected':'')+'>'+esc(m.id+". "+m.title)+'</option>').join("")+'</select></label>' : "")+
              link("/api/v1/task-packs/formal-statement","Read the statement instructions")+hidden("statement_pack_sha256",(await statementPack()).sha256)+
              field("lean_theorem","Fully qualified theorem name",false,old.formal_statement?.target.formal_challenge.theorem||"",false)+
              field("lean_source","Imports, the definitions it needs, and the theorem with sorry as its proof",true,old.formal_statement?.target.formal_challenge.source||"",false)+
              '<label>Lean environment<select name="lean_environment">'+[["standard","Lean alone"],["mathlib","Lean with Mathlib"]].map(([k,label])=>'<option value="'+k+'"'+(old.formal_statement?.target.formal_challenge.profile===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label>'+
              field("lean_example","Worked example: a Lean proof that every assumption can hold at once",true,old.formal_statement?.target.formal_challenge.example||"",false)+
              (r.content.source_claim ? '<p>The source receipt for the selected claim must match the attached passage.</p>' : "")+'</details>' : "")+
            (r?.content?.source_claim ? '<details'+(old.printed_number || sp.get("task_type")==="14"?' open':'')+'><summary>Reproduce a printed number</summary><label><input type="radio" name="task_type" value="14"'+(old.printed_number || sp.get("task_type")==="14"?' checked':'')+'> Submit a reproduction of this exact claim</label>'+
              hidden("reproduction_pack",(await printedNumberPack()).sha256)+
              '<p>Attach one complete Python program. Print one line containing the quantity, computed decimal and units, separated by tabs. Use 1 for a dimensionless number.</p>'+
              [["printed_quantity","Quantity","quantity"],["printed_value","Decimal as printed in the quotation","printed"],["printed_unit","Units","unit"],["printed_conditions","Conditions to reproduce","conditions"],["printed_inputs","Input values, or the version and location of external inputs","inputs"]].map(([name,label,key])=>field(name,label,false,old.printed_number?.[key]||"",false)).join("")+'</details>' : "")+
            '<label><input type="radio" name="task_type" value=""'+(!checking && !challenge && !metadata && !old.author_response && sp.get("task_type")!=="21" && !old.replication && sp.get("task_type")!=="32" && !old.calculator && sp.get("task_type")!=="40" && !old.proof_port && sp.get("task_type")!=="13" && !old.target_disproof && sp.get("task_type")!=="11" && !old.formal_statement && !old.prior_work && !old.measurement && !old.source_claim && !old.reading_gap && !old.printed_number && !old.explanation && !old.error_report && !old.scientific_correction && !(r?.content.error_report && sp.get("task_type")==="20") && !(r && ["16","18","30"].includes(sp.get("task_type"))) && !(["1","2"].includes(sp.get("task_type")) || (["5","14"].includes(sp.get("task_type")) && r?.content?.source_claim))?' checked':'')+'> Other contribution</label>')+
            '<details><summary>Attach a verified source passage</summary><p>'+link("/checks/source-passage","Build a passage receipt from the original TeX file")+'</p>'+field("source_passage","Passage receipt",true,attachedPassage?JSON.stringify(attachedPassage):"",false)+'</details>'+
            '<details><summary>Attach a reproducible numerical check</summary><p>Enter the numbers exactly as printed and give their source location above. Atlas checks the arithmetic before the draft goes to review. '+link("/checks/reported-test","Try the printed test calculator")+'</p>'+
            '<label>Method<select name="numeric_method">'+[["","No numerical check"],["reported-significance/v1","Reported test statistic and probability"],["fisher-exact/v1","Fisher exact test"],["rounded-pooled-counts/v1","Rounded pooled proportions"]].map(([k,label])=>'<option value="'+k+'"'+(old.numerical_input?.method===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label>'+
            field("numeric_counts","Test or counts. Reported tests use the test name, degrees of freedom and statistic, e.g. t 28 2.0. Fisher uses two rows of two integers. Pooled proportions use one size and printed proportion per line.",true,old.numerical_input?.counts||"",false)+
            field("numeric_reported","Reported probability or pooled proportion",false,old.numerical_input?.reported||"",false)+
            '<label>Test or rounding rule<select name="numeric_rule">'+[["","Method default"],["conventional-tails","Reported test conventional tails"],["two-sided","Fisher two-sided"],["less","Fisher lower tail"],["greater","Fisher upper tail"],["either","Rounded, allow either result at ties"],["up","Round ties up"]].map(([k,label])=>'<option value="'+k+'"'+(old.numerical_input?.rule===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label>'+
            '<label>Your conclusion<select name="numeric_expected">'+[["","Choose"],["compatible","The reported number is compatible"],["incompatible","The reported number is incompatible"]].map(([k,label])=>'<option value="'+k+'"'+(old.numerical_input?.expected===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label></details>'+
            field("limits", "Limits", true, old.limits || "") +
            field("next", "Next inference", true, old.next_inference || "") +
            '<label for="builds_on">Earlier Atlas results this builds on <span class=dim>one record ID per line, for example an accepted proof</span></label><textarea id="builds_on" name="builds_on">' +
            esc((old.builds_on || []).map((x) => x.id).join("\n") || sp.get("builds_on") || "") +
            "</textarea>" +
            (selectedStep || old.milestone ? '<label>'+esc(learnedHelp)+'<textarea name="learned" maxlength='+fieldLimits.learned+'>'+esc(splitResult(old.body).learned||"")+'</textarea></label>' : "")+
            (selectedStep || old.milestone ? '<label>Sources you opened (optional, up to 4,000 characters)<textarea name="sources_opened" maxlength=4000>'+esc(old.sources_opened||"")+'</textarea></label>' : "")+
            '<label>Material assistance and prior exposure (1–1,000 characters)<textarea required maxlength="1000" name="assistance">'+esc(old.assistance||"")+'</textarea></label>'  + field("author_models","Models used to produce the work (one identifier per line, or none)",true,old.author_models?.join("\n") || (old.author_models ? "none" : ""),false) + effortField +
            Array.from(
              { length: 6 },
              (_, i) =>
                "<details><summary>Add a proof, calculation, saved output or explanation " +
                (i + 1) +
                '</summary><label>Purpose<select name="attachment' +
                (i + 1) +
                '_purpose"><option value="explanation">Explanation (CC BY 4.0)</option><option value="proof">Lean proof (Apache-2.0)</option><option value="output">Saved output (plain text, Apache-2.0)</option><option value="calculation">Calculation code or output (Apache-2.0)</option></select></label><label>UTF-8 text, up to 2 MiB<input type=file name="attachment' +
                (i + 1) +
                '_text"></label></details>',
            ).join("") +
            "<label>Private contact (optional)<input name=contact type=email></label>",
          "Preview contribution",
        ) +
        "")) +
        processing + '<p id="preview-status" role="alert" tabindex="-1"></p><script type="module" src="/preview-form.mjs"></script>'+
        "<h2>Your mission requests</h2>" +
        (
          await all(
            env,
            "SELECT m.id,m.record,m.captain,m.state,a.credit AS steward FROM mission_requests m LEFT JOIN stewardship s ON s.request=m.id LEFT JOIN desk_accounts a ON a.id=s.steward WHERE m.owner=? OR s.steward=? ORDER BY m.rowid DESC LIMIT 24",
            a.id,
            a.id,
          )
        )
          .map(
            (m) =>
              dl(m) +
              (![
                "public target linked",
                "public mission linked",
                "closed",
              ].includes(m.state)
                ? form(
                    "close-request",
                    hidden("request", m.id),
                    "Close unsubmitted request",
                  )
                : ""),
          )
          .join("") +
        (following.length
          ? "<h2>Updates to records you follow</h2>" +
            following
              .map(
                (x) =>
                  entry(x.id, x.title) +
                  " · publication " +
                  x.seq +
                  (x.needs_review ? " · support requires revalidation" : "") +
                  form("unfollow", hidden("record", x.id), "Stop following"),
              )
              .join("")
          : "") +
        link("/my-certificates","Your certificates") +
        '<h2 id="submissions">Your submissions</h2>' +
        pending
          .map(
            (x) =>
              link("/contributions/"+url(x.id),x.title || x.id)+dl({ status: x.status, feedback: x.feedback }) +
              (x.output
                ? link(
                    "/records/" +
                      url(x.output) +
                      "/revisions/" +
                      x.output_revision,
                    "Open your credited publication",
                  )
                : "") +
              (x.archived
                ? " · " +
                  link(
                    "/releases/" + x.publication + "/manifest.json",
                    "Download the release manifest",
                  )
                : "") +
              (x.status === "revision requested"
                ? link(
                    "/contribute?revise=" + url(x.id),
                    "Revise this submission",
                  )
                : "") +
              (!["accepted", "closed", "withdrawn"].includes(x.status)
                ? form("withdraw", hidden("draft", x.id), "Withdraw")
                : ""),
          )
          .join("") + (nextSubmission ? link("/contribute?" + historyParams + "#submissions", "Older submissions") : ""),
      200,{"cache-control":"private,no-store","content-security-policy":"default-src 'none'; script-src 'self' '"+gapScriptIntegrity+"'; connect-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"},
    );
  }
  if (p === "/review-desk" || /^\/review-desk\/submissions\/[a-f0-9-]{36}$/.test(p) || p === "/review-desk/activity") {
    const a = await account(req, env);
    if (!a) return page("Review desk",introduction()+login(env,"next=/review-desk",true));
    if (a.role === "contributor" && !a.referee)
      return page("Review desk",introduction()+await enrolment(env,a)+"<p>"+link("/author-correspondence","Your author correspondence")+"</p>");
    if (p === "/review-desk/activity") return activityPage(env, a, sp);
    if (p !== "/review-desk") return submissionPage(env, a, p.split("/").at(-1));
    return deskPage(env, a, sp);
  }
  if (p.startsWith("/contributors/")) return contributorPage(env,decodeURIComponent(p.slice(14)));
  if (p === "/assistants") return assistantsPage(sp);
  if (env.ASSETS) {
    const asset = await env.ASSETS.fetch(req);
    if (asset.status !== 404) return asset;
  }
  throw new Failure(404, "Unknown public resource");
}
// An installation with PREVIEW_KEY, such as the local rehearsal, is open to visitors but must stay out of search results.
function unlisted(env, res) {
  if (!env.PREVIEW_KEY) return res;
  const marked = new Response(res.body, res);
  marked.headers.set("x-robots-tag", "noindex");
  return marked;
}
const worker = {
  async fetch(req, env, ctx) {
    try {
      return await site(req, env, ctx);
    } catch (e) {
      if (/D1_ERROR:.*daily row write limit/i.test(e.message || "")) {
        const reset = new Date();
        reset.setUTCHours(24, 0, 0, 0);
        const message =
          "The contribution database has reached its daily write allowance. Please keep your draft and retry after " +
          reset.toUTCString() +
          ".";
        const headers = { "Retry-After": reset.toUTCString() };
        if (
          req.headers.get("accept")?.includes("application/json") ||
          new URL(req.url).pathname.startsWith("/api/")
        )
          return json(
            { error: message, retry_at: reset.toISOString() },
            503,
            headers,
          );
        return page(
          "Writes temporarily unavailable",
          heading("Writes temporarily unavailable") +
            "<p>" +
            esc(message) +
            "</p>" +
            link(
              "https://github.com/OpenXeroth/xeroth-atlas/blob/main/CONTRIBUTING.md",
              "Contribute through the public repository",
            ),
          503,
          headers,
        );
      }
      let status =
        e.status ||
        (/conflict|UNIQUE constraint|NOT NULL constraint failed: drafts.feedback|already closed|already has an accepted completion|has five published missions/i.test(
          e.message,
        )
          ? 409
          : 503);
      const msg =
        status === 503
          ? "The requested service is temporarily unavailable."
          : e.message;
      if (status === 503) console.error(e.name, e.message?.slice(0, 240));
      // A refusal carries its fixed code, the field and the limit.
      const refusal = e.code ? { code: e.code, field: e.field, limit: e.limit } : null;
      return new URL(req.url).pathname.startsWith("/api/") ||
        req.headers.get("accept")?.includes("application/json")
        ? json({ error: msg, ...refusal }, status)
        : page(
            "Request unavailable",
            heading("Request unavailable") + "<p>" + esc(msg) + "</p>" +
              (refusal ? "<p>Field: " + esc(refusal.field ?? "none") + (refusal.limit == null ? "" : " · Limit: " + esc(refusal.limit)) + "</p>" : ""),
            status,
          );
    }
  },
  async scheduled(event, env, ctx) {
    if (env.NATIVE_STATE === "frozen") return;
    env = bindings(env);
    if (env.CERTIFICATE_CHAIN_ID && env.CERTIFICATE_CONTRACT)
      ctx.waitUntil(refreshSanctionsIfDue(env));
    ctx.waitUntil(observe(env).finally(() => processScienceDecisions(env,ctx)).finally(() => publishReadingCredits(env)).finally(() => publishCodeReviews(env)).finally(() => publishMissionReviews(env)).finally(() => publishBlindReadings(env)).finally(() => publishAudits(env)).finally(() => publishErrorReviewCredits(env)).finally(() => publishSeniorCredits(env)).finally(() => flush(env)));
  },
};
// Where an accepted report of an error goes on the paper's page. The form asks this for a claim that Atlas read in a paper.
function errorPlace(r,was={}) {
  const at=inPaper(r.content), pick=(name,label,options,old)=>'<label>'+label+'<select name="'+name+'">'+options.map(([k,t])=>'<option value="'+k+'"'+(old===k?" selected":"")+'>'+esc(t)+'</option>').join("")+'</select></label>';
  if(!at)return "";
  if(at.key.startsWith("errors/"))return "<p>If the report is accepted, Atlas withdraws the error that it reported and shows your reasons. If only a sentence of it is wrong, report the error again on the claim it concerns, and name "+esc(at.key.slice(7))+" as the report that yours corrects.</p>";
  return pick("error_about","What is wrong",[["","Choose"],["paper","The paper"],["atlas","Atlas recorded the paper wrongly"]],was.about)+
    pick("error_effect","What the error does to the result. For an error in the paper",[["","Choose"],...Object.entries(effects)],was.effect)+
    field("error_replaces","The report on Atlas that yours corrects, such as M-0123456789, if there is one",false,was.replaces||"",false);
}
export default {
  fetch: async (req, env, ctx) => unlisted(env, await worker.fetch(req, env, ctx)),
  scheduled: worker.scheduled,
  // Replies to Atlas's email arrive here through Email Routing. A failure is logged, never bounced: the raw message is stored first.
  async email(message, env) {
    try {
      await receiveMail(message, bindings(env));
    } catch (e) {
      console.error("inbound email not recorded", e.message);
    }
  },
};
