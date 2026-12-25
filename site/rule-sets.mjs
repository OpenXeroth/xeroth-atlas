// The rules of each kind of contribution and review. get_rules returns them, and contribute sends a kind's rules with its form.
import {responsePack} from "./author-response.mjs";
import {blindContributorPack} from "./blind-contributor.mjs";
import {calculationReviewPack} from "./calculation-review.mjs";
import {calculatorPack} from "./calculator-trial.mjs";
import {portPack} from "./contributor-proof-port.mjs";
import {readMissionProposalPack} from "./desk.mjs";
import {documentPack} from "./document-credit.mjs";
import {errorReportPack} from "./error-report.mjs";
import {errorReviewPack} from "./error-review-service.mjs";
import {statementPack} from "./formal-statement.mjs";
import {replicationPack} from "./independent-replication.mjs";
import {measurementPack} from "./measurement.mjs";
import {metadataPack} from "./metadata-correction.mjs";
import {missionReviewPack} from "./mission-review.mjs";
import {printedNumberPack} from "./printed-number.mjs";
import {priorWorkPack} from "./prior-work-search.mjs";
import {auditPack} from "./random-audit.mjs";
import {readingReviewPack} from "./reading-review.mjs";
import {explanationPack} from "./record-explanation.mjs";
import {challengePack} from "./scientific-challenge.mjs";
import {scientificCorrectionPack} from "./scientific-correction.mjs";
import {seniorReviewPack} from "./senior-service.mjs";
import {sourceClaimPack} from "./source-claim.mjs";
import {readingGapPack} from "./source-reading-gap.mjs";
import {disproofPack} from "./target-disproof.mjs";

export const ruleSets=env=>({reading_gap:readingGapPack,scientific_correction:scientificCorrectionPack,senior_review:seniorReviewPack,blind_reading:blindContributorPack,
  author_response:responsePack,metadata_correction:metadataPack,calculator:calculatorPack,proof_port:portPack,target_disproof:disproofPack,formal_statement:statementPack,
  fidelity_review:()=>missionReviewPack(7),proposal_review:()=>missionReviewPack(24),milestone_review:()=>missionReviewPack(26),prior_work:priorWorkPack,
  calculation_review:calculationReviewPack,error_review:errorReviewPack,merged_document:documentPack,random_audit:()=>auditPack(env),accepted_challenge:challengePack,
  error_report:errorReportPack,first_reading_review:()=>readingReviewPack(3),second_reading_review:()=>readingReviewPack(4),replication:replicationPack,
  measurement:measurementPack,explanation:explanationPack,printed_number:printedNumberPack,source_claim:sourceClaimPack,
  mission_proposal:args=>readMissionProposalPack(env,args)});
