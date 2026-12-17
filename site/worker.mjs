import {calculationInterface,interfaceText} from "./calculation-replay.mjs";
import { advanceCheck, checkReceipt } from "./submission-check.mjs";
import {assistantWorkPage,milestoneConsent,setMilestoneConsent} from "./assisted-milestone.mjs";
import {savePreview,savedPreview,previewPage} from "./contribution-preview.mjs";
import {inspectPullReview} from "./pull-review.mjs";
import {documentPack} from "./document-credit.mjs";
import {linkedGitHub} from "./github-account.mjs";
import {auditPack,currentAudit,publishAudits} from "./random-audit.mjs";
import {challengePack,challengeSource} from "./scientific-challenge.mjs";
import {myExchanges,responsePack,questionState} from "./author-response.mjs";
import {metadataFor,metadataFields,metadataPack} from "./metadata-correction.mjs";
import {calculatorPack,receiveCalculator} from "./calculator-trial.mjs";
import {portPack} from "./contributor-proof-port.mjs";
import {disproofPack} from "./target-disproof.mjs";
import {publishBlindReadings} from "./blind-reading-publication.mjs";
import {blindContributorPack,blindWork} from "./blind-contributor.mjs";
import {statementPack} from "./formal-statement.mjs";
import {priorWorkSearch,priorWorkPack} from "./prior-work-search.mjs";
import {calculationReviewPack,publishCodeReviews} from "./calculation-review.mjs";
import {missionTask,missionReviewPack,publishMissionReviews} from "./mission-review.mjs";
import { submissionHistory, submissionsPage } from "./submission-history.mjs";
import {publishSeniorCredits,seniorReviewPack} from "./senior-service.mjs";
import {errorReviewPack,publishErrorReviewCredits} from "./error-review-service.mjs";
import {privateDrawPage,editorPairHistory,pendingPairAudits} from "./referee-draws.mjs";
import {prepareRounds as prepareRefereeDrawHistory} from "./referee-round.mjs";
import {readMissionProposalPack} from "./desk.mjs";
import {requireHistoricalSubmission} from "./historical-submission.mjs";
import {scientificCorrectionPack} from "./scientific-correction.mjs";
import {errorReportPack} from "./error-report.mjs";
import {readingReviewPack,publishReadingCredits} from "./reading-review.mjs";
import {replicationPack,replicationForm,replicationReviewForm} from "./independent-replication.mjs";
import {measurementPack,measurementForm,measurementReviewForm} from "./measurement.mjs";
import {explanationPack} from "./record-explanation.mjs";
import {printedNumberPack} from "./printed-number.mjs";
import {readingGapPack,listReadingGaps} from "./source-reading-gap.mjs";
import {sourceClaimPack,listSourceClaims} from "./source-claim.mjs";
import {missionGaps} from "./gap-resolution.mjs";
import {gapFields,gapScriptIntegrity} from "./gap-return.mjs";
import {needsComparison} from "./blind-readback.mjs";
import {admitPaper} from "./admit-paper.mjs";
import { passageRoute } from "./source-passage.mjs";
import { readMilestonePack } from "./milestone-pack.mjs";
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
import { sourceSnapshot, proofSource, sourceAvailable, sourcePath } from "./proof-sources.mjs";
import { myCertificates } from "./contribution-certificates.mjs";
import { leanReceipts } from "./lean-receipts.mjs";
import { pooledCounts } from "./rounded-counts.mjs";
import { cloud, cloudPage, storeCloud } from "./cloud-collections.mjs";
import { historicalDesk, caseService } from "./historical-desk.mjs";
import {
  workRoute,
  findTasks,
  legacyCatalogue,
  saveWorkHistory,
  importTaskReturn,
  catalogueEntry,
} from "./work.mjs";
import {
  syncCorpus,
  corpus,
  corpusPage,
  collectionLinks,
  coverage,
  studies,
  studiesList,
} from "./aether.mjs";
import {
  proofReturns,
  returnPage,
  returnList,
} from "./proof-returns.mjs";
import { formalTarget } from "./library.mjs";
import { selectionStates, outcomeStates } from "./question-review.mjs";
import { currentLibrary } from "./reference.mjs";
import { bindings, manage } from "./native-store.mjs";
import { admin, ownerLink, receiveFeed } from "./admin.mjs";
import { authorMailRoute, receiveMail, stopRoute } from "./author-mail.mjs";
import { caseOperation } from "./case-store.mjs";
export { AtlasCases } from "./case-store.mjs";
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
import { observedExport, query, librarySearch, currentFormalSearch, latestTheorems, checkpoint } from "./api.mjs";
import {recoveryPage} from "./researcher-recovery.mjs";
import {accountEmail,emailLinks} from "./account-email.mjs";
import {passkeys} from "./passkeys.mjs";
import {agentPage,checkAgentRoute} from "./agent-keys.mjs";
import { account, action, processScienceDecisions } from "./desk.mjs";
import { flush } from "./publication.mjs";
import { connector } from "./connector-oauth.mjs";
import {
  missionView,
  missionBrief,
  missionList,
  missionsPage,
  missionPage,
  assistantMilestonePage,
  proposePage,
  howPage,
  milestonesOf,
  evidenceKinds,
} from "./missions.mjs";
import {
  Failure,
  all,
  first,
  insist,
  fields,
  markdown,
  hex,
  sha,
} from "./record.mjs";
import {
  esc,
  url,
  link,
  entry,
  pre,
  dl,
  page,
  heading,
  listing,
  field,
  hidden,
  form,
  workedConclusions,
  prerequisiteChecks,
  showRecord,
} from "./views.mjs";
import {isReferee} from "./referee-fields.mjs";
function codeAssessmentFields(d) {
  const file=d.proposal.printed_number.file;
  return link("/api/v1/task-packs/calculation-review","Read the code referee instructions")+" · "+
    link("/draft-files/"+url(d.id)+"/"+file,"Open the complete calculation program")+hidden("review_code_sha256",file)+
    field("review_code_line","Number of the source line connecting the input to the output")+
    field("review_code_quote","Quote that complete line",true)+
    '<label>Source conclusion<select name="code_conclusion" required><option value="">Choose</option><option value="computed">Computed from inputs</option><option value="hard_coded">Copied or hard-coded</option><option value="inconclusive">Inconclusive</option></select></label>'+
    '<label>How did you check the changed input?<select name="code_check_method" required><option value="">Choose</option><option value="executed">Executed the control</option><option value="source_inspection">Inspected the source</option></select></label>'+
    field("code_changed_input","Changed input and units",true)+field("code_expected","Independently expected output",true)+
    field("code_observed","Observed output or source-level consequence",true);
}
function fidelityFields(d,pack) {
  const checked=d.proof_opening.filter(c=>c.fidelity_sha256 && c.worked_instance?.status==="verified" && c.blind_readback?.status==="read");
  if(!checked.length || d.round?.senior_assignment)return "";
  return '<fieldset><legend>Statement fidelity assessment</legend>'+link("/api/v1/task-packs/fidelity-review","Read the fidelity referee instructions")+
    hidden("fidelity_pack",pack.sha256)+'<label>Statement examined<select name="fidelity_milestone">'+(d.proposal.formal_statement || d.proposal.target_disproof?'':'<option value="">General mission review</option>')+
    checked.map(c=>'<option value="'+esc(c.milestone)+'">'+esc(c.theorem)+'</option>').join("")+'</select></label>'+
    (d.contributor_readings?.length ? d.contributor_readings.map(r=>'<details><summary>Contributor translation</summary>'+dl({reading:r.report.reading,assumptions:r.report.assumptions,conclusion:r.report.conclusion,limits:r.report.limits})+
      '<label><input type="radio" name="contributor_reading" value="'+esc(r.digest)+'"> I used this contributor’s translation in my comparison</label></details>').join("")+
      '<label><input type="checkbox" name="reading_faithful" value="yes"> The selected translation faithfully describes the Lean statement</label>' : '')+
    field("fidelity_assumptions","Compare assumptions and quantifiers with the paper",true,"",false)+
    field("fidelity_conclusion","Compare conclusions and identify any change of scope",true,"",false)+'</fieldset>';
}
function missionAssessmentFields(p) {
  const proposal=missionTask(p)===24;
  const select=(name,label,values)=>'<label>'+esc(label)+'<select required name="'+name+'">'+
    values.map(([value,text])=>'<option value="'+esc(value)+'">'+esc(text)+'</option>').join("")+'</select></label>';
  const search=p.opportunity?.prior_work_search;
  return link("/api/v1/task-packs/"+(proposal?"proposal":"milestone")+"-review","Read the mission referee instructions")+
    hidden("review_input_pack",proposal?p.proposal_pack_sha256:p.milestone.pack.sha256)+
    (proposal ? select("review_milestone","Milestone checked",p.milestones.map(m=>[m.id,m.title+" — "+m.done_when]))+
      select("review_prior_source","Prior-work source checked",search.sources.map(s=>[s,s]))+
      select("review_prior_query","Search query checked",search.queries.map(q=>[q,q])) :
      hidden("review_milestone",p.milestone.id)+"<p>"+esc(p.milestone.pack.body.completion_test)+"</p>")+
    field("review_independent_check","Describe your independent test of the milestone criterion",true)+
    field("review_observation","What did you observe, and how does it affect your verdict?",true);
}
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
const choices = (values, selected = "") =>
  values
    .map(
      (v) =>
        '<option value="' +
        esc(v) +
        '"' +
        (v === selected ? " selected" : "") +
        ">" +
        esc(v.replaceAll("_", " ")) +
        "</option>",
    )
    .join("");
const login = (env,record = "", passkeyUrl = "/account/passkeys") =>
  heading("Contributor account") + "<p>" + link(passkeyUrl,"Sign in with a passkey") + "</p>" +
  (env.NATIVE_STATE==="active" ? (emailLinks(env) ? "<p>"+link("/account/email","Register with email and a passkey")+"</p>" : env.ATLAS_RESEARCH_INVITES ? "<p>"+link("/account/invite","Accept a researcher invitation")+"</p>" : "<p>New account enrolment is closed during owner testing.</p>") : form(
    "register",
    field("credit", "Public credit") + hidden("record", record),
    "Create contributor account",
  )) +
  form(
    "login",
    "<label>Existing account key<input type=password name=key required autocomplete=current-password></label>" +
      hidden("record", record),
    "Sign in",
  );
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
async function site(req, env, ctx) {
  checkAgentRoute(req);
  const u = new URL(req.url),
    p = u.pathname,
    sp = u.searchParams,
    cp = () => checkpoint(env);
  if (u.hostname === "aether.xeroth.ai") {
    const exact = legacy.routes.find(
      (r) =>
        r.action === "redirect_exact_bytes" && new URL(r.path).pathname === p,
    );
    insist(
      exact && ["GET", "HEAD"].includes(req.method),
      "Unknown legacy resource",
      404,
    );
    const target = new URL(exact.destination);
    target.search = u.search;
    return Response.redirect(target.href, 308);
  }
  if (p === "/checks/lean" || p.startsWith("/checks/lean/challenges/") || p.startsWith("/checks/lean/solutions/") || (p === "/api/v1/checks/lean" || p === "/api/v1/checks/lean/ports" || p === "/api/v1/checks/lean/references")) return leanReceipts(req);
  if (p === "/checks/reported-test" || p === "/api/v1/checks/reported-test") return reportedTestPage(req);
  if (p === "/checks/fisher-exact" || p === "/api/v1/checks/fisher-exact") return fisherCheck(req);
  if (p === "/checks/pooled-counts") return pooledCounts(req);
  if (p === refereeReturnPath && req.method === "GET") return refereeReturn();
  if (p === "/admin" || p.startsWith("/admin/")) return admin(req, bindings(env));
  if (p === "/internal/admin-sign-in") return ownerLink(req, bindings(env));
  if (p.startsWith("/internal/admin-feed/")) return receiveFeed(req, env, p.slice("/internal/admin-feed/".length));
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
    return json(await (p==="/internal/milestone-proof" ? receiveProof : p==="/internal/milestone-calculation" ? receiveCalculation : receiveOpening)(bindings(env),await req.json()));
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
  if (p.startsWith("/internal/proof-return/")) {
    insist(
      !env.PREVIEW_KEY && env.CASE_DESK,
      "Case publisher unavailable",
      503,
    );
    return env.CASE_DESK.fetch(
      new Request("https://aether.xeroth.ai" + p, req),
    );
  }
  if (/^\/history\/api\/(catalogue|work(?:\/[a-z0-9-]+\/reviews)?)$/.test(p)) {
    insist(["GET", "HEAD"].includes(req.method), "Read-only case index", 405);
    return caseService(env).fetch(
      new Request("https://aether.xeroth.ai" + p.slice(8) + u.search, {
        method: req.method,
      }),
    );
  }
  if (p === "/history" || p.startsWith("/history/"))
    return historicalDesk(req, env);
  if (p === "/internal/cloud-collections") return storeCloud(req, env);
  if (p === "/internal/screening/ofac") return receiveOfac(req, env);
  if (p === "/internal/work-history") return saveWorkHistory(req, env);
  if (p.startsWith("/internal/aether/"))
    return syncCorpus(req, env, p.slice("/internal/aether/".length));
  if (p === "/internal/proof-returns") return Response.json(
    {error:"The historical theorem import is closed.",register:"/api/v1/proof-returns"},
    {status:410,headers:{"cache-control":"no-store"}},
  );
  if (p.startsWith("/internal/recovery/")) return privateRecovery(req, env, p.slice("/internal/recovery/".length));
  if (p.startsWith("/internal/formal-index/")) return receiveFormalIndex(req,env,p.slice("/internal/formal-index/".length));
  if (p.startsWith("/internal/native/cases-"))
    return json(
      await caseOperation(req, env, p.slice("/internal/native/cases-".length)),
    );
  if (p.startsWith("/internal/native/"))
    return json(await manage(req, env, p.slice("/internal/native/".length)));
  if (env.NATIVE_STATE === "frozen" && req.method === "POST" && p !== "/mcp")
    return json(
      { error: "The contribution writer is transferring. Retry shortly." },
      503,
      { "retry-after": "60" },
    );
  env = bindings(env);
  const signIn = await connector(req, env, ctx);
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
  if (p==="/account/recover") return recoveryPage(req,env);
  if (p==="/account/invite" || p==="/account/email" || p.startsWith("/account/email/")) return accountEmail(req,env);
  if (p==="/account/passkeys" || p.startsWith("/account/passkeys/")) return passkeys(req,env,await account(req,env));
  if(p==="/api/v1/checks/publisher-passage")return admitPaper(req,env,await account(req,env));
  if (p === "/checks/source-passage" || p === "/api/v1/checks/source-passage") return passageRoute(req);
  if(p==="/api/v1/reading-gaps" || p==="/api/v1/task-packs/reading-gap"){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    return Response.json(p.endsWith("/reading-gap") ? await readingGapPack() : await listReadingGaps(env,new URL(req.url).searchParams));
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
  if(p==="/prior-work" && ["GET","HEAD"].includes(req.method)){
    const r=sp.get("q") ? await priorWorkSearch(env,sp) : null;
    return page("Prior-work search",heading("Search the Atlas register")+
      '<form method="get"><label>Words in the title or record body<input required maxlength="120" name="q" value="'+esc(sp.get("q"))+'"></label>'+
      '<label>Archived publication (optional)<input name="checkpoint" value="'+esc(sp.get("checkpoint"))+'"></label><button>Search</button></form>'+
      (r ? "<p>Archived release "+esc(r.checkpoint)+". "+r.results.length+" matching records shown"+(r.truncated?" (additional matches exist).":".")+"</p>"+
        r.results.map(x=>"<p>"+link("/records/"+url(x.id)+"/revisions/"+x.revision,x.title)+" · "+esc(x.revision)+"</p>").join("")+
        link("/api/v1/prior-work/search?"+new URLSearchParams({q:r.query,checkpoint:r.checkpoint,...(r.kind?{kind:r.kind}:{})}),"Open this exact search receipt") : ""));
  }
  if(p==="/api/v1/prior-work/search" && ["GET","HEAD"].includes(req.method))
    return json(await priorWorkSearch(env,sp));
  if(p==="/api/v1/task-packs/merged-document" && ["GET","HEAD"].includes(req.method))return json(await documentPack());
  if(p==="/api/v1/task-packs/random-audit" && ["GET","HEAD"].includes(req.method))return json(await auditPack());
  if(["/scientific-audits","/api/v1/desk/random-audit"].includes(p)){
    insist(["GET","HEAD"].includes(req.method),"Use GET",405);
    const a=await account(req,env);
    if(!a && p==="/scientific-audits")return page("Scientific audits",login(env));
    const data=await currentAudit(env,a),r=data.assignment,headers={"cache-control":"private,no-store"};
    if(p.startsWith("/api/"))return json(data,200,headers);
    return page("Scientific audits",heading("Scientific audits")+link("/api/v1/task-packs/random-audit","Read the audit requirements")+
      (r ? "<p>"+link("/records/"+url(r.target.id)+"/revisions/"+r.target.revision,"Open the assigned revision")+" · "+
        link("/api/v1/certificates/"+r.subject+"/manifest.json","Inspect its original acceptance")+"</p>"+
        (data.opinions.length ? "<h2>Sealed scientific assessments</h2>"+data.opinions.map(r=>dl(r)).join("") : "")+
        form("submit-scientific-audit",hidden("assignment",r.id)+hidden("subject",r.subject)+hidden("revision",r.target.revision)+hidden("manifest_sha256",r.manifest_sha256)+
          field("audit_evidence","Exact evidence you inspected",true)+field("audit_method","Independent check you performed",true)+
          '<label>Audit outcome<select name=outcome required><option value="">Choose the result</option><option value=supported>Supported within scope</option><option value=challenge_warranted>Challenge warranted</option><option value=insufficient_evidence>Insufficient evidence</option></select></label>'+
          field("audit_finding","What did the check show?",true)+field("audit_limits","What remains uncertain?",true)+field("disclosure","Assistance and independence",true)+
          '<label><input type=checkbox name=independent value=yes required> I did not participate in the original contribution or decision.</label><label><input type=checkbox name=licence value=yes required> Release this report under CC BY 4.0.</label>',"Submit audit") :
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
      '<label><select name="basis"><option value="independent_person">I read the declaration directly</option><option value="second_model">I used a model in a fresh session</option></select></label>'+
      field("reviewer_models","Models used, one per line (for a model-assisted reading)",true,"",false)+field("disclosure","Assistance and previous exposure",true)+hidden("independence","yes")+'<label><input required type="checkbox" name="licence" value="yes"> Atlas may publish my reading and assistance disclosure under CC BY 4.0</label>',"Submit reading")+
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
  if (p === "/review-desk/qualification") {
    const a = await account(req,env);
    if (!a && req.method === "GET") return page("Referee qualification",login(env));
    return qualification(req,env,a);
  }
  if (p === "/review-desk/identity") {
    const a = await account(req,env);
    if (!a && req.method === "GET") return page("Referee identity",login(env));
    return refereeIdentity(req,env,a);
  }
  if(p==="/assistant-work" && req.method==="GET"){
    const a=await account(req,env);
    if(!a)return page("Researcher sign-in",login(env,"","/account/passkeys?desk=assistant-work"));
    return assistantWorkPage(a,(await milestoneConsent(env,a.id))?.enabled);
  }
  if(p.startsWith("/contributions/") && req.method==="GET"){
    const a=await account(req,env);insist(a,"Sign in to see your submission",401);
    const row=await first(env,"SELECT id,nonce,status,feedback,proposal FROM drafts WHERE id=? AND owner=?",p.slice(15),a.id);
    insist(row,"Submission unavailable",404);
    const f=JSON.parse(row.proposal);
    const target=f.target;
    const mission=f.milestone && await first(env,"SELECT title FROM revisions WHERE id=? AND revision=?",target.id,target.revision);
    return page("Submission receipt",heading(f.title||"Your contribution")+"<p>Submission ID: "+esc(row.id)+"</p><p>Status: <strong>"+esc(row.status)+"</strong></p>"+
      (f.milestone?"<h2>Mission milestone</h2><p>"+link("/missions/"+url(target.id),mission?.title||target.id)+" · "+esc(f.milestone.id)+" · "+esc(f.milestone.pack?.body?.title||"")+" · "+esc(f.milestone.evidence_kind)+"</p>":"")+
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
    const taskReturn = /^\/work\/([a-z0-9-]+)\/return$/.exec(p);
    if (taskReturn) return importTaskReturn(req, env, taskReturn[1]);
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
    if(name==="milestone-consent"){
      insist(d.enable==="no","Use your passkey to allow submissions",403);
      await setMilestoneConsent(env,await account(req,env),d);
      return new Response(null,{status:303,headers:{location:"/assistant-work","cache-control":"no-store"}});
    }
    const { data, cookie } = await action(req, env, name, d, ctx);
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
  if (p === "/llms.txt")
    return txt(
      "Xeroth Atlas\nThe researcher adds the connector https://atlas.xeroth.ai/mcp to their assistant and signs in with their passkey when asked. The connector offers the prompt start, which takes an open milestone to a submitted receipt, and the tools next_milestone, get_task, submit, get_submission and my_work. For a manual first task use /assistants. The researcher copies a milestone into their ordinary chat and submits from Atlas. Never ask to see or print a secret. If a key was pasted into chat, the researcher revokes only that assistant key at /account/agents. Personal sign-in passkeys are separate.\nUse the read-only MCP tool check_pooled_proportion for rounded subgroup and pooled counts. The browser equivalent is /checks/pooled-counts. Use check_reported_test or /checks/reported-test for a printed statistic and probability. Use check_fisher_exact or /checks/fisher-exact for a two-by-two table.\nSearch papers, experiments and historical collections at /api/v1/collections?q=. Read each /api/v1/collections/{slug} and its record keys. Search Atlas publications at /api/v1/records. Missions (open research questions with milestones) are at /api/v1/missions; each has a brief at /api/v1/missions/{id}/brief. Use /api/v1/questions/{id}/brief for source and revision pins. Read-only MCP at /mcp. Preview returns at /contribute. Never include account keys or dataset bytes.",
    );
  if (p === "/questions") {
    u.pathname = "/missions";
    return Response.redirect(u.href, 301);
  }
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
    return proposePage(a, anchor);
  }
  if (p === "/missions/how") return howPage();
  const missionRoute =
    /^\/(api\/v1\/)?missions\/(urn(?::|%3A)xeroth-atlas(?::|%3A)question(?::|%3A)[a-f0-9-]{36})(\/brief|\/assistant)?$/i.exec(
      p,
    );
  if (missionRoute) {
    const id = decodeURIComponent(missionRoute[2]);
    const m = await missionView(
      env,
      await query(env, "questions/" + url(id), new URLSearchParams()),
    );
    if (missionRoute[3] === "/assistant") {
      insist(!missionRoute[1],"Unknown mission resource",404);
      const step=m.milestones.find(x=>x.id===sp.get("milestone"));
      insist(step,"Unknown milestone",404);
      const packs=await Promise.all(step.evidence.map(kind=>readMilestonePack(env,{record:m.id,revision:m.revision,milestone:step.id,evidence_kind:kind})));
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
    if (!a) return page("Your certificates",heading("Your certificates")+login(env));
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
              '<p>A claim stays open for '+claimWindow/60+' minutes after you sign it. Atlas records your accepted work and mints the certificate into your wallet within that time. If it lapses, nothing is lost: prepare a new claim.</p>'+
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
  if (
    p.startsWith("/work") ||
    p.startsWith("/api/work") ||
    p === "/api/return-schema.json" ||
    p.startsWith("/source-checks/")
  ) {
    const result = await workRoute(env, u);
    if (result) return result;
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
  const corpusRoute =
    /^\/(api\/v1\/)?(?:collections|aether)(?:\/([^/]+))?$/.exec(p);
  if (corpusRoute) {
    const slug = corpusRoute[2] && decodeURIComponent(corpusRoute[2]);
    return corpusRoute[1]
      ? json(await corpus(env, sp, slug))
      : corpusPage(env, sp, slug);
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
    const data = await proofReturns(env, sp, returnsRoute[2]);
    if (data.record) {
      if (env.PUBLISHED_ARCHIVE || env.REFERENCE_MODE==="upstream") {
        try {
          if(await sourceAvailable(env,data.record.id)) {
            data.source_files=sourcePath(data.record.id);
            if (!returnsRoute[1]) {
              const archived=await proofSource(env,sourceSnapshot,data.record.id);
              data.archived_submissions=(await archived.json()).submissions;
            }
          }
        } catch (err) {
          if (err.status!==503) throw err;
          data.source_files_status="archive unavailable";
        }
      }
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
    return returnsRoute[1] ? json(data) : returnPage(data, sp);
  }
  if (p === "/api/v1/library/current") return json(await currentFormalSearch(env,sp));
  if (p === "/api/v1/library/live") return json(await latestTheorems(env, sp));
  if (p === "/api/v1/library") return json(await librarySearch(env, sp));
  if (p === "/cloud-collections" || p === "/api/v1/cloud-collections") {
    const d = await cloud(env, sp);
    return p.startsWith("/api/") ? json(d) : cloudPage(d, sp);
  }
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
    return json({ ...records, collections, aether: collections });
  }
  if (p === "/api/v1/investigations")
    return json({
      ...(await query(env, "investigations", sp)),
      research_studies: await studies(env, sp),
    });
  if (p === "/api/v1/questions") {
    const gaps = await corpus(
      env,
      new URLSearchParams({ kind: "gap", q: sp.get("q") || "" }),
    );
    return json({
      ...(await query(env, "questions", sp)),
      research_tasks: findTasks(sp),
      paper_gaps: {
        entries: gaps.counts?.gap,
        collections: gaps.total,
        url: "/collections?kind=gap",
      },
    });
  }
  if (p.startsWith("/api/v1/")) return json(await query(env, p.slice(8), sp));
  if (p === "/api/catalogue") return legacyCatalogue(env, u);
  if (p === "/") {
    const [d, work] = await Promise.all([
      corpus(env, new URLSearchParams()),
      query(env, "records", new URLSearchParams({ limit: "8" })),
    ]);
    return page(
      "Xeroth Atlas",
      heading("Explore the research") +
        "<p>Trace a claim from its paper to the proof, measurement or calculation that tests it. Read the open questions or contribute a finding.</p>" +
        "<form action=/explore><label>Find a paper, result or study<input type=search name=q></label><button>Search Atlas</button></form>" +
        "<h2>" +
        link("/collections", "Research collections") +
        "</h2>" +
        coverage(d) +
        "<h2>" +
        link("/explore", "Atlas publications") +
        "</h2>" +
        listing(work.results) +
        "<p>" +
        link("/missions", "Missions") +
        " · " +
        link("/investigations", "Published investigations") +
        " · " +
        link("/contribute?record=new", "Start an investigation") +
        "</p>" +
        "<h2>" +
        link("/proof-returns", "Historical proof returns") +
        "</h2>" +
        returnList(
          await proofReturns(env, new URLSearchParams({ limit: "4" })),
        ) +
        "<p>" +
        link("/library", "Explore the Formalpedia reference library") +
        "</p>",
    );
  }
  if (
    p === "/explore" ||
    ["/proofs", "/investigations"].includes(p) ||
    p.startsWith("/fields/")
  ) {
    const title = p.startsWith("/fields/")
      ? {
          "mathematical-optics": "Mathematical optics",
          "abstract-algebra": "Abstract algebra",
          "mathematical-acoustics": "Mathematical acoustics",
        }[p.split("/")[2]]
      : p === "/explore"
        ? "Explore the record"
        : p.slice(1)[0].toUpperCase() + p.slice(2);
    insist(title, "Unknown field", 404);
    if (p.startsWith("/fields/")) sp.set("field", title);
    const result = await query(
      env,
      p === "/explore" || p.startsWith("/fields/") ? "records" : p.slice(1),
      sp,
    );
    const aether =
      p === "/explore"
        ? await corpus(env, new URLSearchParams({ q: sp.get("q") || "" }))
        : null;
    const lib =
      p === "/explore"
        ? await librarySearch(
            env,
            new URLSearchParams({ q: sp.get("q") || "" }),
          )
        : null;
    const next = new URLSearchParams(sp);
    next.set("snapshot", result.snapshot);
    next.set("after", result.next || "");
    return page(
      title,
      heading(title) +
        (p === "/investigations"
          ? "<p>" +
            link(
              "/collections/work-research?record=research%2FINDEX.md",
              "Experiment index",
            ) +
            " · " +
            link("/contribute?record=new", "Start a new investigation") +
            "</p>" +
            studiesList(await studies(env, sp)) +
            "<h2>Published through the contribution desk</h2>"
          : "") +
        (aether?.available
          ? "<h2>" +
            link(
              "/collections" + (sp.get("q") ? "?q=" + url(sp.get("q")) : ""),
              "Research collections",
            ) +
            "</h2>" +
            (sp.get("q")
              ? collectionLinks(
                  { ...aether, results: aether.results.slice(0, 6) },
                  sp.get("q"),
                )
              : coverage(aether))
          : "") +
        (p === "/proofs" || (p === "/explore" && sp.get("q"))
          ? "<h2>" +
            link(
              "/proof-returns" + (sp.get("q") ? "?q=" + url(sp.get("q")) : ""),
              "Historical proof returns",
            ) +
            "</h2>" +
            returnList(
              await proofReturns(
                env,
                new URLSearchParams({ limit: "5", q: sp.get("q") || "" }),
              ),
            ) +
            "<h2>Atlas records</h2>"
          : "") +
        (p === "/fields/mathematical-optics"
          ? "<p>Read the assumptions behind reference-field recovery, inspect the finite counterexample and investigate how variable gain changes the estimate.</p>"
          : p === "/fields/abstract-algebra"
            ? "<p>The subgroup correspondence theorem relates subgroups containing a normal subgroup to subgroups of the quotient. Follow its statement and proof into the formal library.</p>"
            : "") +
        '<form><label>Search text<input name=q value="' +
        esc(sp.get("q") || "") +
        '"></label>' +
        (p === "/explore"
          ? "<details><summary>Filter records</summary>" +
            [
              [
                "kind",
                "Record type",
                [
                  "statement",
                  "definition",
                  "interpretation",
                  "evidence",
                  "question",
                  "investigation",
                ],
              ],
              ["field", "Subject", ["Mathematical optics", "Abstract algebra"]],
              [
                "review",
                "Review",
                [
                  "unreviewed",
                  "editorially_reviewed",
                  "scientifically_reviewed",
                  "self_reviewed",
                  "mechanically_checked",
                ],
              ],
              [
                "evidence",
                "Proof check",
                ["not_requested", "replayed", "failed"],
              ],
            ]
              .map(
                ([k, label, opts]) =>
                  "<label>" +
                  label +
                  "<select name=" +
                  k +
                  "><option value=''>Any</option>" +
                  opts
                    .map(
                      (o) =>
                        "<option " +
                        (sp.get(k) === o ? "selected " : "") +
                        "value='" +
                        esc(o) +
                        "'>" +
                        esc(o.replaceAll("_", " ")) +
                        "</option>",
                    )
                    .join("") +
                  "</select></label>",
              )
              .join("") +
            "</details>"
          : "") +
        "<button>Search</button></form>" +
        listing(result.results) +
        (result.next ? link("?" + next, "Next records") : "") +
        (lib?.snapshot
          ? "<h2>Formalpedia library</h2>" +
            listing(lib.results) +
            (lib.next
              ? link(
                  "/library?q=" +
                    url(sp.get("q") || "") +
                    "&after=" +
                    url(lib.next) +
                    "&snapshot=" +
                    lib.snapshot,
                  "More library records",
                )
              : "")
          : ""),
    );
  }
  if (p === "/library") {
    const search =
      '<form><label>Exact Lean theorem name in the latest export<input name=theorem required value="' +
      esc(sp.get("theorem") || "") +
      '"></label><button>Find theorem</button></form>';
    const prefixForm = '<form><label>Search the current export by Lean name prefix<input name=prefix required></label><button>Search current export</button></form>';
    if (sp.has("prefix")) {
      const result = await currentFormalSearch(env,new URLSearchParams({q:sp.get("prefix"),allow_previous:"1"}));
      return page("Current formal library",heading("Current formal library") + prefixForm + "<p>Exported " + esc(result.generated_at) + (result.index_current ? "" : " · A newer export is being indexed.") +
        "</p><ul>" + result.results.map(r=>"<li>"+link("/library?theorem="+url(r.name)+"&environment="+r.environment,r.name)+" · "+esc(r.status)+"</li>").join("") +
        "</ul>" + (result.more ? "<p>Showing 30 matches. Enter a longer prefix to narrow the search.</p>" : result.results.length===0 ? "<p>No matching Lean names in this export.</p>" : ""));
    }
    if (sp.has("theorem")) {
      const lookup=new URLSearchParams(sp);
      lookup.set("allow_previous","1");
      const live = await latestTheorems(env, lookup);
      return page(
        "Latest Formalpedia theorem",
        heading("Latest Formalpedia theorem") +
          search +
          "<p>Exported " +
          esc(live.generated_at) + (live.index_current ? "" : " · A newer export is being indexed.") +
          "</p>" +
          (live.results.length
            ? live.results
                .map(
                  (r) =>
                    "<h2>" +
                    esc(r.theorem) +
                    "</h2><p>" +
                    esc(r.status) +
                    " · Mathlib " +
                    esc(r.environment) +
                    " · " +
                    link(r.source, "Statement") +
                    "</p><ul>" +
                    r.returned_submissions
                      .map(
                        (s) =>
                          "<li>" +
                          esc(s.author || s.id) +
                          " · " +
                          esc(s.raw_status) +
                          " · " +
                          link(s.exported_file, "Lean proof") +
                          "</li>",
                      )
                      .join("") +
                    "</ul>",
                )
                .join("")
            : "<p>No exact theorem in the selected export.</p>"),
      );
    }
    const result = await librarySearch(env, sp);
    const coverage = await query(
      env,
      "imports/formalpedia",
      new URLSearchParams(),
    );
    const next = new URLSearchParams(sp);
    next.set("after", result.next || "");
    next.set("snapshot", result.snapshot || "");
    return page(
      "Formalpedia",
      heading("Formalpedia") +
        prefixForm + search +
        (coverage.completed
          ? "<p>Search index from " +
            esc(coverage.completed.manifest.generated_at) +
            ".</p>"
          : "") +
        (coverage.latest_export
          ? "<p>" +
            link(
              "https://github.com/prove2me/formalpedia/tree/" +
                coverage.latest_export.snapshot,
              "Latest observed export",
            ) +
            " · " +
            esc(coverage.latest_export.generated_at) +
            (coverage.index_matches_latest_export
              ? ""
              : " · released since this search index") +
            "</p>"
          : "") +
        "<p>" +
        link("/proof-returns", "Historical proof results for papers") +
        "</p>" +
        listing(result.results) +
        (result.next ? link("?" + next, "Next library records") : ""),
    );
  }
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
  if (p.startsWith("/work/") && p.endsWith("/brief.md")) {
    let id = decodeURIComponent(p.split("/")[2]);
    return txt(
      (await query(env, "questions/" + url(id) + "/brief", sp)).markdown,
    );
  }
  if (/^\/(papers|datasets|proofs|investigations)\//.test(p)) {
    const historical = await catalogueEntry(env, u);
    if (historical) return historical;
  }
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
      v.record?.content.title || v.target?.title || "Record",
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
  if (p === "/account") return submissionsPage(await account(req,env),env,sp.get("after"),login(env));
  if (p === "/account/agents") return agentPage(env,await account(req,env));
  if (p === "/contribute") {
    const a = await account(req, env);
    if (!a)
      return page(
        "Contribute",
        login(env,sp.get("record") || "", "/account/passkeys?"+new URLSearchParams(sp)) +
          "<p>" +
          link(
            "/history/review-desk",
            "Sign in to an earlier case or submission",
          ) +
          "</p>",
      );
    const edit = sp.get("revise")
      ? await first(
          env,
          "SELECT id,nonce,proposal,feedback FROM drafts WHERE id=? AND owner=? AND status='revision requested'",
          sp.get("revise"),
          a.id,
        )
      : null;
    insist(!sp.has("revise") || edit, "No editable submission", 404);
    const old = edit ? JSON.parse(edit.proposal) : {};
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
    const selectedStep=r?.kind==="question" && milestonesOf(r).find(x=>x.id===sp.get("milestone"));
    const replayStep=r?.kind==="question" && milestonesOf(r).find(x=>x.id===(old.milestone?.id || sp.get("milestone")));
    const replayInterface=(old.milestone?.evidence_kind || sp.get("evidence_kind") || "calculation")==="calculation" && calculationInterface(r,replayStep);
    const replayText=replayInterface && interfaceText(replayInterface);
    const milestoneOnly=selectedStep && !edit && !sp.has("task_type");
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
      heading("Contribute a finding") + (!edit && !sp.has("record") ? "<p>"+link("/assistants","Start your first research task with Claude")+"</p>" : "") + link("/author-correspondence","Your author correspondence")+" · "+ (a.role==="contributor"?link("/blind-reading","Read an anonymous Lean declaration")+" · ":"")+ link("/account","Your submissions")+" · "+link("/account/passkeys","Manage passkeys")+" · "+link("/account/agents","Manage research agent keys")+" · "+link("/account/github","Link your GitHub account") +
        (!id ? "<p>"+link("/missions","Choose a mission and milestone")+" · "+link("/contribute?record=new","Start from a new source")+"</p>" : (
        (selectedStep?"<h2>"+esc(selectedStep.title)+"</h2><p>Mission: "+link("/missions/"+url(r.id),r.content.title)+" · "+esc(selectedStep.id)+"</p>":"")+
        (r
          ? "<p>Working from " + entry(r.id, r.content.title)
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
              hidden("previous", edit.nonce)
            : "") +
            hidden("target", r?.id || "new") +
            (r
              ? hidden("revision", r.revision)
              : field("field", "Research field", false, old.field || "")) +
            "<label>Contribution type<select name=mode><option value=investigation>Investigation</option><option value=correction>Correction</option></select></label>" +
            (r?.kind === "question"
              ? "<label>Mission milestone<select name=milestone><option value=''>No single milestone</option>" +
                milestonesOf(r)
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
                "</select></label>"+(replayText?"<p>"+esc(replayText)+"</p>":"")+(milestonesOf(r).some(m=>m.evidence.includes("experiment")) ?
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
              old.body || "",
            ) +
            field("method", "Method and assumptions", true, old.method || "") +
            field(
              "evidence",
              sp.has("milestone")?"Public HTTPS evidence link (optional with an attached file)":"Public HTTPS evidence link",
              false,
              old.source || (statementSource ? "https://arxiv.org/abs/"+statementSource.paper : ""),!sp.has("milestone"),
            ) +
            field(
              "locator",
              "Version and source locator",
              false,
              old.locator || (statementSource ? "Original source passage at UTF-8 byte "+statementSource.offset : ""),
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
                link("/api/v1/certificates/"+challenge.contribution+"/manifest.json","Read the original acceptance")+hidden("challenged_acceptance",challenge.manifest_sha256)+
                hidden("challenge_pack",(await challengePack()).sha256)+field("challenge_consequence","Which conclusions change if the objection is upheld?",true,old.scientific_challenge?.consequence||"",false) :
                '<label><input type="radio" name="task_type" value="18"'+(old.error_report || sp.get("task_type")==="18"?' checked':'')+'> Report an error in this revision</label>')+
              hidden("error_pack",(await errorReportPack()).sha256)+(r.content.field?"":field("error_research_field","Research field",false,old.field||"",false))+
              '<label>Evidence<select name="error_kind">'+[["reasoned_argument","Reasoned argument"],["numerical_recheck","Reproduced incompatible calculation"]].map(([k,label])=>'<option value="'+k+'"'+(old.error_report?.kind===k?' selected':'')+'>'+label+'</option>').join("")+'</select></label>'+
              '<label>Source field<select name="error_field">'+(await errorReportPack()).body.fields.filter(k=>typeof r.content[k]==="string").map(k=>'<option'+(old.error_report?.field===k?' selected':'')+'>'+k+'</option>').join("")+'</select></label>'+
              '<details><summary>Read the original text</summary>'+pre(Object.fromEntries((await errorReportPack()).body.fields.filter(k=>typeof r.content[k]==="string").map(k=>[k,r.content[k]])))+'</details>'+
              field("error_quote","Exact disputed passage",true,old.error_report?.quote||"",false)+field("error_statement","Specific claim alleged to be wrong",true,old.error_report?.statement||"",false)+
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
              (r.content.field?"":field("explanation_field","Field for review",false,old.field||"",false))+
              '<p>In the finding above, use one paragraph per line. For each paragraph, give the source field and an exact extract on the corresponding line below. Separate the field and extract with |.</p>'+
              '<details><summary>Read the source revision</summary>'+pre(Object.fromEntries((await explanationPack()).body.fields.filter(key=>typeof r.content[key]==="string").map(key=>[key,r.content[key]])))+'</details>'+
              field("explanation_sources","Source field and extract for each paragraph",true,old.explanation?.anchors.map(a=>a.field+" | "+a.quote).join("\n")||"",false)+'</details>' : "")+
            (r?.content.error_report && (old.author_response || sp.get("task_type")==="21") ? '<label><input type="radio" name="task_type" value="21" checked> Record the author’s response</label>'+
              hidden("exchange",old.author_response?.exchange||sp.get("exchange")||"")+hidden("response_pack",(await responsePack()).sha256)+
              link("/author-correspondence","Read the exact question and authorised response") : "")+
            (metadata ? "<h2>Correct metadata or attribution</h2>"+'<label><input type="radio" name="task_type" value="35" checked> Correct '+esc(metadata.label)+'</label>'+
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
              hidden("disproof_pack_sha256",(await disproofPack()).sha256)+field("counterexample_values","Integer inputs in declaration order",false,old.target_disproof?.target.formal_challenge.worked_values.join(",")||"",false)+
              field("counterexample_origin","Who found this counterexample and what are you contributing?",true,old.target_disproof?.attribution||"",false)+'</details>' : "")+
            (r?.content?.source_claim ? '<details'+(old.formal_statement || sp.get("task_type")==="5"?' open':'')+'><summary>State this claim in Lean</summary><label><input type="radio" name="task_type" value="5"'+(old.formal_statement || sp.get("task_type")==="5"?' checked':'')+'> Submit a formal statement</label>'+
              link("/api/v1/task-packs/formal-statement","Read the statement instructions")+hidden("statement_pack_sha256",(await statementPack()).sha256)+
              field("lean_theorem","Fully qualified theorem name",false,old.formal_statement?.target.formal_challenge.theorem||"",false)+
              field("lean_source","Lean imports and exact theorem declaration",true,old.formal_statement?.target.formal_challenge.source||"",false)+
              field("worked_values","Worked input for each variable, separated by commas",false,old.formal_statement?.target.formal_challenge.worked_values?.join(",")||"",false)+
              '<p>The source receipt for the selected claim must match the attached passage.</p></details>' : "")+
            (r?.content?.source_claim ? '<details'+(old.printed_number || sp.get("task_type")==="14"?' open':'')+'><summary>Reproduce a printed number</summary><label><input type="radio" name="task_type" value="14"'+(old.printed_number || sp.get("task_type")==="14"?' checked':'')+'> Submit a reproduction of this exact claim</label>'+
              hidden("reproduction_pack",(await printedNumberPack()).sha256)+
              '<p>Attach one complete Python program. Print one line containing the quantity, computed decimal and units, separated by tabs. Use 1 for a dimensionless number.</p>'+
              [["printed_quantity","Quantity","quantity"],["printed_value","Decimal as printed in the quotation","printed"],["printed_unit","Units","unit"],["printed_conditions","Conditions to reproduce","conditions"],["printed_inputs","Input values, or the version and location of external inputs","inputs"]].map(([name,label,key])=>field(name,label,false,old.printed_number?.[key]||"",false)).join("")+'</details>' : "")+
            '<label><input type="radio" name="task_type" value=""'+(!challenge && !metadata && !old.author_response && sp.get("task_type")!=="21" && !old.replication && sp.get("task_type")!=="32" && !old.calculator && sp.get("task_type")!=="40" && !old.proof_port && sp.get("task_type")!=="13" && !old.target_disproof && sp.get("task_type")!=="11" && !old.formal_statement && !old.prior_work && !old.measurement && !old.source_claim && !old.reading_gap && !old.printed_number && !old.explanation && !old.error_report && !old.scientific_correction && !(r?.content.error_report && sp.get("task_type")==="20") && !(r && ["16","18","30"].includes(sp.get("task_type"))) && !(["1","2"].includes(sp.get("task_type")) || (["5","14"].includes(sp.get("task_type")) && r?.content?.source_claim))?' checked':'')+'> Other contribution</label>')+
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
            '<label>Material assistance and prior exposure (1–1,000 characters)<textarea required maxlength="1000" name="assistance">'+esc(old.assistance||"")+'</textarea></label>'  + field("author_models","Models used to produce the work (one identifier per line, or none)",true,old.author_models?.join("\n") || (old.author_models ? "none" : ""),false) +
            Array.from(
              { length: 6 },
              (_, i) =>
                "<details><summary>Add a proof, calculation or explanation " +
                (i + 1) +
                '</summary><label>Purpose<select name="attachment' +
                (i + 1) +
                '_purpose"><option value="explanation">Explanation (CC BY 4.0)</option><option value="proof">Lean proof (Apache-2.0)</option><option value="calculation">Calculation code or output (Apache-2.0)</option></select></label><label>UTF-8 text, up to 2 MiB<input type=file name="attachment' +
                (i + 1) +
                '_text"></label></details>',
            ).join("") +
            "<label>Private contact (optional)<input name=contact type=email></label>",
          "Preview contribution",
        ) +
        "")) +
        '<p id="preview-status" role="alert" tabindex="-1"></p><script type="module" src="/preview-form.mjs"></script>'+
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
  if (p === "/review-desk") {
    const a = await account(req, env);
    if (!a)
      return page(
        "Review desk",
        login(env) +
          "<h2>Existing cases and correspondence</h2><p>Use your existing case desk key to open an earlier review, receipt or author reply.</p>" +
          link("/history/review-desk", "Open the case review desk"),
      );
    if (a.role === "contributor" && !a.referee) return page("Review desk",heading("Review desk") + link("/author-correspondence","Your author correspondence")+" · "+link("/review-desk/identity","Referee identity verification") + "<p>" + link("/review-desk/qualification","Qualify as a referee") + "</p>");
    const {results:drafts,next:nextDraft} = await reviewPage(env, a, true, sp.get("draft_after") || "");
    const questionPage =
      a.role === "editor"
        ? await query(
            env,
            "questions",
            new URLSearchParams({ limit: "24", after: sp.get("after") || "" }),
          )
        : { results: [] };
    const questions = new Map(questionPage.results.map((q) => [q.id, q]));
    for (const d of drafts) {
      const { target } = d.proposal;
      if (
        a.role === "editor" &&
        target.id.startsWith("urn:xeroth-atlas:question:") &&
        !questions.has(target.id)
      ) {
        const q = await query(
          env,
          "questions/" + url(target.id),
          new URLSearchParams(),
        );
        questions.set(target.id, {
          ...q.record,
          question_review_revision: q.question_review?.revision,
        });
      }
    }
    const fidelityPack=await missionReviewPack(7);
    return page(
      "Review desk",
      heading("Review desk") + (isReferee(a) ? link("/scientific-audits","Audit a randomly assigned result")+" · " : "")+link("/author-correspondence","Your author correspondence")+" · " +
        (a.role==="editor" ? "<p>"+link("/review-desk/draws","Audit referee assignments")+"</p>" : "")+
        link("/review-desk/qualification","Qualify as a referee") +
        (isReferee(a) && !drafts.length ? "<p>You have no assigned submissions.</p>" : "") +
        drafts
          .map(
            (d) =>
              "<section>" +
              link(
                "/records/" +
                  url(d.proposal.target.id) +
                  "/revisions/" +
                  d.proposal.target.revision,
                "Inspect the exact research record",
              ) +
              dl(d.proposal) +
              (d.proposal.reading_gap ? link("/api/v1/reading-gaps?paper="+url(d.proposal.reading_gap.paper),"Inspect earlier reading gaps for this paper") : "") +
              (d.proposal.source_claim ? link("/api/v1/source-claims?paper="+url(d.proposal.source_claim.paper),"Inspect previously accepted claims from this paper version") : "") +
              (d.proof_opening ? "<h3>Proposed theorem checks</h3>"+workedConclusions(d.proof_opening)+pre(d.proof_opening) : "") +
              (d.calculation_replay ? "<h3>Isolated calculation output</h3>"+pre(d.calculation_replay) : "") +
              (d.proof_replay ? "<h3>Mechanical proof replay</h3>"+prerequisiteChecks(d.proof_replay.prerequisite_replays)+
                "<details><summary>Kernel receipt and checked files</summary>"+pre(d.proof_replay)+"</details>" :
                d.proposal.proof_review_version ? "<p>Awaiting the two-kernel receipt. An accepting assessment requires the checked proof.</p>" : "") +
              (d.round ? "<h3>Assigned referee verdicts</h3>" + dl(d.round) : "") +
              (d.assessment
                ? "<h3>Retained assessment of this submission</h3>" +
                  dl(d.assessment.body)
                : "") +
              (d.proposal.artifacts || [])
                .map((a) =>
                  link(
                    "/draft-files/" + d.id + "/" + a.sha256,
                    "Inspect " + a.purpose,
                  ),
                )
                .join(" · ") +
              (isReferee(a) && !d.assessment
                ? form("recuse", hidden("draft", d.id) + hidden("proposal_sha", d.nonce) +
                    field("reason", "Private reason for stepping aside", true), "Decline this review")
                : "") +
              (isReferee(a) && d.proposal.prior_work?.review_method && !d.assessment ? form("rerun-prior-work",hidden("draft",d.id)+hidden("proposal_sha",d.nonce),"Rerun my assigned query") : "")+
              (isReferee(a) && d.assessment
                ? "<p>Your assessment is final for this revision.</p>"
                : form(
                    "assess",
                    hidden("draft", d.id) +
                      hidden("proposal_sha", d.nonce) +
                      (isReferee(a) && d.proposal.prior_work ? hidden("search_sha256",d.proposal.prior_work.sha256)+d.proposal.prior_work.queries.map(q=>link("/prior-work?"+new URLSearchParams({q:q.query,checkpoint:q.checkpoint}),q.query)).join(" · ")+
                        (d.proposal.prior_work.review_method ? field("search_replay","Receipt from your assigned rerun") : "")+
                        field("search_assessment","Assess the coverage of the rerun searches and any omitted work",true) : "")+
                      (isReferee(a) && d.proposal.printed_number ? codeAssessmentFields(d) : "") +
                      (isReferee(a) && missionTask(d.proposal) ? missionAssessmentFields(d.proposal) : "") +
                      (d.round?.senior_assignment ? link("/api/v1/task-packs/senior-review","Read the senior adjudication task") : "")+
                      (isReferee(a) && d.proposal.author_response ? hidden("response_sha256",d.proposal.author_response.sha256)+dl(d.proposal.author_response)+
                        field("response_comparison","Check the wording, author’s recorded role and release permission",true,"",false) : "")+
                      (isReferee(a) && d.proposal.metadata_correction ? hidden("metadata_sha256",d.proposal.metadata_correction.sha256)+
                        dl({field:d.proposal.metadata_correction.field,before:d.proposal.metadata_correction.before,proposed:d.proposal.metadata_correction.value})+
                        field("metadata_comparison","Compare the current value and the proposed correction",true,"",false)+field("metadata_source_check","Identify the primary source evidence you checked",true,"",false) : "")+
                      (isReferee(a) && d.proposal.scientific_correction ? hidden("correction_sha256",d.proposal.scientific_correction.sha256)+
                        field("correction_comparison","Compare the replacement with the original passage and the confirmed error",true,"",false)+field("correction_check","Show your independent check of the replacement",true,"",false)+
                        field("correction_scope","Account for any change to assumptions and conditions",true,"",false) : "")+
                      (isReferee(a) && d.proposal.scientific_challenge ? dl(d.proposal.scientific_challenge)+hidden("challenge_sha256",d.proposal.scientific_challenge.sha256)+field("challenge_review","Independently check the effect on the original conclusion",true,"",false) : "")+
                      (isReferee(a) && d.proposal.error_report ? hidden("error_sha256",d.proposal.error_report.sha256)+link("/api/v1/task-packs/error-review","Read the independent error referee instructions (task 19)") +
                        '<label>Conclusion on the allegation<select name="error_outcome"><option value="">Choose</option><option>confirmed</option><option>refuted</option><option>unresolved</option><option>duplicate</option></select></label>'+
                        field("error_check","Independent check of the exact claim and its assumptions",true,"",false)+field("error_alternative","Strongest alternative explanation and your finding",true,"",false)+field("error_prior","Earlier reports you checked",true,"",false) : "")+
                      (isReferee(a) && (d.proposal.source_claim || d.proposal.reading_gap) ? "<p>A completed reading review can earn its own certificate whether you accept or reject. The public receipt identifies the paper, source passage and sealed assessment. Your private assessment text stays in the desk.</p>" : "")+
                      (isReferee(a) && d.proposal.milestone?.pack?.body.approved_plan && d.proposal.milestone.pack.body.plan_root===d.proposal.milestone.id ? field("plan_use_comparison","Trace the completed proof through the accepted lemmas, including the inference where each is used",true,"",false) : "")+
                      (isReferee(a) && d.proposal.proof_plan ? hidden("plan_sha256",d.proposal.proof_plan.sha256)+pre(d.proposal.proof_plan.steps)+field("plan_comparison","Check how each lemma contributes to the fixed target",true,"",false) : "")+
                      (isReferee(a) && d.proposal.replication ? replicationReviewForm(d.proposal.replication) : "")+
                      (isReferee(a) && d.proposal.measurement ? measurementReviewForm(d.proposal.measurement) : "")+
                      (isReferee(a) && d.proposal.explanation ? hidden("explanation_sha256",d.proposal.explanation.sha256)+
                        field("explanation_comparisons","Compare each paragraph with its source. Give one comparison per line.",true,"",false)+
                        field("explanation_scope","Check scientific scope, missing conditions and readability",true,"",false) : "")+
                      (isReferee(a) && d.proposal.experiment ? field("source_code_comparison","Compare the registered prediction, protocol, code and both observations. Explain any contrary outcome and limitations.",true,"",false) : "")+
                      (isReferee(a) && d.proposal.printed_number ? field("source_code_comparison","Read every line of the submitted program. Compare the inputs and units to the paper and give your independent recalculation or changed-input check.",true,"",false) : "")+
                      (isReferee(a) && d.proposal.proof_review_version && d.proof_replay_sha256 ? hidden("proof_replay_sha256",d.proof_replay_sha256) : "")+
                      (isReferee(a) && d.calculation_replay ? hidden("calculation_sha256",d.calculation_replay.digest)+"<p>Review the calculation source and compare its isolated output with the claimed quantity, units and printed precision. Record your comparison under evidence inspected.</p>" : "")+
                      (isReferee(a) && d.proposal.reading_gap ? hidden("reading_gap_sha256",d.proposal.reading_gap.sha256)+
                        field("reading_test","Test the stated limit against the figure, notation or cited material. Record what you found.",true)+
                        field("reading_prior_search","Which earlier reports did you check for the same gap?",true) : "")+
                      (isReferee(a) && d.proposal.source_claim ? hidden("claim_sha256",d.proposal.source_claim.sha256)+
                        field("claim_comparison","Compare the single claim, conditions, units, definitions and regime against the source.",true)+
                        field("claim_prior_search","List earlier records checked. Does the claim repeat or split a previous assertion?",true) : "")+
                      (isReferee(a) && d.proposal.gap_resolution ?
                        hidden("resolution_sha256",d.proposal.gap_resolution.sha256)+field("resolution_test",
                        "Check both revisions. Did this completion use new material, or was the original task already possible?",true) : "")+
                      (isReferee(a) && d.proposal.gap ? hidden("gap_sha256",d.proposal.gap.sha256)+
                        field("gap_test","Record the result of your test. "+d.proposal.gap.review_test,true) : "")+
                      (isReferee(a) && needsComparison(d.proof_opening)
                        ? hidden("readback_sha256",d.proof_opening_sha)+(d.proposal.target_disproof && d.proof_opening[0]?.worked_conclusion?.status==="refuted_at_input" ? '<label><input type="checkbox" name="counterexample_sha256" value="'+esc(d.proof_opening[0].worked_conclusion.receipt.solution_sha256)+'"> I compared this exact counterexample, including every assumption, with the registered statement and its source.</label>' : "")+fidelityFields(d,fidelityPack)+(d.proof_opening.some(c=>c.prior_search) ?
                          '<label><input type="checkbox" name="prior_search_confirmed" value="yes"> I checked the Atlas and Formalpedia search results and the researcher’s prior-work search. Detail any close match in the comparison below.</label>' : "")+(d.proof_opening.some(c=>c.fidelity_sha256)
                          ? '<label><input type="checkbox" name="fidelity_confirmed" value="yes"> The verified passage supports the formal statement under its recorded assumptions.</label>' : "")+field("source_comparison","Compare the blind reading with the cited source. Give the passage and any change of assumptions or conclusion.",true)
                        : "") +
                      (isReferee(a) ? '<label>Verdict<select name=verdict required><option value="">Choose a verdict</option><option value=accept>Accept</option><option value=reject>Reject</option></select></label>' : "") +
                      field("reason", "Assessment", true) +
                      field("inspected", "Evidence inspected", true) +
                      (isReferee(a) ?
                        '<label>Review basis<select name=basis required><option value="">Choose your method</option><option value=independent_person>Independent review without a model</option><option value=second_model>Independent review with a model</option></select></label>'+
                        field("reviewer_models","Models used for this review (one identifier per line)",true,"",false) :
                        '<label>Review basis<select name=basis><option value=operator>Operator check</option><option value=self>Self-check</option><option value=unknown>Unknown</option></select></label>')+
                      '<label>Review assistance, relationships and prior exposure<textarea name=disclosure></textarea></label><label><input type=checkbox name=independence value=yes> I am a separate person and have disclosed any relationship or prior exposure.</label>' ,
                    d.round?.senior_assignment ? "Resolve the disputed review" : isReferee(a) ? "Submit final assessment for this revision" : "Retain assessment",
                  )) +
              (a.role === "editor"
                ? form(
                    "decide",
                    hidden("draft", d.id) +
                      hidden("proposal_sha", d.nonce) +
                      hidden("assessment", d.assessment?.id || "") +
                      (questions.has(d.proposal.target.id)
                        ? hidden(
                            "previous_question_review",
                            questions.get(d.proposal.target.id)
                              .question_review_revision || "",
                          ) +
                          '<label>Question disposition on acceptance<select name=disposition><option value="">Keep current disposition</option>' +
                          choices(outcomeStates) +
                          "</select></label>"
                        : "") +
                      "<label>Decision<select name=decision><option>accepted</option><option>revision requested</option><option>closed</option></select></label>" +
                      field("reason", "Reason", true),
                    "Record decision",
                  )
                : "") +
              "</section>",
          )
          .join("") +
        (nextDraft ? link("/review-desk?draft_after="+url(nextDraft)+(sp.has("after") ? "&after="+url(sp.get("after")) : ""), "More assigned submissions") : "") +
        (a.role === "editor"
          ? "<h2>Review research questions</h2>" +
            questionPage.results
              .map(
                (q) =>
                  "<details><summary>" +
                  esc(q.title) +
                  " · " +
                  esc(q.status.question_disposition || "candidate") +
                  "</summary>" +
                  entry(q.id, "Read the question and its sources") +
                  form(
                    "review-question",
                    hidden("record", q.id) +
                      hidden("revision", q.revision) +
                      hidden("previous", q.question_review_revision || "") +
                      "<label>Disposition<select name=disposition>" +
                      choices(selectionStates) +
                      "</select></label>" +
                      field(
                        "inspected",
                        "Evidence and source locators inspected",
                        true,
                      ) +
                      field("reason", "Relevance, scope and reason", true),
                    "Publish question review",
                  ) +
                  "</details>",
              )
              .join("") +
            (questionPage.next
              ? link(
                  "/review-desk?after=" + url(questionPage.next) + (sp.has("draft_after") ? "&draft_after="+url(sp.get("draft_after")) : ""),
                  "More research questions",
                )
              : "")
          : ""),
    );
  }
  if (p === "/changes" || p === "/downloads") {
    const result = await query(
      env,
      p === "/changes" ? "changes" : "releases",
      sp,
    );
    const run = p === "/downloads" ? await currentLibrary(env) : null;
    const research =
      p === "/downloads" ? await corpus(env, new URLSearchParams()) : null;
    return page(
      p.slice(1),
      heading(p === "/changes" ? "Public changes" : "Download the record") +
        (p === "/changes"
          ? "<p>" +
            link(
              "/collections?view=changes",
              "Changes to papers and research collections",
            ) +
            " · " +
            link("/proof-returns?view=changes", "Theorem status changes") +
            "</p>"
          : research?.available
            ? "<h2>Research archive</h2><p>" +
              link(
                research.manifest_url,
                "Download the compressed corpus manifest",
              ) +
              " · " +
              link("/api/v1/collections", "Browse the collections API") +
              " · " +
              link("/cloud-collections", "Cloud evidence inventory") +
              "</p><p>Restore the publications, research collections and current theorem observations together.</p>" +
              pre("python scripts/verify_archive.py --directory atlas-recovery")
            : "") +
        (p === "/downloads"
          ? (run
              ? "<h2>Formalpedia source</h2>" +
                link(
                  "https://github.com/prove2me/formalpedia/tree/" +
                    run.snapshot,
                  "Open the pinned upstream snapshot",
                ) +
                "<p>Atlas retains the evidence used in its publications. Read the wider mathematical library at its source.</p>"
              : "") +
            "<h2>Atlas publications</h2><p>Restore a fresh public index with the release manifest and hash-checked chunks.</p>" +
            pre(
              "uv run python -m atlas restore --store https://archive.atlas.xeroth.ai --database restored.sqlite",
            )
          : "") +
        result.results
          .map(
            (r) =>
              "<h2>Publication " +
              r.seq +
              "</h2>" +
              (r.manifest
                ? link(r.manifest, "Release manifest")
                : "Archive pending") +
              "<ul>" +
              r.changes
                .map(
                  (c) =>
                    "<li>" +
                    link(
                      "/records/" + url(c.id) + "/revisions/" + c.revision,
                      c.id,
                    ) +
                    "</li>",
                )
                .join("") +
              "</ul>",
          )
          .join("") +
        (result.next ? link("?before=" + result.next, "Earlier changes") : ""),
    );
  }
  if (p.startsWith("/contributors/")) {
    const name = decodeURIComponent(p.slice(14));
    const rows = await all(
      env,
      "SELECT DISTINCT r.id,r.title,r.kind FROM revisions r JOIN heads USING(id,revision) WHERE EXISTS(SELECT 1 FROM json_each(r.body,'$.content.authors') a WHERE json_extract(a.value,'$.name')=?) OR EXISTS(SELECT 1 FROM json_each(r.body,'$.content.contributors') c WHERE json_extract(c.value,'$.name')=?) LIMIT 100",
      name,
      name,
    );
    return page(
      name,
      heading(name) +
        "<p>Public attribution by displayed name.</p>" +
        listing(rows),
    );
  }
  if(p==="/assistants")return page("Start researching with Claude",heading("Start researching with Claude")+
    "<ol><li>Choose a mission that interests you and find an open milestone.</li><li>Select <strong>Work on this with Claude</strong>. Copy the task into your usual Claude chat.</li><li>When you have evidence, return to Atlas to review and submit it under your name.</li></ol>"+
    link("/missions","Choose a research mission")+"<p>"+link("/assistant-work","Let my assistant submit milestone work")+"</p>"+
    "<details><summary>Already using a connected assistant?</summary><p>Say <strong>start</strong>. "+link("/llms.txt","Connection instructions")+" · "+link("/account/agents","Manage assistant keys")+"</p></details>");
  const pages = {
    about: [
      "About Xeroth Atlas",
      "Atlas connects mathematical claims to sources, proofs, assumptions and open questions.",
    ],
    governance: [
      "Governance",
      "Graham Wallington is founding maintainer. Submit a challenge against an exact revision using the contribution form. Give the disputed premise or interpretation, evidence and a reason. A reviewer records the assessment and an editor records the decision.",
    ],
    licensing: [
      "Licensing",
      "Original software and proof tooling use Apache-2.0. Original research prose uses CC BY 4.0. Each record and artifact carries its terms and attribution. Cited documents remain subject to their original terms.",
    ],
  };
  if (pages[p.slice(1)]) {
    const [title, body] = pages[p.slice(1)];
    return page(
      title,
      heading(title) +
        "<p>" +
        body +
        "</p>" +
        link(
          "https://github.com/OpenXeroth/xeroth-atlas",
          "Public source and contribution instructions",
        ),
    );
  }
  if (env.ASSETS) {
    const asset = await env.ASSETS.fetch(req);
    if (asset.status !== 404) return asset;
  }
  throw new Failure(404, "Unknown public resource");
}
// The restricted preview is open to visitors but must stay out of search results.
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
