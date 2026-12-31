import {foundership,founderActive,foundingRuling,plainResult} from "./founding-review.mjs";
import {sourceNotices} from "./missions.mjs";
import {checkClaim} from "./claim-check.mjs";
import {disputedRevision,returnClock,returnDecision,revisionTable} from "./revision-loop.mjs";
import {workingAssistant,reviewSeats,pairReport,soundPair,cannotJudge} from "./paired-review.mjs";
import {publishFaults} from "./confirmed-faults.mjs";
import {publicJob} from "./job-form.mjs";
import {acceptJob,accepted,numberToRun,prepareJob} from "./jobs.mjs";
import {offerRecorded} from "./offered-work.mjs";
import {plantFaults,scorePlants} from "./planted-faults.mjs";
import {buildsOnRole,earlierVersion,offerPublishedEvidence} from "./published-evidence.mjs";
import {askedCorrections,correctionRequest,correctionsMade,hasProbes,quotedChanges,readCorrections,readProbes,withCorrectedSentences} from "./review-report.mjs";
import {validateEntryPoint} from "./python-source.mjs";
import {replaySpec} from "./calculation-replay.mjs";
import {completedPlans} from "./plan-completion.mjs";
import {proposedProofPlan,checkPlanApproval,guardPlanPublication,publishedLemma} from "./proof-plan.mjs";
import {milestoneDependencies} from "./milestone-dependencies.mjs";
import {claimMaintainerReview} from "./maintainer-credit.mjs";
import {claimDocument} from "./document-credit.mjs";
import {beginGitHub,finishGitHub} from "./github-account.mjs";
import {drawAudit,submitAudit} from "./random-audit.mjs";
import {recordedDecision} from "./science-decision.mjs";
import {prepareChallenge,checkChallenge,upholdChallenge} from "./scientific-challenge.mjs";
import {askAuthor,answerAuthor,prepareResponse,compareResponse,responseAward} from "./author-response.mjs";
import {prepareMetadata,metadataReview,metadataAward} from "./metadata-correction.mjs";
import {prepareCalculator,acceptCalculator} from "./calculator-trial.mjs";
import {preparePort,acceptPort} from "./contributor-proof-port.mjs";
import {prepareDisproof,acceptDisproof,disproofReview} from "./target-disproof.mjs";
import {drawBlindWork,submitBlindReading,selectedBlindReading} from "./blind-contributor.mjs";
import {formalStatement,acceptFormalStatement,statedBefore,statementsOf} from "./formal-statement.mjs";
import {publishSeniorCredits} from "./senior-service.mjs";
import {preparePriorWork,rerunPriorWork,reviewPriorWork,searchAward,omissionStatement} from "./prior-work-search.mjs";
import {codeReviewInput,publishCodeReviews} from "./calculation-review.mjs";
import {missionReviewInput,publishMissionReviews,reviewView} from "./mission-review.mjs";
import {publishErrorReviewCredits} from "./error-review-service.mjs";
import {enableScienceDecisions,isStandaloneScience,settleScienceDecisions} from "./science-decision.mjs";
import {recordPairAudit} from "./referee-draws.mjs";
import {readingGap,acceptReadingGap} from "./source-reading-gap.mjs";
import {sourceClaim,acceptSourceClaim} from "./source-claim.mjs";
import {missionProposalPack} from "./mission-proposal-pack.mjs";
import {prepareCorrection,correctionAward,correctionAssessment} from "./scientific-correction.mjs";
import {prepareErrorReport,errorAssessment,errorAward,refutationStatement} from "./error-report.mjs";
import {readingReviewed,publishReadingCredits} from "./reading-review.mjs";
import {prepareReplication,replicationReview,acceptReplication} from "./independent-replication.mjs";
import {prepareMeasurement,measurementReview,measurementReviews,measurementAward} from "./measurement.mjs";
import {prepareExplanation,readExplanation,explanationAward} from "./record-explanation.mjs";
import {technicalReturn} from "./technical-return.mjs";
import {versionsOf} from "./submission-history.mjs";
import {oneSeat,returnStuck,undecided} from "./stuck-work.mjs";
import {resolutionFields,confirmResolution,retainParties,refutationWrites} from "./gap-resolution.mjs";
import {gapReturn,reviewedGap} from "./gap-return.mjs";
import {needsComparison,priorQualification,provedBefore} from "./statement-checks.mjs";
import { passageEvidence } from "./source-passage.mjs";
import { gapPack, milestonePack } from "./milestone-pack.mjs";
import { checkMissionAwardLimits, restsOnError } from "./mission-award-limits.mjs";
import {modelReport,stamp} from "./ai-disclosure.mjs";
import { declaredModels, independentReview } from "./review-independence.mjs";
import { numericalEvidence } from "./numerical-evidence.mjs";
import { openingFaults, openingForAcceptance } from "./proof-opening.mjs";
import {printedNumber,reproductionAward} from "./printed-number.mjs";
import { experimentPlan,registerExperiment,lodgingReceipt } from "./preregistered-experiment.mjs";
import { requiredCalculation } from "./calculation-admission.mjs";
import { byCheckers, machineChecked, proofFault, requiredProof, reviewedProofDigest } from "./proof-admission.mjs";
import { codeOnly, speaks } from "./lean-statement.mjs";
import { claimAction } from "./certificate-claim.mjs";
import { contributionAward,identityMode,onceProved,reviewMode } from "./contribution-certificates.mjs";
import { adjudicate } from "./senior-review.mjs";
import { recuse } from "./review-recusal.mjs";
import { drawRounds, prepareRounds, sealReview } from "./referee-round.mjs";
import { missionReader } from "./review-queue.mjs";
import { fromResearchRegister } from "./record.mjs";
import { fieldLimits } from "./assisted-milestone.mjs";
import {withResult} from "./open-question.mjs";
import { aetherRecord } from "./aether.mjs";
import { questionReview } from "./question-review.mjs";
import { currentLibrary } from "./reference.mjs";
import { publicMission } from "./public-mission.mjs";
import { formalTarget, libraryRecord } from "./library.mjs";
import { attachments, proofFile, stage, admit } from "./attachments.mjs";
import {
  sha,
  first,
  all,
  sql,
  words,
  external,
  insist,
  demand,
  now,
  canonical,
  make,
  edge,
  pin,
  hex,
} from "./record.mjs";
import { publish, flush } from "./publication.mjs";
import {
  proposalFields,
  acceptedMission,
  submittedMilestone,
  milestonesOf,
  publicSources,
  crewAction,
  recordPins,
  earlierResults,
  reviewLabel,
} from "./missions.mjs";
import {browserSession} from "./passkeys.mjs";
import {agentAccount,agentAction,agentGrant,isAgentRequest} from "./agent-keys.mjs";
import {fieldOf,isReferee,subject} from "./referee-fields.mjs";
export async function account(req, env) {
  if(isAgentRequest(req)) return agentAccount(req,env);
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const cookies = req.headers.get("cookie") || "";
  const auth = bearer || /\batlas_key=([a-f0-9]{64})\b/.exec(cookies)?.[1];
  const user = auth && hex(auth)
    ? await first(
        env,
        "SELECT id,credit,role FROM desk_accounts WHERE key_hash=? AND disabled=0",
        await sha(auth),
      )
    : null;
  const signed=user || (!bearer ? await browserSession(req,env) : null);
  return missionReader(req, signed && await appointedReferee(env,signed), env.MISSION_READER_ACCOUNT);
}
// A contributor appointed to a field keeps the contributor role and is also a referee.
export async function isAppointed(env,id){
  const mode=reviewMode(env);
  return Boolean(mode && await first(env,"SELECT 1 FROM sqlite_master WHERE name='reviewer_fields'") &&
    await first(env,"SELECT 1 FROM reviewer_fields WHERE reviewer=? AND mode=?",id,mode));
}
async function appointedReferee(env,signed){
  if(signed.role!=="contributor" || signed.agentKey) return signed;
  return await isAppointed(env,signed.id) ? {...signed,referee:true} : signed;
}
const status = {
  origin: "native_atlas",
  publication: "published_contribution",
  atlas_proof_check: "not_requested",
  source_correspondence: "not_reviewed",
  review: "editorially_reviewed",
  novelty: "not_assessed",
};
async function resolveTarget(env, id, revision, historical = false) {
  if (historical) {
    const row=await first(env,"SELECT r.body FROM revisions r JOIN publications p ON p.seq=r.seq WHERE r.id=? AND r.revision=? AND p.archived=1",id,revision);
    if(row)return {record:JSON.parse(row.body),imports:[]};
  }
  const head = await first(
    env,
    "SELECT r.body FROM revisions r JOIN heads USING(id,revision) WHERE id=?",
    id,
  );
  if (!head || fromResearchRegister(JSON.parse(head.body).content.provenance)) {
    // The revision named may set out the same record differently. It is refused when the record has changed.
    const aether = await aetherRecord(env, id, revision) || await aetherRecord(env, id);
    if (aether) {
      const base = head && JSON.parse(head.body).revision, latest = aether.changed_since ? aether.changed_since.revision : aether.record.revision;
      insist(
        aether.record.revision === revision && !aether.changed_since,
        "Source changed since review",
        409,
        // A record that no collection lists for a time may come back as it was. The work then waits for it.
        latest ? {taken:"A record that this work names has changed since it was sent, so the work is not published. "+id+" is now at revision "+latest+". Read what changed, and send the work again with that revision."} : undefined,
      );
      return {
        record: aether.record,
        imports:
          base === revision
            ? []
            : [{ r: aether.record, base: base || null, status: aether.status }],
      };
    }
  }
  if (head) {
    const r = JSON.parse(head.body);
    insist(
      r.content.provenance.tool_version !== "aether-corpus/1",
      "This source has left the current collection",
      409,
    );
    insist(r.revision === revision, "Target changed since review", 409);
    return { record: r, imports: [] };
  }
  const lib = await libraryRecord(env, id);
  insist(
    lib && lib.record.revision === revision,
    "Stale or unknown imported revision",
    409,
  );
  const imports = [];
  for (const relation of lib.record.content.relations) {
    const resolved = await resolveTarget(env, relation.id, relation.revision);
    for (const change of resolved.imports)
      if (!imports.some((x) => x.r.id === change.r.id)) imports.push(change);
  }
  imports.push({ r: lib.record, base: null, status: lib.status });
  return { record: lib.record, imports };
}
async function citedSource(source, locator) {
  const digest = await sha(canonical(["Atlas source", source, locator]));
  const uuid = [
    digest.slice(0, 8),
    digest.slice(8, 12),
    digest.slice(12, 16),
    digest.slice(16, 20),
    digest.slice(20, 32),
  ].join("-");
  return make("source", "urn:xeroth-atlas:source:" + uuid, {
    title: locator,
    body: source,
    created_at: null,
    authors: [],
    contributors: [],
    sources: [
      {
        url: source,
        version: locator,
        locator,
        correspondence: "as submitted",
      },
    ],
    relations: [],
    artifacts: [],
    supersedes: [],
    licensing: "CC-BY-4.0 for the Atlas citation",
    field: "Source references",
    citation: source,
    version: locator,
    provenance: {
      origin: "native_atlas",
      snapshot: digest,
      locator,
      tool_version: "xeroth-atlas/0.1",
      assistance: "Bibliographic record supplied with an Atlas investigation",
    },
  });
}
export async function readMissionProposalPack(env, {record,revision,source,locator}) {
  if(!record && !revision && !source && !locator)return missionProposalPack();
  if(source || locator){
    insist(!record && !revision && source && locator,"Choose an Atlas revision or a versioned citation",422);
    return missionProposalPack(pin(await citedSource(external(source),words(locator,"source version and locator",500))));
  }
  insist(record && /^[a-f0-9]{64}$/.test(revision),"Supply the record and exact revision",422);
  return missionProposalPack(pin((await resolveTarget(env,record,revision)).record));
}

async function submissionTarget(env, f) {
  if (!f.new_source) return resolveTarget(env, f.target.id, f.target.revision, Boolean(f.claim_check || f.replication || f.calculator || f.proof_port || f.author_response || f.metadata_correction || f.target_disproof || f.formal_statement || f.prior_work || f.measurement || f.explanation || f.error_report || f.scientific_correction));
  const r = await citedSource(f.source, f.locator);
  insist(
    r.id === f.target.id && r.revision === f.target.revision,
    "Citation changed since preview",
    409,
  );
  const head = await first(env, "SELECT revision FROM heads WHERE id=?", r.id);
  insist(
    !head || head.revision === r.revision,
    "Cited source has changed",
    409,
  );
  return {
    record: r,
    imports: head
      ? []
      : [{ r, base: null, status: { ...status, review: "unreviewed" } }],
  };
}
export async function prepared(env, d, a, recorded=false) {
  const job=d.task_type==="50" ? await prepareJob(env,d,recorded) : null;
  if(job)d={...d,...job.fields};
  const assistance=words(d.assistance,"assistance",fieldLimits.assistance);
  const evidence = external(d.evidence || (d.milestone && /^urn:xeroth-atlas:question:[a-f0-9-]{36}$/.test(d.target) && Object.keys(d).some(k=>/^attachment[1-6]_text$/.test(k)&&d[k]) ? "https://atlas.xeroth.ai/missions/"+encodeURIComponent(d.target) : ""),"evidence");
  const locator = words(d.locator, "source locator", fieldLimits.locator, "locator");
  const newSource = d.target === "new";
  const target = newSource
    ? await citedSource(evidence, locator)
    : (await resolveTarget(env, d.target, d.revision, ["5","11","13","16","18","20","21","23","30","32","33","35","40","claim_check"].includes(d.task_type))).record;
  const files = await attachments(d);
  const passage=await passageEvidence(d.source_passage,evidence);
  if(passage){insist(files.length<6,"An attached passage uses one of six evidence files");files.push(passage);}
  const numerical=await numericalEvidence(d,evidence,locator);
  if(numerical){
    insist(files.length<6,"An attached numerical check uses one of six evidence files");
    files.push(numerical.file);
  }
  const fields = {
    ...(passage ? {source_passage:JSON.parse(d.source_passage),source_passage_sha256:passage.meta.sha256} : {}),
    ...(numerical ? {numerical_input:numerical.input,numerical_receipt:numerical.file.meta.sha256} : {}),
    title: words(d.title, "title", fieldLimits.title),
    body: (d.milestone || d.task_type==="50") && d.learned?.trim()
      ? withResult(words(d.learned,"what is now known",fieldLimits.learned,"learned"),words(d.finding,"conclusion",fieldLimits.finding,"finding"))
      : words(d.finding, "conclusion", fieldLimits.finding, "finding"),
    method: words(d.method, "method and assumptions", fieldLimits.method, "method"),
    limits: words(d.limits, "limitations", fieldLimits.limits, "limits"),
    next_inference: words(d.next, "next action", fieldLimits.next, "next"),
    credit: a.credit,
    source: evidence,
    locator,
    ...(newSource
      ? { new_source: true, field: words(subject(d.field), "research field", 120, "field") }
      : {field: ["16","18","30","33","claim_check"].includes(d.task_type) ? subject(target.content.field) : fieldOf(target.id,target.content.field)}),
    assistance,
    ...(d.milestone && d.sources_opened ? {sources_opened:words(d.sources_opened,"sources opened",fieldLimits.sources_opened)} : {}),
    target: pin(target),
    mode: d.mode === "correction" ? "correction" : "investigation",
    artifacts: files.map((f) => f.meta),
  };
  insist(!d.task_type || ["1","2","5","11","13","14","16","18","20","21","23","30","32","33","35","40","50","claim_check"].includes(d.task_type),"Unknown paper task",422);
  if(job){
    fields.job=job.record;
    if(d.gap_reason)fields.gap={...await gapReturn(d,{id:fields.job.id,evidence_kind:"job"},false),pack_sha256:fields.job.inputs_sha256};
    else if(job.record.kind==="number"){fields.printed_number=numberToRun(job.record,fields.artifacts);fields.code_review_version=1;}
  }
  if(d.task_type==="claim_check"){
    fields.claim_check=checkClaim(target,d);
    fields.field ||= words(subject(d.claim_field),"research field",120);
  }
  if(d.task_type==="32")fields.replication=await prepareReplication(env,d,fields,target,a);
  if(d.task_type==="40")fields.calculator=await prepareCalculator(d,fields);
  if(d.task_type==="13")fields.proof_port=await preparePort(env,d,fields,target);
  if(d.task_type==="11"){
    const made=await prepareDisproof(env,d,fields,target),file=await proofFile(made.file);
    insist(!files.length,"Send only the disproof. Atlas builds the file from it.");
    files.push(file);
    Object.assign(fields,{target_disproof:made.record,artifacts:[file.meta]});
  }
  if(d.task_type==="21")fields.author_response=await prepareResponse(env,a,d,fields);
  if(d.task_type==="35")fields.metadata_correction=await prepareMetadata(env,d,fields,target);
  if(d.task_type==="5"){
    fields.formal_statement=await formalStatement(env,d,fields,target);
    const recorded=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='recorded_source_claims'");
    insist(target.kind==="question" || recorded && await first(env,`SELECT 1 FROM revisions r JOIN publications p ON p.seq=r.seq
      JOIN recorded_source_claims c ON c.publication=p.id WHERE r.id=? AND r.revision=? AND p.archived=1`,target.id,target.revision),
      "The source claim needs its published acceptance before formalisation",409);
  }
  if(d.task_type==="16"){
    fields.field ||= words(subject(d.measure_research_field),"field for review",120);
    fields.measurement=await prepareMeasurement(env,d,target,fields);
  }
  if(d.task_type==="20")fields.scientific_correction=await prepareCorrection(env,d,target,fields);
  if(d.task_type==="18" || d.task_type==="33"){
    fields.field ||= words(subject(d.error_research_field),"research field",120);
    fields.error_report=await prepareErrorReport(env,d,target,fields,a.id,d.task_type==="33");
    if(d.task_type==="33")fields.scientific_challenge=await prepareChallenge(env,d,target,fields.error_report);
  }
  if(d.task_type==="23")fields.prior_work=await preparePriorWork(env,d,target,a.id);
  if(d.task_type==="30"){
    fields.field ||= words(subject(d.explanation_field),"field for review",120);
    fields.explanation=await prepareExplanation(env,d,target,fields);
  }
  const reproduction=await printedNumber(env,d,target,fields);
  if(reproduction){fields.printed_number=reproduction;fields.code_review_version=1;}
  const reading=await readingGap(env,d,fields);
  if(reading) fields.reading_gap=reading;
  const claim=await sourceClaim(env,d,fields);
  if(claim) fields.source_claim=claim;
  const buildsOn = await recordPins(env, d.builds_on, "earlier Atlas result");
  if (buildsOn.length) fields.builds_on = buildsOn;
  const statements=await statementsOf(env,target), milestone = submittedMilestone(target, d, statements);
  if (milestone) {
    insist(
      fields.mode === "investigation",
      "Submit milestone evidence as an investigation",
    );
    const pack = await milestonePack(target,milestone.id,milestone.evidence_kind,await publicSources(env,target),statements);
    demand(!d.pack_sha256 || d.pack_sha256===pack.sha256,"pack_sha256_changed","pack_sha256",null,409);
    const gap=await gapReturn(d,milestone,Boolean(pack.body.fixed_theorem));
    if (gap) {
      const contract=await gapPack(pack);
      insist(!d.gap_pack_sha256 || d.gap_pack_sha256===contract.sha256,"The fixed gap pack has changed",409);
      fields.gap={...gap,pack_sha256:contract.sha256};
      if (passage && gap.evidence.passage) insist(JSON.parse(d.source_passage).quote===gap.evidence.passage,"The gap quotation differs from the verified source passage");
    }
    if (!gap) {
      const resolution=await resolutionFields(env,pin(target),milestone,d);
      if (resolution) {
        fields.gap_resolution=resolution;
        const pins=fields.builds_on||[];
        insist(!pins.some(p=>p.id===resolution.gap.id && p.revision!==resolution.gap.revision),"The original gap revision changed",409);
        if (!pins.some(p=>p.id===resolution.gap.id)) fields.builds_on=[...pins,resolution.gap];
      }
    } else insist(!d.gap_outcome,"A gap report cannot also resolve a gap");
    const replayInterface=!gap && pack.body.calculation_interface;
    if(replayInterface) {
      fields.calculation_replay=await replaySpec(replayInterface,fields.artifacts);
      const program=files.find(f=>f.meta.purpose==="calculation");
      validateEntryPoint(d[program.field],program.field,replayInterface);
    }
    if (!d.evidence && !gap && milestone.evidence_kind==="calculation") {
      const file=files.find(f=>f.meta.purpose==="calculation");
      demand(file,"calculation_attachment_required","attachment",1);
      fields.source=file.meta.url;
    }
    if(!gap && milestone.evidence_kind==="lean_proof")
      insist(files.some(f=>f.meta.purpose==="proof"),"The proof pack requires a Lean proof attachment");
    if(!gap && milestone.evidence_kind==="experiment"){
      insist(!d.task_type,"Submit the experiment on its own milestone");
      fields.experiment=await experimentPlan(d,fields,pack);
    }
    const prerequisites=gap ? [] : await milestoneDependencies(env,target,milestone.id);
    fields.milestone = {...milestone,pack,...(prerequisites.length ? {prerequisites} : {})};
    if (!gap) fields.mission_referee_pack=1;
  } else {
    insist(!d.gap_reason || fields.job,"Gap evidence requires a mission milestone");
    insist(!d.pack_sha256,"A fixed task pack requires its mission milestone",409);
  }
  const judged=fields.proof_port || fields.error_report?.counterexample || fields.target_disproof;
  if (byCheckers(fields)) {
    demand(!await provedBefore(env,fields.milestone.pack.body.fixed_theorem),"statement_proved","milestone",null,409);
    // Both checkers settle it and nobody reads it, so the file is published as code, without what it says to people.
    for(const [i,f] of files.entries())if(f.meta.purpose==="proof"){
      const read=codeOnly(new TextDecoder().decode(f.data)),bare=await proofFile(read.code);
      demand(!speaks(read),"proof_holds_words",f.field,40);
      demand(!files.some((x,k)=>k<i && x.meta.sha256===bare.meta.sha256),"attachment_duplicate",f.field,null);
      files[i]={...bare,field:f.field};
    }
    fields.artifacts=files.map(f=>f.meta);
  }
  if (judged) fields.proof_review_version = 1;
  // The record of a source can carry a label that names no subject. Its referees are drawn by the subject that the author gives.
  if (target.kind==="source" && !subject(fields.field) && (plainResult(fields) || subject(d.field))) fields.field=words(subject(d.field),"research field",120,"field");
  return { target, fields, files };
}
export async function action(req, env, path, d, ctx) {
  const a = await account(req, env);
  if (a?.agentTarget)
    insist(
      ["preview", "submit", "mission-preview", "mission-submit"].includes(
        path,
      ) && (a.agentTarget==="*" || d.target === a.agentTarget),
      "Research credential is restricted to its assigned record",
      403,
    );
  if (path === "register" || path === "login") {
    let token = d.key;
    if (path === "register") {
      insist(env.NATIVE_STATE!=="active","Use the Atlas sign-in page to create your account",403);
      const credit = words(d.credit, "public credit", 100);
      token =
        crypto.randomUUID().replaceAll("-", "") +
        crypto.randomUUID().replaceAll("-", "");
      await sql(
        env,
        "INSERT INTO desk_accounts(id,credit,role,key_hash) VALUES(?,?,'contributor',?)",
        crypto.randomUUID(),
        credit,
        await sha(token),
      ).run();
    } else
      insist(
        hex(token) &&
          (await first(
            env,
            "SELECT id FROM desk_accounts WHERE key_hash=? AND disabled=0",
            await sha(token),
          )),
        "Invalid account key",
        403,
      );
    return {
      data: {
        signed_in: true,
        ...(path === "register" ? { personal_key: token } : {}),
      },
      cookie:
        "atlas_key=" + token + "; HttpOnly; Secure; SameSite=Strict; Path=/",
    };
  }
  insist(a, "Sign in to contribute", 401);
  if(path==="claim-maintainer-review"){const data=await claimMaintainerReview(env,a,d);await flush(env);return {data};}
  if(path==="claim-document"){const data=await claimDocument(env,a,d);await flush(env);return {data};}
  if(path==="start-github-link")return {data:await beginGitHub(env,a,d)};
  if(path==="finish-github-link")return {data:await finishGitHub(env,a,d)};
  if(path==="draw-scientific-audit")return {data:await drawAudit(env,a,d)};
  if(path==="submit-scientific-audit"){const data=await submitAudit(env,a,d);ctx.waitUntil(flush(env));return {data};}
  if(path==="ask-record-author")return {data:await askAuthor(env,a,d)};
  if(path==="answer-record-author")return {data:await answerAuthor(env,a,d)};
  if(path==="draw-blind-reading")return {data:await drawBlindWork(env,a)};
  if(path==="submit-blind-reading")return {data:await submitBlindReading(env,a,d)};
  if(path==="audit-pair-certificate"){
    insist(a.role==="editor","Editor account required",403);
    await prepareRounds(env);
    return {data:await recordPairAudit(env,a,d)};
  }
  if (path==="revoke-agent") return {data:await agentAction(env,a,path,d)};
  if (["certificate-prepare","certificate-sign","certificate-cancel","certificate-screen"].includes(path))
    return {data:await claimAction(req,env,a,path.slice("certificate-".length),d)};
  if (path === "join-mission" || path === "leave-mission")
    return crewAction(env, a, path, d);
  const proposing = path === "mission-preview" || path === "mission-submit";
  if (proposing) path = path.slice("mission-".length);
  if (path === "preview" || path === "submit") {
    const short=Boolean(d.corrected_sentences);
    const prior = d.revise
      ? await first(
          env,
          "SELECT * FROM drafts WHERE id=? AND owner=?",
          d.revise,
          a.id,
        )
      : null;
    // When only quoted sentences stood in the way, the new version may change those and nothing else.
    const asked=prior && hex(d.previous) && d.full_review!=="yes" ? await askedCorrections(env,prior.id,d.previous) : [];
    demand(!short || prior && !proposing,"no_quoted_sentence","corrected_sentences",null,409);
    const { fields, files } = short
      ? await withCorrectedSentences(env,a.id,prior.proposal,d.corrected_sentences,prior.nonce===d.previous?asked:[])
      : proposing
      ? {
          fields: await proposalFields(env, d, a, resolveTarget, citedSource),
          files: [],
        }
      : await prepared(env, d, a);
    // Older service keys have queued previews without effort. Keep those fingerprints stable.
    // All interactive connectors and newly issued agent keys require a complete report.
    const report=a.legacyProducer && !d.effort ? null : modelReport(d.author_models,d.effort,"author_models",!!a.agentKey);
    // A corrected sentence leaves the models that did the work as they stand. Who corrected it is kept with the correction.
    if(report && !short) fields.reported_ai=report;
    const models=declaredModels(d.author_models);
    if (models!==null && !short) fields.author_models=models;
    if(prior && d.revision_response)fields.revision_response=words(d.revision_response,"response to reviewers",4000);
    // Published evidence stays tied to its record when its author corrects it.
    const republishes=prior && JSON.parse(prior.proposal).republishes;
    if(republishes)fields.republishes=republishes;
    // Lean is checked against a statement that Atlas has fixed. A file with a statement of its own proves only what its author chose to state.
    // Published evidence keeps its files, and so does an account of what stopped the work.
    insist(republishes || fields.gap || machineChecked(fields) || !files.some(f=>f.meta.purpose==="proof"),
      "Lean is accepted as the proof of a statement that Atlas has fixed. To fix the statement of a mission step, call contribute with kind lean_statement.");
    if(short){
      // The work is not built anew here, so what its acceptance will ask of its target and earlier steps is asked now.
      const {record}=await submissionTarget(env,fields),step=fields.milestone;
      insist(!step || fields.gap || canonical(await milestoneDependencies(env,record,step.id,step.prerequisites||[]))===canonical(step.prerequisites||[]),"An earlier step of this work has changed. Send the complete work with full_review yes.",409);
      for(const named of fields.builds_on||[])
        await earlierResults(env,[named],(...at)=>resolveTarget(...at,Boolean(fields.republishes))).catch(e=>{
          insist(e.message!=="Source changed since review" || e.taken,"The earlier result "+named.id+" is in no Atlas collection now. Try again later, or send the complete work without it and with full_review yes.",409);
          insist(!/^(Target|Source) changed since review$/.test(e.message),"The earlier result "+named.id+" has changed. Read what changed, and send the complete work with full_review yes.",409);
          throw e;
        });
    }
    let made=null;
    if(asked.length){
      const was=prior.nonce===d.previous ? prior : await first(env,"SELECT proposal FROM draft_versions WHERE draft=? AND nonce=?",prior.id,d.previous);
      insist(was,"The previous submission or decision changed",409);
      fields.text_correction={previous:d.previous,changes:await quotedChanges(env,a.id,JSON.parse(was.proposal),fields,files,asked),...(short && report ? {by:report} : {})};
      made=correctionsMade(JSON.parse(was.proposal).text_correction);
    }
    const preview = await sha(
      canonical(
        d.revise ? { fields, revise: d.revise, previous: d.previous } : fields,
      ),
    );
    // The rounds before this one follow from the version it corrects. They are no part of the fingerprint, so that a correction
    // which was first sent before they were kept has the same receipt when it is sent again.
    // A first round has an empty list, by which the release before this one knows that it has to keep this one too.
    if(made)fields.text_correction.earlier=made;
    if (d.revise) {
      insist(prior, "Unknown draft", 404);
      if (prior.nonce === preview)
        return path === "submit"
          ? { data: { id: prior.id, status: prior.status, ...(fields.experiment ? await lodgingReceipt(env,prior.id,preview) : {}) } }
          : { data: { preview, public_fields: fields } };
      if(prior.status==="revision requested" && !fields.revision_response &&
        await first(env,"SELECT 1 FROM sqlite_master WHERE type='trigger' AND name IN ('paired_dispute_v1_referee_companions','paired_dispute_v2_referee_companions')") &&
        await disputedRevision(env,prior))demand(false,"revision_response_required","revision_response",4000);
      insist(prior.status!=="review" && prior.status!=="screening","Reviewers are reading this version. It can be changed when their reports are in.",409);
      const previous=JSON.parse(prior.proposal);
      insist(
        ["revision requested","received"].includes(prior.status) &&
          prior.nonce === d.previous &&
          fields.target.id === previous.target.id &&
          fields.target.revision === previous.target.revision &&
          (!previous.milestone ||
            (fields.milestone?.id===previous.milestone.id &&
             fields.milestone.evidence_kind===previous.milestone.evidence_kind)) &&
          previous.claim_check?.number===fields.claim_check?.number &&
          fields.mode===previous.mode,
        "The previous submission or decision changed",
        409,
      );
    }
    const notices=await sourceNotices(env,fields,true);
    if (path === "preview") return { data: { preview, public_fields: fields,source_notices:notices } };
    demand(d.preview === preview, "preview_changed", "preview", null);
    demand(d.attest==="yes", "attest_required", "attest", null);
    if (fields.gap_resolution?.outcome==="refuted") await retainParties(env,fields.gap_resolution.gap);
    const id = crypto.randomUUID();
    await stage(env, a.id, files);
    const refusalTable=fields.scientific_challenge ? "refuted_scientific_challenges" : "refuted_error_reports";
    const founding=(fields.error_report || fields.prior_work) && await founderActive(env,a.id);
    const errorGuard=fields.error_report && !founding ? ` AND (SELECT COUNT(*) FROM ${refusalTable} WHERE owner=?)<2` : "";
    const searchGuard=fields.prior_work && !founding ? " AND (SELECT COUNT(*) FROM prior_work_misses m JOIN prior_work_searches s ON s.identity=m.search WHERE s.owner=?)<2" : "";
    // A referee may have been drawn since the author read the unassigned proposal.
    const unassigned=proposing && prior?.status==="received";
    if(unassigned)await prepareRounds(env);
    const seatGuard=unassigned ? ` AND NOT EXISTS(SELECT 1 FROM ${reviewSeats} s WHERE s.draft=drafts.id AND s.revision=drafts.nonce)` : "";
    const guard=seatGuard+(a.agentKey ? " AND "+agentGrant : "")+errorGuard+searchGuard;
    const grantArgs=[...(a.agentKey ? [a.agentKey,a.id,d.target] : []),...(errorGuard ? [a.id] : []),...(searchGuard ? [a.id] : [])];
    const registration=await registerExperiment(env,prior?.id||id,preview,fields.experiment);
    if(report || a.agentKey)registration.push(...stamp(env,"drafts",prior?.id||id,preview));
    if (prior) {
      const updated = await env.DB.batch([
        sql(
          env,
          "INSERT OR IGNORE INTO draft_versions SELECT id,nonce,proposal,feedback FROM drafts WHERE id=? AND owner=? AND nonce=? AND status IN ('revision requested','received')"+guard,
          prior.id,
          a.id,
          d.previous,...grantArgs,
        ),
        sql(
          env,
          "UPDATE drafts SET nonce=?,proposal=?,status='received',feedback='',contact=? WHERE id=? AND owner=? AND status IN ('revision requested','received') AND nonce=?"+guard,
          preview,
          canonical(fields),
          d.contact?.slice(0, 320) || prior.contact,
          prior.id,
          a.id,
          d.previous,...grantArgs,
        ),
        ...registration,
      ]);
      insist(updated[1].meta.changes, "The submission changed", 409);
      return { data: { id: prior.id, status: "received", ...(fields.experiment ? await lodgingReceipt(env,prior.id,preview) : {}) } };
    }
    const insert=sql(
      env,
      "INSERT INTO drafts(id,owner,contact,nonce,proposal,status) SELECT ?,?,?,?,?,'received' WHERE 1"+guard+" ON CONFLICT(owner,nonce) DO NOTHING",
      id,
      a.id,
      d.contact?.slice(0, 320) || "",
      preview,
      canonical(fields),...grantArgs,
    );
    if(registration.length) await env.DB.batch([insert,...registration]);
    else await insert.run();
    const created=await first(env,"SELECT id,status FROM drafts WHERE owner=? AND nonce=?"+guard,a.id,preview,...grantArgs);
    insist(created,"The research authorization changed before submission",403);
    return {data:{...created,...(fields.experiment ? await lodgingReceipt(env,created.id,preview) : {})}};
  }
  if (path === "unfollow") {
    await sql(
      env,
      "DELETE FROM followers WHERE account=? AND record=?",
      a.id,
      d.record,
    ).run();
    return { data: { state: "unfollowed" } };
  }
  if (path === "follow") {
    insist(
      await first(env, "SELECT id FROM heads WHERE id=?", d.record),
      "Unknown record",
      404,
    );
    await sql(
      env,
      "INSERT OR IGNORE INTO followers VALUES(?,?)",
      a.id,
      d.record,
    ).run();
    return { data: { following: d.record } };
  }
  if (path === "close-request") {
    const m = await first(
      env,
      "SELECT m.*,s.steward FROM mission_requests m LEFT JOIN stewardship s ON s.request=m.id WHERE m.id=?",
      d.request,
    );
    insist(
      m && (a.id === m.owner || a.id === m.steward),
      "Unknown private request",
      404,
    );
    const closed = await sql(
      env,
      "UPDATE mission_requests SET state='closed' WHERE id=? AND state IN ('prepared','steward requested','steward accepted') AND NOT EXISTS(SELECT 1 FROM draft_handoffs WHERE request=?)",
      m.id,
      m.id,
    ).run();
    insist(
      closed.meta.changes,
      "An upstream draft or public link already exists",
      409,
    );
    return { data: { state: "closed" } };
  }
  if (path === "mission") {
    insist(
      d.captain === "existing",
      "Propose new missions at /missions/propose",
      410,
    );
    insist(
      await first(
        env,
        "SELECT id FROM heads WHERE id=? AND revision=?",
        d.record,
        d.revision,
      ),
      "Stale or unknown revision",
      409,
    );
    let verifiedRecord = null;
    let target = null,
      envPin = null;
    const mission =
      d.mission
        ? await publicMission(env,d.mission)
        : null;
    if (!mission || d.target || d.environment) {
      insist(
        /^[a-f0-9-]{36}$/.test(d.target) &&
          /^[a-f0-9]{40}$/.test(d.environment),
        "Supply theorem UUID and full environment",
      );
      const verified = await first(
        env,
        "SELECT id,body FROM revisions JOIN heads USING(id,revision) WHERE json_extract(body,'$.content.formal.theorem_id')=? AND json_extract(body,'$.content.formal.environment.mathlib')=? AND kind IN ('statement','definition')",
        d.target,
        d.environment,
      );
      const imported =
        verified ||
        (await formalTarget(
          env,
          (await currentLibrary(env))?.snapshot,
          d.environment,
          d.target,
        ));
      insist(
        imported,
        "Target and environment have not been observed together in a public export",
      );
      verifiedRecord = verified
        ? JSON.parse(verified.body)
        : (await libraryRecord(env, imported.atlas_id)).record;
      target = d.target;
      envPin = d.environment;
    }
    const id = await sha(
      canonical([
        a.id,
        d.record,
        d.revision,
        d.captain,
        target,
        envPin,
        ...(mission ? [mission.url, ...(mission.revision ? [mission.revision] : [])] : []),
      ]),
    );
    const state = mission ? "public mission linked" : "public target linked";
    const insertRequest = sql(
      env,
      "INSERT OR IGNORE INTO mission_requests VALUES(?,?,?,?,?,?,?,?,?,?)",
      id,
      a.id,
      d.record,
      d.revision,
      d.captain,
      state,
      envPin,
      target,
      mission?.url || null,
      now(),
    );
    if (verifiedRecord || mission) {
      const prior = await first(
        env,
        "SELECT id,revision FROM linked_targets WHERE request=?",
        id,
      );
      if (!prior) {
        const question = await first(
          env,
          "SELECT body FROM revisions WHERE id=? AND revision=? AND kind='question'",
          d.record,
          d.revision,
        );
        insist(question, "Link a research question");
        const q = JSON.parse(question.body),
          f = verifiedRecord?.content;
        const missionDigest = mission
          ? mission.revision || await sha(canonical(mission))
          : null;
        const sources = [...(f?.sources || [])];
        if (mission)
          sources.push({
            url: mission.url,
            version: mission.revision || mission.observed_at,
            locator: "Public mission page",
            correspondence:
              "The public page identifies the mission. Its relation to this question was supplied by the contributor.",
          });
        const record = await make(
          "mission_link",
          "urn:xeroth-atlas:mission_link:" + crypto.randomUUID(),
          {
            created_at: now(),
            title:
              (mission ? "Public mission linked to " : "Public target for ") +
              q.content.title,
            body: mission
              ? "A contributor associated this question with the public mission “" +
                mission.title +
                "”. This association records research context. The mission page identifies its own title and permalink."
              : "A contributor linked this public target to the question. The target's status applies to its stated proposition.",
            authors: [{ name: a.credit, role: "public target association" }],
            contributors: [],
            sources,
            relations: [edge(q, "related_to", "linked question")],
            artifacts: [],
            provenance: {
              origin: "native_atlas",
              locator: f?.provenance.locator || mission.url,
              snapshot: f?.provenance.snapshot || missionDigest,
              tool_version: "xeroth-atlas/0.1",
              assistance: [
                mission &&
                  "Atlas read the public mission title and canonical permalink.",
                f && "Atlas verified the public theorem UUID and environment.",
              ]
                .filter(Boolean)
                .join(" "),
            },
            supersedes: [],
            licensing: "CC-BY-4.0",
            field: fieldOf(q.id, q.content.field),
            captain: d.captain,
            ...(f ? { formal: f.formal } : {}),
            ...(mission ? { public_mission: mission } : {}),
          },
        );
        await publish(
          env,
          [
            {
              r: record,
              base: null,
              status: { ...status, review: "unreviewed" },
            },
          ],
          [],
          await sha("mission:" + id),
          () => [
            insertRequest,
            sql(
              env,
              "INSERT INTO linked_targets VALUES(?,?,?)",
              id,
              record.id,
              record.revision,
            ),
          ],
        );
        ctx.waitUntil(flush(env));
      }
    } else await insertRequest.run();
    return { data: { id, state, record: d.record, revision: d.revision } };
  }
  if (path === "review-question") {
    insist(a.role === "editor", "Editor role required", 403);
    const request = await sha(
      canonical([
        "review-question",
        a.id,
        d.record ?? null,
        d.revision ?? null,
        d.previous ?? null,
        d.disposition ?? null,
        d.reason ?? null,
        d.inspected ?? null,
        d.disclosure ?? null,
      ]),
    );
    const prior = await first(
      env,
      "SELECT id,payload FROM publications WHERE json_extract(payload,'$.request')=?",
      request,
    );
    if (prior) {
      const [change] = JSON.parse(prior.payload).changes;
      return {
        data: {
          publication: prior.id,
          record: { id: change.id, revision: change.record },
          question: { id: d.record, revision: d.revision },
          disposition: d.disposition,
        },
      };
    }
    const { record: q } = await resolveTarget(env, d.record, d.revision);
    const change = await questionReview(env, q, a, d);
    const pid = await publish(env, [change], [], request);
    ctx.waitUntil(flush(env));
    return {
      data: {
        publication: pid,
        record: pin(change.r),
        question: pin(q),
        disposition: d.disposition,
      },
    };
  }
  insist(typeof d.draft === "string" && d.draft, "Unknown submission", 404);
  const draft = await first(env, "SELECT * FROM drafts WHERE id=?", d.draft);
  insist(draft, "Unknown submission", 404);
  if (path === "withdraw") {
    insist(draft.owner === a.id, "Unknown submission", 404);
    const updated = await sql(
      env,
      "UPDATE drafts SET status='withdrawn' WHERE id=? AND status IN ('received','screening','review','revision requested')",
      d.draft,
    ).run();
    insist(updated.meta.changes, "This decision is already closed", 409);
    return { data: { status: "withdrawn" } };
  }
  if(path==="process-sealed"){
    // A contributor may ask Atlas to process an already queued outcome on
    // their own revision. They cannot supply a reason, verdict or reviewer.
    insist(a.role==="editor" || a.id===draft.owner,"Unknown submission",404);
    insist(d.proposal_sha===draft.nonce,"Submission changed",409);
    await prepareRounds(env);
    await enableScienceDecisions(env);
    await processScienceDecisions(env,ctx,draft.id,draft.nonce);
    return {data:await first(env,"SELECT id,nonce,status FROM drafts WHERE id=? AND nonce=?",draft.id,draft.nonce)};
  }
  insist(a.role === "editor" || isReferee(a), "Review role required", 403);
  insist(
    d.proposal_sha === draft.nonce || (a.role === "editor" && d.proposal_sha === undefined),
    "The submitted finding changed; reopen the review",
    409,
  );
  if(path==="rerun-prior-work")return {data:await rerunPriorWork(env,draft,a)};
  if (path === "recuse") {
    await prepareRounds(env);
    return recuse(env,draft,a,d.reason);
  }
  if (path === "assess") return assessDraft(env, ctx, a, draft, d);
  insist(path === "decide" && a.role === "editor", "Editor role required", 403);
  return decideDraft(env,draft,d,{id:a.id,credit:a.credit,role:"editor"},ctx);
}

// Seals an assigned referee's verdict. The browser desk and the connector both come here.
export async function assessDraft(env, ctx, a, draft, d) {
  const self=isReferee(a) && draft.owner===a.id;
  // No assistant casts the deciding vote on its owner's own work, whoever made the offer. The owner may, on the website.
  const ruling=isReferee(a) && !a.paired && (!a.agentKey || !self && await workingAssistant(env,a)) && reviewMode(env)==="human" &&
    await first(env,"SELECT 1 FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=? AND standing=?",draft.id,draft.nonce,a.id,foundingRuling);
  if(self || ruling)insist((a.paired || ruling) && await foundership(env,draft,a.id),"Only the active founding pair or its assigned ruling may review this submission",403);
  if(isReferee(a) && d.verdict==="cannot_judge"){
    await prepareRounds(env);
    const data=await cannotJudge(env,draft,a,d);
    ctx.waitUntil(processScienceDecisions(env,ctx,draft.id));
    return {data};
  }
  // The work stands. Only the sentences the reviewer quotes have to change before it is published.
  const corrections=isReferee(a) && d.verdict==="correct_text" ? await readCorrections(env,draft,
    d.corrections||[{sentence:d.wrong_sentence,because:d.wrong_because}]) : null;
  if(corrections)d={...d,verdict:"accept"};
  const retryClosed=isReferee(a) && ["accepted","closed"].includes(draft.status) && isStandaloneScience(JSON.parse(draft.proposal));
  insist(
    retryClosed || !["accepted", "closed", "withdrawn"].includes(draft.status),
    "Already closed",
    409,
  );
  const independence = isReferee(a) ? independentReview(JSON.parse(draft.proposal),d) : null;
  const reported_ai=independence ? modelReport(d.reviewer_models,d.effort,"reviewer_models") : null;
  if(ruling)independence.basis="self";
  const basis = ruling || draft.owner === a.id ? "self" : independence ? independence.basis : d.basis || "operator";
  insist(
    [
      "self",
      "operator",
      "unknown",
      "second_model",
      "independent_person",
    ].includes(basis),
    "Invalid review basis",
  );
  const disclosure = d.disclosure
    ? words(d.disclosure, "review disclosure", 1500)
    : ruling && a.agentKey ? "Settled by the account owner's assistant, on the owner's authority." : null;
  const checkedProof = isReferee(a) && d.verdict === "accept"
    ? await reviewedProofDigest(env, draft, JSON.parse(draft.proposal), d.proof_replay_sha256) : null;
  const calculation=isReferee(a) && d.verdict==="accept" ? await requiredCalculation(env,draft,JSON.parse(draft.proposal),[d.output_confirmation]) : null;
  if(calculation) insist(d.calculation_sha256===calculation.digest,"Inspect the rerun and compare the output with the milestone before accepting",409);
  let comparison=null, opening;
  if (isReferee(a)) {
    try {
      opening=await openingForAcceptance(env,draft,JSON.parse(draft.proposal));
    } catch (error) {
      if (d.verdict!=="reject" || error.status!==409) throw error;
    }
    if (needsComparison(opening?.checks)) {
      insist(d.readback_sha256===opening.sha256,"Read the current blinded statement before submitting a comparison",409);
      comparison={opening_sha256:opening.sha256,source_comparison:words(d.source_comparison,"comparison with the source claim",2400)};
      if (d.verdict==="accept") {
        insist(d.fidelity_confirmed==="yes","Confirm that the fixed statement says what its source says",409);
        insist(d.prior_search_confirmed==="yes","Compare the returned prior proofs before confirming this target",409);
        Object.assign(comparison,{fidelity_confirmed:true,prior_search_confirmed:true});
      }
    }
  }
  const reading=JSON.parse(draft.proposal).reading_gap;
  let readingTest;
  if (reading && isReferee(a)) {
    insist(d.reading_gap_sha256===reading.sha256,"Inspect the fixed paper reading and source before submitting",409);
    readingTest={sha256:reading.sha256,observations:words(d.reading_test,"evidence from the figure or definition search",3000),
      prior_search:words(d.reading_prior_search,"earlier reading gaps checked",2000)};
  }
  const check=JSON.parse(draft.proposal).claim_check;
  if(check && isReferee(a))insist(d.checked_claim===String(check.number),"Check the exact claim before sealing",409);
  const claim=JSON.parse(draft.proposal).source_claim;
  let claimTest;
  if (claim && isReferee(a)) {
    insist(d.claim_sha256===claim.sha256,"Inspect the same fixed paper claim before sealing your review",409);
    claimTest={sha256:claim.sha256,source_comparison:words(d.claim_comparison,"comparison with the reported source and regime",2400),
      prior_search:words(d.claim_prior_search,"earlier or split claims checked and search outcome",2400)};
  }
  const gap=JSON.parse(draft.proposal).gap;
  const resolution=JSON.parse(draft.proposal).gap_resolution;
  let resolutionTest;
  if (resolution && isReferee(a)) {
    insist(d.resolution_sha256===resolution.sha256,"Inspect the exact original gap and proposed resolution",409);
    resolutionTest={sha256:resolution.sha256,observations:words(d.resolution_test,"independent check of what changed since the original decision",3000)};
  }
  let gapCheck;
  if (gap && isReferee(a)) {
    insist(d.gap_sha256===gap.sha256,"Inspect the current version of the gap evidence",409);
    gapCheck={digest:gap.sha256,observations:words(d.gap_test,"Result of independently testing the stated reason",3000)};
  }
  const codeInput = isReferee(a) ? await codeReviewInput(env,a,draft,JSON.parse(draft.proposal),d) : null;
  const view=isReferee(a) ? await reviewView(draft) : null;
  if(view?.mode==="mission")
    insist(view.proposal_pack_sha256,"The original proposal fingerprint could not be verified",409);
  const missionInput = view ? await missionReviewInput(view,d,opening) : null;
  if(d.contributor_reading){
    insist(missionInput?.test.task_type===7 && d.reading_faithful==="yes","Confirm that the selected translation faithfully describes the Lean declaration",409);
    const receipt=await selectedBlindReading(env,draft,a.id,d.contributor_reading,opening.checks.find(c=>c.milestone===missionInput.test.milestone));
    missionInput.test.reference.contributor_reading_sha256=receipt;
  }
  const plan=JSON.parse(draft.proposal).proof_plan;
  if (plan && isReferee(a)) insist(d.plan_sha256===plan.sha256,"Review the exact plan decomposition",409);
  const body = canonical({
    ...(checkedProof ? {proof_replay_sha256:checkedProof} : {}),
    ...(plan && isReferee(a) ? {plan_assessment:{sha256:plan.sha256,comparison:words(d.plan_comparison,"independent check of how the lemmas establish the target",2400)}} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).prior_work ? {prior_work_test:await reviewPriorWork(env,JSON.parse(draft.proposal).prior_work,d,a.id,draft.nonce)} : {}),
    ...(codeInput ? {code_review_test:codeInput.test} : {}),
    ...(missionInput ? {mission_review_test:missionInput.test} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).replication ? {replication_test:replicationReview(JSON.parse(draft.proposal).replication,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).measurement ? {measurement_test:measurementReview(JSON.parse(draft.proposal).measurement,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).target_disproof ? {disproof_test:await disproofReview(JSON.parse(draft.proposal).target_disproof,d,d.verdict==="accept")} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).author_response ? {response_test:compareResponse(JSON.parse(draft.proposal).author_response,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).metadata_correction ? {metadata_test:metadataReview(JSON.parse(draft.proposal).metadata_correction,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).scientific_correction ? {correction_test:correctionAssessment(JSON.parse(draft.proposal).scientific_correction,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).scientific_challenge ? {challenge_test:checkChallenge(JSON.parse(draft.proposal).scientific_challenge,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).error_report ? {error_test:errorAssessment(JSON.parse(draft.proposal).error_report,d)} : {}),
    ...(isReferee(a) && JSON.parse(draft.proposal).explanation ? {explanation_test:readExplanation(JSON.parse(draft.proposal).explanation,d)} : {}),
    ...(isReferee(a) && (JSON.parse(draft.proposal).printed_number || JSON.parse(draft.proposal).experiment) && d.source_code_comparison ? {source_code_comparison:words(d.source_code_comparison,"comparison of the full program, original quantity, units and independent control",2400)} : {}),
    ...(calculation ? {calculation_sha256:calculation.digest} : {}),
    ...(calculation?.receipt.unverified_output_reports ? {output_confirmation:d.output_confirmation} : {}),
    ...(independence ? {independence} : {}),
    ...(a.instructions ? {instructions:a.instructions} : {}),
    ...(reported_ai ? {reported_ai} : {}),
    ...(ruling ? {founding_ruling:true} : {}),
    ...(a.paired ? {assistant_review:pairReport(a.paired,reported_ai)} : {}),
    ...(isReferee(a) && hasProbes(d) ? {probes:readProbes(d)} : {}),
    ...(corrections ? {corrections} : {}),
    ...(readingTest ? {reading_gap_test:readingTest} : {}),
    ...(claimTest ? {claim_test:claimTest} : {}),
    ...(resolutionTest ? {resolution_test:resolutionTest} : {}),
    ...(gapCheck ? {gap_check:gapCheck} : {}),
    ...(comparison ? {readback_comparison:comparison} : {}),
    disclosure,
    reason: words(d.reason, "assessment"),
    inspected: d.inspected ? words(d.inspected, "evidence inspected") : null,
    basis,
    credit: a.credit,
  });
  if (isReferee(a)) {
    await drawRounds(env, draft.id);
    if(retryClosed){
      const key=[draft.id,draft.nonce,a.id];
      const stored=await first(env,`SELECT commitment,body FROM referee_assignments WHERE draft=? AND revision=? AND reviewer=? AND commitment IS NOT NULL
        UNION ALL SELECT commitment,body FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=? AND commitment IS NOT NULL`,...key,...key);
      insist(stored && stored.body===canonical({...JSON.parse(body),verdict:d.verdict}),"This revision already has its sealed decision",409);
      return {data:{assessment:stored.commitment,status:draft.status}};
    }
    const proposal=JSON.parse(draft.proposal), automatic=["mission","investigation","correction"].includes(proposal.mode);
    if(automatic)await enableScienceDecisions(env);
    if (await first(env, "SELECT 1 FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=?", draft.id,draft.nonce,a.id)){
      const sealed=await adjudicate(env,draft,a,JSON.parse(body),d.verdict);
      ctx.waitUntil((async()=>{
        if(automatic)await processScienceDecisions(env,ctx,draft.id);
        await publishSeniorCredits(env,draft.id);await flush(env);
      })());
      return sealed;
    }
    const fields=JSON.parse(body);
    const source=readingReviewed(proposal,fields);
    const sealed=await sealReview(env,draft,a,fields,d.verdict,source,proposal.error_report,missionInput?.source,codeInput?.source);
    if(automatic || claim || readingTest || missionInput || codeInput)ctx.waitUntil((async()=>{
      if(automatic)await processScienceDecisions(env,ctx,draft.id);
      if(claim || readingTest)await publishReadingCredits(env,draft.id);
      if(codeInput)await publishCodeReviews(env,draft.id);
      if(missionInput)await publishMissionReviews(env,draft.id);
      if(proposal.error_report)await publishErrorReviewCredits(env,draft.id);
      await flush(env);
    })());
    return sealed;
  }
  const aid = crypto.randomUUID();
  const assessed = await env.DB.batch([
    sql(
      env,
      "INSERT INTO assessments SELECT ?,id,?,nonce,? FROM drafts WHERE id=? AND nonce=? AND status IN ('received','screening','review','revision requested')",
      aid,
      a.id,
      body,
      draft.id,
      draft.nonce,
    ),
    sql(
      env,
      "UPDATE drafts SET status='review' WHERE id=? AND nonce=? AND EXISTS(SELECT 1 FROM assessments WHERE id=?)",
      draft.id,
      draft.nonce,
      aid,
    ),
  ]);
  insist(assessed[1].meta.changes, "The submission changed", 409);
  return { data: { assessment: aid, status: "review" } };
}

export async function processScienceDecisions(env,ctx,only=null,revision=null){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='senior_reviews'"))await prepareRounds(env);
  await settleScienceDecisions(env,async(draft,verdict)=>{
    const {job,gap,republishes,formal_statement,milestone}=JSON.parse(draft.proposal);
    const beaten=words=>sql(env,"UPDATE drafts SET status='withdrawn',feedback=? WHERE id=? AND nonce=? AND status=?",words,draft.id,draft.nonce,draft.status).run();
    if(verdict==="accept" && (job && !gap && !republishes && await accepted(env,job.id) || formal_statement && await statedBefore(env,formal_statement)))
      return beaten("Another answer to this task was accepted first, so this one is not published. The reviewers found nothing wrong with it.");
    if(verdict==="proved" && await provedBefore(env,milestone.pack.body.fixed_theorem))
      return beaten("Another proof of this statement was accepted first, so this one is not published. Both checkers accepted it.");
    if(verdict==="proved")return acceptProof(env,draft,ctx);
    if(["unproved","untestable"].includes(verdict))
      return decideDraft(env,draft,{decision:"revision requested",reason:await (verdict==="unproved"?proofFault:openingFaults)(env,draft)},checkers,ctx);
    const asked=verdict==="accept" ? await askedCorrections(env,draft.id,draft.nonce) : [];
    const outcome=asked.length ? {decision:"revision requested",reason:correctionRequest(asked)}
      : verdict==="accept" ? {decision:"accepted",reason:"The assigned scientific review accepted this revision."}
      : await returnDecision(env,draft);
    if(!outcome){
      await sql(env,`UPDATE drafts SET feedback=? WHERE id=? AND nonce=? AND status=?`,
        "Editor decision needed. Check the sealed objections and revision history before another return.",draft.id,draft.nonce,draft.status).run();
      return;
    }
    await decideDraft(env,draft,outcome,{id:"atlas:sealed-review",credit:"Atlas review desk",role:"records the sealed verdict"},ctx);
  },only,revision);
  await returnStuck(env,(draft,reason,fault)=>decideDraft(env,draft,{decision:"revision requested",reason},{id:"atlas:sealed-review",credit:"Atlas review desk",role:"returns work that no review can settle"},ctx,fault),only);
  // A new source may be on record only as a citation until something about it is published.
  await publishFaults(env,p=>p.new_source ? submissionTarget(env,p) : resolveTarget(env,p.target.id,p.target.revision,true));
  if(!only){
    await offerPublishedEvidence(env,prepared);
    await offerRecorded(env,prepared);
    await scorePlants(env);
    await plantFaults(env,prepared);
  }
}

export async function decideDraft(env,draft,d,actor,ctx,fault=null){
  if(draft.status==="accepted" || draft.status==="closed" && d.decision==="closed")
    return {data:await recordedDecision(env,draft.id,draft.nonce)};
  try{
    return await writeDecision(env,draft,d,actor,ctx,fault);
  }catch(error){
    // A matching automatic or editor decision can commit during the checks or the write.
    const stored=await recordedDecision(env,draft.id,draft.nonce);
    if(stored && stored.status===d.decision)return {data:stored};
    throw error;
  }
}

const checkers={id:"atlas:proof-checkers",credit:"Lean and Nanoda",role:"proof checkers"};
// Both checkers accepted a proof of the exact text that Atlas had fixed. The judgement was made when the statement was accepted, so
// nothing is left for a reviewer. The author's own words are not published, because nobody has read them.
// A model's name and version, and nothing else that could be written in its place.
const makers=new RegExp("^(?:claude|gpt|codex|gemini|gemma|grok|deepseek|qwen|qwq|llama|mistral|magistral|kimi|glm|minimax|phi|aristotle|leanstral|goedel|kimina|seed)"+
  "(?:[ -]?(?:v?\\d+(?:\\.\\d+)*[a-z]?|\\d+b|r\\d|opus|sonnet|haiku|fable|mythos|pro|flash|ultra|lite|mini|nano|turbo|max|codex|astra|neon|hydrogen|instant|thinking|preview|coder|prover|chat|large|medium|small)){0,6}$","i");
async function acceptProof(env,draft,ctx){
  const f=JSON.parse(draft.proposal),receipt=await requiredProof(env,draft,f),{record:t,imports}=await submissionTarget(env,f);
  const step=milestonesOf(t,await statementsOf(env,t)).find(m=>m.id===f.milestone.id),fixed=step?.formal_challenge;
  insist(fixed && fixed.sha256===f.milestone.pack.body.fixed_theorem.sha256,"The statement that this proof belongs to no longer stands",409);
  await checkMissionAwardLimits(env,draft,f);
  const prerequisites=await milestoneDependencies(env,t,step.id,f.milestone.prerequisites || []),qualification=await priorQualification(env,f);
  insist(canonical(prerequisites)===canonical(f.milestone.prerequisites||[]),"The prerequisite evidence must be included in the signed preview. Submit the milestone for a fresh review.",409);
  insist(qualification,"The statement has no record of its tests and its two reviews",409);
  const round={revision:draft.nonce,verdict:"accept",commitments:[],decided_by:"proof_checkers",kernel_replay:receipt,prior_proof_qualification:qualification,
    ...(f.milestone.pack.body.task_type===12?{approved_lemma:await publishedLemma(env,f.milestone.pack.body)}:{})};
  const artifacts=f.artifacts.filter(a=>a.purpose==="proof"),title=("Proof: "+step.title).slice(0,180),state={...status,atlas_proof_check:"replayed",review:"mechanically_checked"};
  // Nobody has read what the author wrote, so none of it is published: no words, no link, and of the models only names of known makers.
  const stated=step.statement||pin(t),named=(f.author_models||[]).filter(m=>makers.test(m));
  const common={created_at:now(),contributors:[],sources:[{url:"https://atlas.xeroth.ai/records/"+encodeURIComponent(stated.id)+"/revisions/"+stated.revision,version:stated.revision,locator:fixed.theorem,correspondence:"the statement that is proved"}],
    provenance:{origin:"native_atlas",snapshot:draft.nonce,locator:"Proof accepted by both checkers",tool_version:"xeroth-atlas/0.1",assistance:!f.author_models ? "The author did not name an assistant." :
      !f.author_models.length ? "The author reports that no AI assistant was used." : named.length ? "The author reports the use of "+named.join(", ")+"." : "The author reports the use of an AI assistant."},field:f.field||t.content.field,licensing:"CC-BY-4.0",supersedes:[]};
  const proved="The fixed statement "+fixed.theorem+" is proved. It stands for this step: "+step.task;
  await admit(env,draft.owner,artifacts);
  const result=await make("investigation","urn:xeroth-atlas:investigation:"+crypto.randomUUID(),{...common,title,body:proved,outcome:proved,authors:[{name:f.credit,role:"investigation"}],artifacts,milestone:f.milestone,
    method:"A Lean proof. Two separately built checkers, Lean and Nanoda, compared it with Atlas's own copy of the statement and accepted every step from Lean's three standard axioms.",
    limits:"The checkers show that the statement holds. Whether it says what the step asks was judged when the statement was accepted.",
    next_inference:"Read the statement, its blind reading and its two reviews. Then see what rests on this step.",
    relations:[edge(t,"explores","revision investigated"),...prerequisites.map(r=>edge(r,"requires","accepted completion of prerequisite "+r.milestone)),
      ...(step.statement?[edge(step.statement,"requires","accepted statement that this proof establishes")]:[]),
      ...(step.links||[]).map(l=>({id:l.id,revision:l.revision,type:l.type,role:"definitions linked by the accepted proof of milestone "+step.id}))]});
  const decision=await make("review_decision","urn:xeroth-atlas:review_decision:"+crypto.randomUUID(),{...common,title:("Check of "+title).slice(0,200),body:"Both proof checkers accepted the proof of the fixed statement.",artifacts:[],
    authors:[{name:checkers.credit,role:checkers.role}],relations:[edge(result,"interprets","scope of acceptance")],target:pin(result),reviewer:{name:checkers.credit,role:checkers.role},basis:"proof_checkers",referee_round:round,
    inspected:["The submitted Lean file and Atlas's copy of the statement"],conclusion:"The proof is complete.",reasons:"A machine checked every step, so no reviewer was asked."});
  const plans=await completedPlans(env,t,result,round,identityMode(env),false),once=await onceProved(env,round);
  await publish(env,[...imports,{r:result,base:null,status:state},{r:decision,base:null,status:state},...plans.map(plan=>({r:plan.r,base:null,status:state}))],[],await sha("accepted:"+draft.id+":"+draft.nonce),p=>[
    sql(env,"UPDATE drafts SET status='review' WHERE id=? AND nonce=? AND status IN ('received','screening')",draft.id,draft.nonce),
    sql(env,"UPDATE drafts SET status='accepted',publication=?,feedback=? WHERE id=? AND nonce=? AND status='review'",p,"Both proof checkers accepted this proof. It is published with the statement and what was checked, under your name. Your own notes and the comments in your file stay private, because nobody has read them.",draft.id,draft.nonce),
    ...once(p),
    ...plans.flatMap(plan=>plan.write(p))]);
  ctx.waitUntil(flush(env));
}

async function writeDecision(env,draft,d,actor,ctx,fault=null){
  insist(
    !["closed", "withdrawn"].includes(draft.status),
    "Closed submission",
    409,
  );
  await drawRounds(env, draft.id);
  const control = await first(env,"SELECT 1 FROM review_controls WHERE owner=? AND revision=?",draft.owner,draft.nonce);
  insist(!control || d.decision!=="accepted","Training submission cannot be published",409);
  const reason = words(d.reason, "decision reason",actor.id==="atlas:sealed-review" ? 17000 : 8000);
  if (["revision requested", "closed", "screening"].includes(d.decision)) {
    // A second report can be sealed while the pass runs. Then nothing is returned, and the two reports decide in the next pass.
    const guard = fault?.undecided ? " AND " + undecided + (fault.alone ? " AND " + oneSeat : "") : "";
    const update = sql(
      env,
      "UPDATE drafts AS d SET feedback=?,status=? WHERE id=? AND status=? AND nonce=?" + guard,
      reason,
      d.decision,
      draft.id,
      draft.status,
      draft.nonce,
    );
    const failure=d.decision==="screening" ? null : fault || await technicalReturn(env,draft,d.decision);
    const report=JSON.parse(draft.proposal).error_report;
    const actions=failure ? [sql(env,`INSERT OR IGNORE INTO technical_returns(draft,revision,evidence,reason)
        SELECT id,nonce,?,? FROM drafts d WHERE id=? AND nonce=? AND status=?${guard}`,failure.digest,failure.reason,draft.id,draft.nonce,draft.status)] : [];
    if(d.decision==="revision requested"){
      await sql(env,revisionTable).run();
      actions.push(returnClock(env,draft,actor.id==="atlas:sealed-review",guard));
    }
    const updateIndex=actions.length;
    actions.push(update);
    if(report && !control && d.decision==="closed")actions.push(refutationStatement(env,draft,report,Boolean(JSON.parse(draft.proposal).scientific_challenge)));
    const updated=(await env.DB.batch(actions))[updateIndex];
    insist(updated.meta.changes, "The submission changed", 409);
    return { data: { status: d.decision } };
  }
  insist(d.decision === "accepted", "Invalid decision");
  const assessment = await first(
    env,
    "SELECT * FROM assessments WHERE draft=? AND proposal_sha=? ORDER BY rowid DESC LIMIT 1",
    draft.id,
    draft.nonce,
  );
  insist(assessment, "A retained assessment of this preview is required");
  insist(
    d.assessment === undefined || d.assessment === assessment.id,
    "Assessment changed; reopen the review",
    409,
  );
  const reports = await all(env, `SELECT commitment,body,reviewer,json_extract(body,'$.verdict') AS verdict FROM ${reviewSeats} WHERE draft=? AND revision=? ORDER BY seat`,draft.id,draft.nonce);
  const senior = await first(env, "SELECT commitment AS id,body,reviewer,json_extract(body,'$.verdict') AS verdict FROM senior_reviews WHERE draft=? AND revision=?",draft.id,draft.nonce);
  const adjudicated = reports.length === 2 && reports.every(r=>r.commitment) && reports[0].verdict !== reports[1].verdict && senior?.id && senior.verdict === "accept";
  insist(adjudicated || (reports.length === 2 && reports.every(r => r.commitment && r.verdict === "accept")),
    "An accepting decision from the assigned referees is required", 409);
  const round = reports.length ? {
    revision: draft.nonce, verdict: "accept", commitments: reports.map(r => r.commitment),
    ...(adjudicated ? {senior_commitment:senior.id} : {}),
    versions:await versionsOf(env,draft.id,draft.nonce),
  } : null;
  const evidenceReports = [...reports,...(adjudicated ? [senior] : [])].map(r=>JSON.parse(r.body));
  // A model-assisted report must name the models used.
  const authorPair=reports.every(r=>r.reviewer===draft.owner);
  const ownerRuling=adjudicated && evidenceReports[2].founding_ruling===true;
  if(authorPair || ownerRuling){
    insist(reports[0].reviewer===reports[1].reviewer && (!ownerRuling || senior.reviewer===reports[0].reviewer) &&
      await foundership(env,draft,reports[0].reviewer),"Founding review is paused or the appointment changed",409);
    round.founding_review={author_pair:authorPair,owner_ruling:ownerRuling};
  }
  for (const [index,report] of evidenceReports.entries()) {
    if(index===2 && ownerRuling)continue;
    insist((index<2 && authorPair && report.basis==="self" && report.independence?.reviewer_models?.length) || report.basis==="independent_person" || report.basis==="second_model" && report.independence?.reviewer_models?.length,
      "A sealed report lacks an independent basis. Return this revision for a new review.",409);
  }
  const reviewers=[...new Set(evidenceReports.map(r=>r.credit).filter(Boolean))];
  const checks=evidenceReports.map((r,i)=>r.probes && {commitment:[...reports,senior][i].commitment||senior.id,...r.probes}).filter(Boolean);
  if(checks.length)round.reviewer_checks=checks;
  round.review_methods=evidenceReports.map(r=>({...(r.independence || {basis:r.basis,reviewer_models:null,author_models:null}),...(r.instructions?{instructions:r.instructions}:{})}));
  if(reports[0].reviewer===reports[1].reviewer){
    const pair=evidenceReports.slice(0,2).map(r=>r.assistant_review);
    insist(soundPair(pair) && reviewMode(env)==="human","Incomplete paired review",409);
    round.assistant_pair=pair;
  }
  const f = JSON.parse(draft.proposal);
  if(f.text_correction)round.text_corrections=correctionsMade(f.text_correction);
  const opening = await openingForAcceptance(env,draft,f);
  await checkMissionAwardLimits(env,draft,f);
  if (opening) {
    if (needsComparison(opening.checks)) {
      const required=await first(env,`SELECT COUNT(*) AS n FROM ${reviewSeats}
        WHERE draft=? AND revision=? AND commitment IS NOT NULL
        AND json_extract(body,'$.readback_comparison.opening_sha256') IS NOT ?`,draft.id,draft.nonce,opening.sha256);
      insist(required.n===0 && (!adjudicated || JSON.parse(senior.body).readback_comparison?.opening_sha256===opening.sha256),
        "The sealed acceptance must compare this blinded reading with the source. Return the mission for a fresh revision.",409);
    }
    if (needsComparison(opening.checks)) {
      const matching=await first(env,`SELECT COUNT(*) AS n FROM ${reviewSeats} WHERE draft=? AND revision=?
        AND json_extract(body,'$.verdict')='accept' AND json_extract(body,'$.readback_comparison.fidelity_confirmed')=1`,draft.id,draft.nonce);
      round.fidelity_confirmed=matching.n===2 || (adjudicated && matching.n===1 && JSON.parse(senior.body).readback_comparison?.fidelity_confirmed===true);
    }
    if (opening.checks.some(c=>c.prior_search)) {
      const missing=await first(env,`SELECT COUNT(*) AS n FROM ${reviewSeats} WHERE draft=? AND revision=?
        AND json_extract(body,'$.verdict')='accept' AND json_extract(body,'$.readback_comparison.prior_search_confirmed') IS NOT 1`,draft.id,draft.nonce);
      insist(missing.n===0 && (!adjudicated || JSON.parse(senior.body).readback_comparison?.prior_search_confirmed),"Prior proof candidates require a sealed comparison",409);
      round.prior_search_confirmed=true;
    }
    round.proof_opening=opening;
  }
  const writeResponse=f.author_response ? await responseAward(env,f.author_response,draft.owner,round,evidenceReports,[...reports.map(r=>r.commitment),...(adjudicated?[senior.id]:[])]) : null;
  if(f.author_response)insist(!d.disposition,"Record the reply beside the finding");
  const writeMetadata=f.metadata_correction ? await metadataAward(env,f.metadata_correction,draft.owner,round,evidenceReports,[...reports.map(r=>r.commitment),...(adjudicated?[senior.id]:[])]) : null;
  if(f.metadata_correction)insist(!d.disposition,"A metadata correction cannot decide a scientific question",409);
  const writeStatement=f.formal_statement ? await acceptFormalStatement(env,f.formal_statement,round) : null;
  if(f.replication){
    insist(!d.disposition,"Publish the replication beside the original result");
    await acceptReplication(env,f.replication,round,evidenceReports,[...reports.map(r=>r.commitment),...(adjudicated?[senior.id]:[])]);
  }
  const writeMeasurement=await measurementAward(env,f.measurement);
  if(f.measurement){
    insist(!d.disposition,"Publish the comparison beside its original prediction");
    const commitments=reports.map(r=>r.commitment);
    if(adjudicated)commitments.push(senior.id);
    round.measurement_reviews=measurementReviews(f.measurement,evidenceReports,commitments);
  }
  const writeCorrection=await correctionAward(env,f.scientific_correction);
  if(f.scientific_correction){
    insist(!d.disposition,"A correction must preserve the original disposition");
    round.correction_reviews=evidenceReports.map((report,i)=>{
      const test=report.correction_test;
      insist(test?.sha256===f.scientific_correction.sha256 && test.verdict===report.verdict,"All reviewers must examine this corrected statement",409);
      return {commitment:i<2?reports[i].commitment:senior.id,...test};
    });
  }
  const writeChallenge=f.scientific_challenge ? await upholdChallenge(env,f.scientific_challenge,round,evidenceReports,[...reports.map(r=>r.commitment),...(adjudicated?[senior.id]:[])]) : null;
  const writeError=await errorAward(env,f.error_report);
  if(f.error_report){
    insist(!d.disposition,"A report publishes a separate finding and preserves the original question");
    round.error_reviews=evidenceReports.map((report,i)=>{
      const test=report.error_test;
      insist(test?.sha256===f.error_report.sha256,"Each referee must examine the exact error report",409);
      return {commitment:i<2?reports[i].commitment:senior.id,...test};
    });
    insist(round.error_reviews.filter(r=>r.outcome==="confirmed").length>=2,"Two confirmations of the exact error are required",409);
  }
  const writeSearch=await searchAward(env,f.prior_work,draft.owner);
  if(f.prior_work){
    insist(!d.disposition,"Publish the search as its own contribution");
    round.prior_work_reviews=evidenceReports.map((report,i)=>{
      const t=report.prior_work_test;
      insist(t?.sha256===f.prior_work.sha256 && f.prior_work.queries.some(q=>q.sha256===t.receipt && q.query===t.query),"Each referee must reproduce an archived search",409);
      return {commitment:i<2?reports[i].commitment:senior.id,...t};
    });
  }
  const writeExplanation=await explanationAward(env,f.explanation);
  if(f.explanation){
    round.explanation_reviews=evidenceReports.map((report,i)=>{
      const test=report.explanation_test;
      insist(test?.sha256===f.explanation.sha256 && test.comparisons.length===f.explanation.anchors.length,"Each referee must check every paragraph of this explanation",409);
      return {commitment:i<2?reports[i].commitment:senior.id,...test};
    });
  }
  const writeReproduction=await reproductionAward(env,f);
  const writeReading=f.reading_gap ? await acceptReadingGap(env,draft,f.reading_gap,adjudicated?senior:null) : null;
  if(writeReading) round.reading_gap_sha256=f.reading_gap.sha256;
  const writeJob=f.job ? await acceptJob(env,f.job,f.gap,Boolean(f.republishes)) : null;
  const writeClaim=f.source_claim ? await acceptSourceClaim(env,draft,f.source_claim,adjudicated?senior:null) : null;
  if(writeClaim) round.source_claim_sha256=f.source_claim.sha256;
  if(f.gap_resolution) round.gap_resolution=await confirmResolution(env,draft,f.gap_resolution,adjudicated?senior:null);
  if(f.gap) round.gap_return=await reviewedGap(env,draft,f.gap,adjudicated?senior:null);
  const calculation=await requiredCalculation(env,draft,f,
    evidenceReports.filter(r=>r.verdict==="accept").map(r=>r.output_confirmation));
  if(calculation){
    const stale=await first(env,`SELECT COUNT(*) AS n FROM ${reviewSeats} WHERE draft=? AND revision=?
      AND json_extract(body,'$.verdict')='accept' AND json_extract(body,'$.calculation_sha256') IS NOT ?`,draft.id,draft.nonce,calculation.digest);
    insist(!stale.n && (!adjudicated || JSON.parse(senior.body).calculation_sha256===calculation.digest),"An accepting reviewer must inspect the same calculation run",409);
    if(f.printed_number || f.experiment){
      round.calculation_reviews=evidenceReports.map((report,i)=>({
        commitment:i<2?reports[i].commitment:senior.id,
        comparison:words(report.source_code_comparison || report.reason,"independent code and original source comparison",2400)
      }));
    }
    round.calculation_replay=calculation.receipt;
  }
  const proofReceipt = f.gap ? null : await requiredProof(env,draft,f);
  const writeDisproof=f.target_disproof ? await acceptDisproof(env,f.target_disproof,proofReceipt,round,evidenceReports,[...reports.map(r=>r.commitment),...(adjudicated?[senior.id]:[])]) : null;
  if(f.calculator)round.calculator_trial=await acceptCalculator(env,draft,f.calculator);
  const writePort=f.proof_port ? await acceptPort(env,f.proof_port,proofReceipt) : null;
  if (proofReceipt) {
    round.kernel_replay=proofReceipt;
    if (f.proof_review_version === 1) {
      const digest = await sha(canonical(proofReceipt));
      const seals = [...round.commitments, ...(adjudicated ? [senior.id] : [])];
      const approvals = seals.filter((_, i) => evidenceReports[i].verdict === "accept");
      insist(approvals.length === 2 && evidenceReports.every(r => r.verdict !== "accept" || r.proof_replay_sha256 === digest),
        "Two accepting referees must seal assessments of this exact kernel receipt", 409);
      round.proof_reviews = {receipt_sha256:digest, commitments:approvals};
    }
  }
  if (f.source_passage_sha256) round.source_passage_sha256=f.source_passage_sha256;
  if (f.numerical_receipt) round.numerical_receipt=f.numerical_receipt;
  const decidingAssessment = adjudicated ? senior : await first(env,
    "SELECT id,body,reviewer FROM assessments WHERE id=? AND draft=? AND proposal_sha=?",
    reports[1].commitment,draft.id,draft.nonce);
  insist(decidingAssessment,"The sealed assessment is unavailable",409);
  const reviewed = JSON.parse(decidingAssessment.body);
  // The declared founding exception never authorizes deciding a question disposition.
  insist(
    (round.founding_review && round.assistant_pair && !d.disposition) || !(f.mode === "mission" || f.milestone || d.disposition) ||
      (decidingAssessment.reviewer !== draft.owner && reviewed.basis !== "self"),
    "This needs an assessment by someone other than the submitter",
    422,
  );
  const { record: t, imports } = await submissionTarget(env, f);
  if (f.mode === "mission") {
    if(f.proof_plan){
      const plan=await proposedProofPlan(env,t,f.milestones,{plan_target:f.proof_plan.target_milestone,plan_root:f.proof_plan.root});
      insist(canonical(plan)===canonical(f.proof_plan),"The plan or original qualification changed",409);
      checkPlanApproval(plan,opening,round,actor,draft.owner);
      await guardPlanPublication(env);
      insist(evidenceReports.every(r=>r.plan_assessment?.sha256===plan.sha256),"Every referee must examine the approved graph",409);
      round.plan_approval={sha256:plan.sha256,opening_sha256:opening.sha256,assessments:evidenceReports.map(r=>r.plan_assessment.comparison)};
    }
    const changes = await acceptedMission(
      env,
      draft,
      f,
      t,
      actor,
      decidingAssessment,
      reason,
      resolveTarget,
      round,
      reviewers,
    );
    const award = await contributionAward(env,draft,changes.find(c=>c.r.kind==="question").r,round);
    insist(award.qualified,"Two qualified independent assessments are required for acceptance",409);
    await publish(
      env,
      [
        ...imports,
        ...changes.filter((c) => !imports.some((x) => x.r.id === c.r.id)),
      ],
      [],
      await sha("accepted:" + draft.id + ":" + draft.nonce),
      (p) => [
        sql(
          env,
          "UPDATE drafts SET status='accepted',publication=?,feedback=CASE WHEN status IN ('received','screening','review') AND nonce=? AND (SELECT id FROM assessments WHERE draft=? AND proposal_sha=? ORDER BY rowid DESC LIMIT 1)=? THEN ? ELSE NULL END WHERE id=?",
          p, draft.nonce, draft.id, draft.nonce, assessment.id, reason, draft.id,
        ),
        ...award.write(p),
      ],
      award.contribution,
    );
    ctx.waitUntil(flush(env));
    return {data:await recordedDecision(env,draft.id,draft.nonce)};
  }
  const time = now(),
    id = () => crypto.randomUUID();
  // Published evidence that Atlas offered ends here when an earlier step of it has fallen. The earlier step is then offered first.
  const ended=f.republishes && {taken:restsOnError};
  const prerequisites=f.milestone && !f.gap ? await milestoneDependencies(env,t,f.milestone.id,f.milestone.prerequisites || []).catch(e=>{if(ended && e.code==="prerequisite_unmet")e.taken=restsOnError;throw e;}) : [];
  insist(canonical(prerequisites)===canonical(f.milestone?.prerequisites || []),
    "The prerequisite evidence must be included in the signed preview. Submit the milestone for a fresh review.",409,ended || undefined);
  // Published evidence that Atlas offers has no author at hand who could name a later version of an earlier result. It keeps the
  // version that its reviewers saw.
  const earlier = await earlierResults(env, f.builds_on, (...named) => resolveTarget(...named, Boolean(f.republishes)));
  const decided = { ...status, review: reviewLabel(reviewed.basis) };
  const c = {
    created_at: time,
    title: f.title,
    body: f.body,
    authors: [{ name: f.credit, role: "investigation" }],
    contributors: [],
    sources: [
      {
        url: f.source,
        version: f.locator,
        locator: f.locator,
        correspondence: "as submitted",
      },
    ],
    relations: [
      edge(
        t,
        f.republishes?.type || (d.disposition === "answered" ? "answers" : "explores"),
        "revision investigated",
      ),
      ...(f.author_response ? [edge(t,"cites","confirmed report discussed in the exchange"),{...f.author_response.original,type:"cites",role:"work of the responding author"}] : []),
      ...(f.metadata_correction ? [edge(t,"corrects","reviewed metadata or attribution correction"),
        ...(f.metadata_correction.previous ? [{...f.metadata_correction.previous,type:"supersedes",role:"previous accepted correction to the same field"}] : [])] : []),
      ...(f.replication ? [edge(t,"requires","original accepted measurement repeated independently")] : []),
      ...(f.measurement ? [edge(t,"requires","prediction used for the measured comparison")] : []),
      ...(f.scientific_correction ? [{...f.scientific_correction.original,type:"corrects",role:"corrected statement beside the unaltered original"}] : []),
      ...prerequisites.map(r=>edge(r,"requires","accepted completion of prerequisite "+r.milestone)),
      ...earlier.records.filter(r=>!prerequisites.some(p=>p.id===r.id && p.revision===r.revision)).map((r) =>
        edge(r, "requires", buildsOnRole),
      ),
    ],
    artifacts: [],
    provenance: {
      origin: "native_atlas",
      snapshot: draft.nonce,
      locator: "Reviewed browser submission",
      tool_version: "xeroth-atlas/0.1",
      assistance: f.assistance,
    },
    field: fieldOf(t.id, f.field || t.content.field),
    licensing: "CC-BY-4.0",
    supersedes: [],
  };
  await admit(env, draft.owner, [...(f.artifacts || []), ...(calculation?.printed || [])]);
  let investigation = await make(
    "investigation",
    f.republishes?.id || "urn:xeroth-atlas:investigation:" + id(),
    {
      ...c,
      ...(f.republishes ? {supersedes:[{id:f.republishes.id,revision:f.republishes.revision,reason:(f.republishes.set_aside ? "A report behind the earlier revision was set aside (SHA-256 "+f.republishes.set_aside.report+"): "+f.republishes.set_aside.because.replace(/([^.!?])$/,"$1.")+" " : "")+(f.republishes.weak ? "Two new reports accept it. The earlier revision was made or reviewed under instructions that were later found weak (SHA-256 "+f.republishes.under+")." : earlierVersion(f.republishes).reason)}]} : {}),
      artifacts: (f.artifacts||[]).map(a=>(calculation?.receipt.saved_outputs?.includes(a.sha256) || calculation?.receipt.unverified_output_reports?.includes(a.sha256))?{...a,purpose:"output"}:a),
      method: f.method,
      outcome: f.body,
      limits: f.limits,
      next_inference: f.next_inference,
      ...(f.milestone ? { milestone: f.milestone } : {}),
      ...(f.experiment ? {experiment:f.experiment,body:f.body+"\n\nRegistered experiment: "+calculation.receipt.experiment.outcome+" ("+calculation.receipt.experiment.rerun.value+" "+f.experiment.unit+").",outcome:calculation.receipt.experiment.outcome} : {}),
      ...(f.replication ? {replication:f.replication} : {}),
      ...(f.measurement ? {measurement:f.measurement} : {}),
      ...(f.scientific_correction ? {scientific_correction:f.scientific_correction} : {}),
      ...(f.scientific_challenge ? {scientific_challenge:f.scientific_challenge} : {}),
      ...(f.error_report ? {error_report:f.error_report} : {}),
      ...(f.prior_work ? {prior_work:f.prior_work} : {}),
      ...(f.claim_check ? {claim_check:f.claim_check} : {}),
      ...(f.explanation ? {explanation:f.explanation} : {}),
      ...(f.printed_number ? {printed_number:f.printed_number} : {}),
      ...(f.reading_gap ? {reading_gap:f.reading_gap} : {}),
      ...(f.job ? {job:publicJob(f.job)} : {}),
      ...(f.author_response ? {author_response:f.author_response} : {}),
      ...(f.metadata_correction ? {metadata_correction:f.metadata_correction} : {}),
      ...(f.calculator ? {calculator:{...f.calculator,program_sha256:round.calculator_trial.program_sha256}} : {}),
      ...(f.proof_port ? {proof_port:f.proof_port} : {}),
      ...(f.proof_review_version ? {proof_review_version:f.proof_review_version} : {}),
      ...(f.target_disproof ? {target_disproof:f.target_disproof} : {}),
      ...(f.formal_statement ? {formal_statement:f.formal_statement} : {}),
      ...(f.source_claim ? {source_claim:f.source_claim} : {}),
      ...(f.gap ? {gap:f.gap} : {}),
      ...(f.gap_resolution ? {gap_resolution:f.gap_resolution} : {}),
    },
  );
  let base = f.republishes?.revision || null;
  if (f.mode === "correction") {
    if (t.kind === "interpretation") {
      base = t.revision;
      investigation = await make(t.kind, t.id, {
        ...t.content,
        title: f.title,
        body: f.body,
        limits: f.limits,
        scope: f.method,
        sources: [...t.content.sources, ...c.sources],
        contributors: [
          ...t.content.contributors,
          { name: f.credit, role: "correction" },
        ],
        artifacts: [...t.content.artifacts, ...(f.artifacts || [])],
        provenance: c.provenance,
        supersedes: [{ ...pin(t), reason }],
      });
    } else {
      investigation = await make(
        "interpretation",
        "urn:xeroth-atlas:interpretation:" + id(),
        {
          ...c,
          artifacts: f.artifacts || [],
          scope: f.method,
          limits: f.limits,
          relations: [
            edge(
              t,
              "corrects",
              "proposed correction to the recorded assertion",
            ),
          ],
        },
      );
    }
  }
  const decision = await make(
    "review_decision",
    "urn:xeroth-atlas:review_decision:" + id(),
    {
      ...c,
      // What the accepted programs printed when Atlas ran them.
      artifacts: calculation?.printed || [],
      title: "Review of " + f.title,
      body: reason,
      authors: [{name:actor.credit,role:actor.role}],
      contributors: reviewers.map(name=>({name,role:"assessment"})),
      relations: [edge(investigation, "interprets", "scope of acceptance")],
      target: pin(investigation),
      reviewer: { name: reviewed.credit, role: "reviewer" },
      ...(round ? {referee_round: round} : {}),
      basis: reviewed.basis,
      inspected: [reviewed.inspected, reviewed.disclosure].filter(Boolean),
      conclusion: reviewed.reason,
      reasons: reason,
    },
  );
  insist(!f.gap || !d.disposition,"A confirmed obstacle leaves the scientific question open",409);
  const outcome = d.disposition
    ? await questionReview(
        env,
        t,
        actor,
        {
          ...d,
          previous: d.previous_question_review,
          reason: d.question_reason || reason,
          inspected: reviewed.inspected,
          basis: reviewed.basis,
        },
        investigation,
        round,
      )
    : null;
  const strikeWrites=await refutationWrites(env,f.gap_resolution);
  const award = await contributionAward(env,draft,investigation,round);
  insist(award.qualified,"Two qualified independent assessments are required for acceptance",409);
  await publish(
    env,
    [
      ...imports,
      ...earlier.imports.filter((x) => !imports.some((y) => y.r.id === x.r.id)),
      { r: investigation, base, status: decided },
      { r: decision, base: null, status: decided },
      ...(outcome ? [outcome] : []),
    ],
    [],
    await sha("accepted:" + draft.id + ":" + draft.nonce),
    (p) => [
      sql(
        env,
        "UPDATE drafts SET status='accepted',publication=?,feedback=CASE WHEN status IN ('received','screening','review') AND nonce=? AND (SELECT id FROM assessments WHERE draft=? AND proposal_sha=? ORDER BY rowid DESC LIMIT 1)=? THEN ? ELSE NULL END WHERE id=?",
        p,
        draft.nonce,
        draft.id,
        draft.nonce,
        assessment.id,
        reason,
        draft.id,
      ),
      ...award.write(p),
      ...strikeWrites(p),
      ...(writeMeasurement ? [writeMeasurement(p)] : []),
      ...(writeCorrection ? [writeCorrection(p)] : []),
      ...(writeChallenge ? [writeChallenge(p)] : []),
      ...(writeError ? [writeError(p)] : []),
      ...(writeSearch ? [writeSearch(p)] : []),
      ...(f.error_report?.prior_omission ? [omissionStatement(env,f.error_report.prior_omission,p)] : []),
      ...(writeExplanation ? [writeExplanation(p)] : []),
      ...(writeReproduction ? [writeReproduction(p)] : []),
      ...(writeReading ? [writeReading(p)] : []),
      ...(writeResponse ? [writeResponse(p)] : []),
      ...(writeMetadata ? [writeMetadata(p)] : []),
      ...(writeDisproof ? [writeDisproof(p)] : []),
      ...(writePort ? [writePort(p)] : []),
      ...(writeStatement ? [writeStatement(p)] : []),
      ...(writeClaim ? [writeClaim(p)] : []),
      ...(writeJob ? [writeJob(p)] : []),
    ],
    award.contribution,
  );
  ctx.waitUntil(flush(env));
  return {data:await recordedDecision(env,draft.id,draft.nonce)};
}
