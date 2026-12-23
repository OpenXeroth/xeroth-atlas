import {completedPlanManifest} from "./plan-completion.mjs";
import {maintainerManifest} from "./maintainer-credit.mjs";
import {documentManifest} from "./document-credit.mjs";
import {auditManifest} from "./random-audit.mjs";
import {blindReadingManifest} from "./blind-reading-publication.mjs";
import {codeServiceManifest} from "./calculation-review.mjs";
import {missionServiceManifest} from "./mission-review.mjs";
import {seniorServiceManifest} from "./senior-service.mjs";
import {errorServiceManifest} from "./error-review-service.mjs";
import {readingServiceManifest} from "./reading-review.mjs";
import { all, canonical, first, hex, insist, pin, sha } from "./record.mjs";

const selection = `SELECT c.contribution,c.draft_revision,c.publication,p.seq,p.payload,r.body AS result,
    v.body AS decision FROM contribution_certificates c JOIN publications p ON p.id=c.publication
    JOIN revisions r ON r.id=c.record AND r.revision=c.revision AND r.seq=p.seq
    LEFT JOIN revisions v ON v.seq=p.seq AND v.kind='review_decision'
    AND json_extract(v.body,'$.content.target.id')=r.id
    AND json_extract(v.body,'$.content.target.revision')=r.revision`;

async function checkedRecord(body) {
  const record = JSON.parse(body);
  const {revision,...payload} = record;
  insist(await sha(canonical(payload)) === revision, "Accepted record fingerprint differs", 503);
  return record;
}

function serviceVerifier(content){
  insist([content.maintainer_review,content.completed_proof_plan,content.merged_document,content.random_audit,content.blind_contributor_reading,content.calculation_review,content.mission_review,content.senior_review,content.error_review,content.reading_review].filter(Boolean).length<=1,"A certificate can identify only one referee service",503);
  if(content.completed_proof_plan)return completedPlanManifest;
  if(content.maintainer_review)return maintainerManifest;
  if(content.merged_document)return documentManifest;
  if(content.random_audit)return auditManifest;
  if(content.blind_contributor_reading)return blindReadingManifest;
  if(content.calculation_review)return codeServiceManifest;
  if(content.mission_review)return missionServiceManifest;
  if(content.senior_review)return seniorServiceManifest;
  if(content.error_review)return errorServiceManifest;
  if(content.reading_review)return readingServiceManifest;
  return null;
}
export async function acceptanceManifest(row) {
  const result = await checkedRecord(row.result);
  const service=serviceVerifier(result.content);
  if(service)return service(row,result);
  const decision = await checkedRecord(row.decision);
  const content = result.content;
  const round = decision.content.referee_round;
  insist(round?.verdict === "accept" && round.revision === row.draft_revision &&
    round.commitments?.length === 2 && round.commitments.every(hex) &&
    new Set(round.commitments).size === 2 && (!round.senior_commitment || hex(round.senior_commitment)) &&
    decision.content.target.id === result.id && decision.content.target.revision === result.revision,
    "Accepted revision has no matching sealed decision",503);
  const manifest = {schema:"atlas.acceptance/1",contribution:row.contribution,publication:row.publication,
    ...await reviewEvidence(result,decision)};
  const bytes = canonical(manifest);
  return {manifest, bytes, digest:await sha(bytes), proofAwardOnHold:content.milestone?.evidence_kind==="lean_proof" && round.proof_award_status!=="qualified_before_opening"};
}

// The scientific checks are identical whether or not the release awards a certificate.
export async function reviewEvidence(result,decision){
  const content=result.content,round=decision.content.referee_round;
  const artifacts = content.artifacts.filter(a=>a.purpose === "proof").map(a=>({sha256:a.sha256,bytes:a.bytes}));
  return {
    result:pin(result), decision:pin(decision), accepted_at:decision.content.created_at,
    claim_sha256:await sha(content.body), sources:content.sources,
    prior_work_sources:content.opportunity?.prior_work_search?.sources || [],
    proofs:artifacts, formal_environment:content.formal?.environment || null,
    verdict:round.verdict, referee_commitments:round.commitments,
    senior_commitment:round.senior_commitment || null,
    supersedes:content.supersedes,
    ...(round.source_passage_sha256 ? {source_passage_sha256:round.source_passage_sha256} : {}),
    ...(round.reading_gap_sha256 ? {reading_gap_sha256:round.reading_gap_sha256} : {}),
    ...(content.calculator ? {calculator_sha256:await sha(canonical(content.calculator)),calculator_trial:round.calculator_trial} : {}),
    ...(content.proof_port ? {proof_port_sha256:await sha(canonical(content.proof_port))} : {}),
    ...(content.scientific_challenge ? {scientific_challenge_sha256:content.scientific_challenge.sha256} : {}),
    ...(content.author_response ? {author_response_sha256:content.author_response.sha256} : {}),
    ...(result.content.metadata_correction ? {metadata_correction_sha256:result.content.metadata_correction.sha256} : {}),
    ...(result.content.target_disproof ? {disproof_sha256:await sha(canonical(result.content.target_disproof))} : {}),
    ...(result.content.formal_statement ? {formal_statement_sha256:await sha(canonical(result.content.formal_statement))} : {}),
    ...(round.source_claim_sha256 ? {source_claim_sha256:round.source_claim_sha256} : {}),
    ...(round.numerical_receipt ? {numerical_receipt:round.numerical_receipt} : {}),
    ...(round.gap_resolution ? {gap_resolution:round.gap_resolution} : {}),
    ...(round.gap_return ? {gap_return:round.gap_return} : {}),
    ...(round.proof_opening ? {proof_opening:round.proof_opening} : {}),
    ...(round.prior_proof_qualification ? {prior_proof_qualification:round.prior_proof_qualification} : {}),
    ...(content.mission?.proposal_pack_sha256 ? {proposal_pack_sha256:content.mission.proposal_pack_sha256} : {}),
    ...(content.scientific_correction ? {correction_sha256:content.scientific_correction.sha256} : {}),
    ...(content.error_report ? {error_report_sha256:content.error_report.sha256} : {}),
    ...(content.replication ? {replication_sha256:content.replication.sha256} : {}),
    ...(content.measurement ? {measurement_sha256:content.measurement.sha256} : {}),
    ...(content.prior_work ? {prior_work_sha256:content.prior_work.sha256} : {}),
    ...(content.explanation ? {explanation_sha256:content.explanation.sha256} : {}),
    ...(round.calculation_replay ? {calculation_replay:round.calculation_replay} : {}),
    ...(round.approved_lemma ? {approved_lemma:round.approved_lemma} : {}),
    ...(round.kernel_replay ? {kernel_replay:round.kernel_replay} : {}),
    ...(round.proof_reviews ? {proof_reviews:round.proof_reviews} : {}),
  };
}

const installed = env => first(env,"SELECT 1 FROM sqlite_master WHERE name='contribution_certificates' AND type='table'");
export async function releaseAcceptances(env, publication) {
  if (!await installed(env)) return [];
  const rows = await all(env,selection+" WHERE c.publication=? ORDER BY c.contribution",publication);
  const count = await first(env,"SELECT count(*) AS n FROM contribution_certificates WHERE publication=?",publication);
  insist(rows.length===count.n && new Set(rows.map(r=>r.contribution)).size===count.n,
    "Acceptance is missing its unique public decision",503);
  return Promise.all(rows.map(acceptanceManifest));
}

export async function publicAcceptance(env,contribution) {
  insist(await installed(env),"Unknown certificate contribution",404);
  const rows=await all(env,selection+` WHERE c.contribution=? AND p.archived=1
    AND EXISTS(SELECT 1 FROM json_each(p.payload,'$.certificate_contributions') WHERE value=c.contribution)`,contribution);
  insist(rows.length,"Unknown archived certificate contribution",404);
  insist(rows.length===1,"Ambiguous acceptance decision",503);
  const row=rows[0];
  const releaseObject=await env.ARCHIVE.get("releases/"+row.publication+"/manifest.json");
  insist(releaseObject,"Archived release unavailable",503);
  const release=JSON.parse(await releaseObject.text());
  insist(release.release_id===row.publication && release.through_publication===row.seq &&
    canonical(release.event)===canonical(JSON.parse(row.payload)),"Archived release differs from its publication",503);
  const matches=(release.acceptances||[]).filter(a=>a.contribution===contribution);
  const entry=matches[0];
  insist(matches.length===1 && hex(entry.sha256) && entry.path==="certificates/sha256/"+entry.sha256+".json",
    "Archived release lacks the unique acceptance reference",503);
  const object=await env.ARCHIVE.get(entry.path);
  insist(object,"Archived acceptance unavailable",503);
  const bytes=await object.text();
  insist(await sha(bytes)===entry.sha256,"Archived acceptance digest differs",503);
  const manifest=JSON.parse(bytes);
  const result=await checkedRecord(row.result);
  const service=serviceVerifier(result.content);
  if(service){
    const expected=await service(row,result);
    insist(expected.bytes===bytes && expected.digest===entry.sha256,"Archived review differs from its sealed service",503);
    return expected;
  }
  const decision=await checkedRecord(row.decision);
  insist(manifest.publication===row.publication && manifest.contribution===contribution &&
    canonical(manifest.result)===canonical(pin(result)) && canonical(manifest.decision)===canonical(pin(decision)) &&
    manifest.verdict==="accept" && decision.content.referee_round?.revision===row.draft_revision,
    "Archived acceptance differs from its approved revision",503);
  const proofAwardOnHold=result.content.milestone?.evidence_kind==="lean_proof" &&
    decision.content.referee_round?.proof_award_status!=="qualified_before_opening";
  return {manifest,bytes,digest:entry.sha256,proofAwardOnHold};
}
