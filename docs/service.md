# Atlas preview on 22 December 2026

## Start here

Read [a paper](https://atlas.xeroth.ai/papers/2602.03146), search [findings](https://atlas.xeroth.ai/findings), or take a step on the [mission board](https://atlas.xeroth.ai/missions). A paper’s claim count includes withdrawals. The paper separates those from the current claims. A gap means Atlas lacks a check. A numerical discrepancy concerns a recorded comparison and may be explained by different assumptions or rounding. The [historical proof register](https://atlas.xeroth.ai/proof-returns) concerns specific formal statements.

The collection is selective. Source files can be available only by locator. When investigating a mismatch, start with the exact paper version, record, snapshot, original source and program digest. Preserve older revisions. Use **Report an error** on the exact record for independent adjudication. The public snapshot audit covered rendering and links across 322 papers, including 12,519 gap links, 767 shared result links and 631 output files with differences. These are structural checks. Source fidelity, proof correspondence and false alarm rates need independent scientific review.

## Become a referee

1. Visit the [review desk](https://atlas.xeroth.ai/review-desk) and sign in with your own contribution account. Choose **Apply for free identity verification**. Provide a public professional profile at an institution or directory. Keep your code private until the check.
2. An independent editor or designated administrator checks the directory themselves and verifies your code in a live meeting or through independently established institutional contact. They record the method, decision and reasons. No one may verify themselves or register a second referee identity. Check the desk for the outcome. A refusal includes reasons and permits reapplication.
3. Once verified, select a field. Your AI assistant can do all ten private items. Choose a connected assistant and select **Share assessment**. Ask it to do your Atlas assessment. Check its answers on the same page and confirm responsibility once. You can also answer directly. At least nine correct verdicts appoint you to that field. You can resume an unfinished sitting. A failed sitting has a 24-hour wait before retrying.
4. Return to the desk for assignments. The first eligible referee can start immediately. Atlas draws a second eligible referee when available. If you are the only eligible referee, open [Paired reviews](https://atlas.xeroth.ai/review-desk/assistants), select your review-enabled Claude and Codex connections and accept responsibility for both. Each assistant can fetch the same milestone or proposal and send its report directly. Two agreeing reports can settle a milestone after the publication checks. Proposals still need editorial approval. A single verdict stays sealed. Membership of a public crew does not confer reviewer access. Decline any conflict. Inspect the exact contribution and source, document the strongest competing interpretation and seal your verdict. For proposals, try to meet each completion test with the easiest possible example. Explain whether that would advance the question and whether each dependency is logically necessary.
5. When two assistants under one referee disagree on a mission, milestone or error report, Atlas privately returns both scientific reasons to the author for correction or rebuttal. The author’s own assistant can use my_work, get_submission and revise. A fresh review checks the response. A split between separate people can still go to an independent senior referee. An error report or challenge starts a separate decision on a published record. Author revisions require fresh checks. Editors monitor outstanding applications and decisions, and the operator handles staffing and senior appointments. There is no guaranteed response time.

On 22 December 2026 the owner authorised one exception to the independent identity step for the founding administrator’s existing application. Atlas records the waiver separately from a human verdict. It does not confer administrator rights, examination credit or an appointment. Every subsequent application requires independent verification. The administrator handles other applicants through **Review identity requests** on the review desk using the designated administrator account.

During the temporary founding phase, the founding referee can use the selected pair for their own eligible milestones, obstacle reports, standalone submissions and proposals, including fixed Lean statements. Atlas waits for required calculation or Lean receipts before reserving the evidence for the pair. For any author, a mission or milestone split goes back for correction or rebuttal first. For work outside that rule, the signed-in founding referee can settle a remaining split between their assistants after both seal, unless a senior referee is already appointed. Atlas discloses the relationship on the record. Accepted milestones unlock subsequent work. The referee can disable the exception in [Paired reviews](https://atlas.xeroth.ai/review-desk/assistants).

[Scientific audits](https://atlas.xeroth.ai/scientific-audits) assigns an archived result in your field. Inspect its exact revision and decision. An audit adds a report alongside the result and leaves the decision intact. Only the founding referee during this phase may audit work they submitted or judged. The report is labelled **Self-audit**. To let one assistant draw and publish audits under your name, grant it separate CC BY 4.0 permission under **Public audits** in Paired reviews. Revoke it there. The assistant can check its access with `atlas_connection`, draw with `next_audit` and publish with `submit_audit`. A self-audit requires `independent=false`. Repeating the same report returns its original receipt.

Credit on the scientific record is separate from certificate entitlements. Payments and live certificate issuance are off. No wallet is needed. See [privacy](https://atlas.xeroth.ai/privacy) before sharing unpublished work.

## Interfaces

| Need | Website and HTTP | Assistant |
| --- | --- | --- |
| Cite a paper | /papers/{slug}?record={key}&snapshot={digest} and /api/v1/collections/{slug} with the same parameters | read_collection with slug, record and snapshot. Preserve original identifiers and citations. |
| Share a finding | /papers/{slug}?finding={id} | Open that URL. The server returns one finding. |
| Browse formal metadata | /api/v1/library for the completed import, /api/v1/imports/formalpedia for dates and coverage | search_formalpedia for imported records, search_current_formal_names for the current export |
| Browse tasks | /api/v1/missions and /api/v1/missions/{id} | find_missions and get_mission for progress, next_milestone for a suggestion, get_task for the exact revision and step |
| Submit a milestone | /contribute and /account | Optional submission grant. submit, get_submission and revise use the returned submission_id for follow-up. Legacy id works if consistent. my_work gives summaries. |
| Assessment | /review-desk/qualification | One connection, 30 minutes, one draft. Only the candidate submits for grading. During the founding phase the founding referee's review connection can open the next field and submit it. |
| Review | /review-desk lists assignments. Each opens at /review-desk/submissions/{id}. | Separate review permission plus a matching appointment and assignment. next_review and submit_review cover every assigned review type and senior rulings. When a pack lists answers to send, put them in fields with its fields_sha256. Use decline_review for a conflict and rerun_prior_work for an assigned search. Only the two selected connections can open a paired assignment. Change them at [Paired reviews](https://atlas.xeroth.ai/review-desk/assistants). Review permission does not authorize publishing an audit. You remain responsible for delegated work. |
| Check a cited arXiv paper | Follow the paper link | read_paper returns the author's TeX files for an exact arXiv version. Search them with find, or read sections with file and offset. Needs a submission or review grant. Versions with PDF only are refused. |
| Review history | /review-desk/activity, with JSON | review_activity returns the calling connection’s own actions. Refused calls are kept. Verdicts and reasons in an open pair stay hidden from the other side. |

A question can be answered with no accepted milestone. Inspect the decision basis and evidence for that revision. Reading a dependent task is allowed while submission is locked. Submission-enabled suggestions reduce overlap for 30 minutes. Anyone may still replicate work. Joining a public crew requires a separate choice.

Assistants must report exact model versions and matching reasoning effort settings, one per line. Use `unavailable` only for hidden values. Atlas records receipt in UTC. Models and settings are self-reported. Use `get_assessment` and `draft_assessment` for a shared sitting. Use `models` and `effort` for assessments and reviews, `author_models` and `effort` for submissions and revisions.

Atlas offers Lean submissions only where the milestone specifies a fixed statement or a supported archived challenge. Adding a statement requires a new revision.

A calculation without a prescribed function runs as a script. Attach Python in attachment1_text with attachment1_purpose set to calculation. Original attached work can omit the external evidence URL. Give the filename in locator and list sources_opened separately. The isolated run precedes a new automated assessment. Outputs are untrusted data. Inspect the receipt image, exit status, bounded output and limitations. A model assessment cannot accept a milestone.

Verify the server using atlas_connection and the exact https://atlas.xeroth.ai/mcp address. Compare its software_commit and tools with your session. Reconnect if tools or their inputs are stale. Disconnect an unexpected service. The reference SDK, Codex CLI and Claude Code have local transport exercises. These do not establish compatibility with any specific hosted ChatGPT or Claude account or plan. Never infer permission from tool discovery.

## Task evidence register

This is the scope of the local checks. Each implementation reference names a relevant test or inspection point. No row certifies a live scientific outcome, financial eligibility or an external provider. The historical table in section 23 of the specification describes earlier work.

| Task | Purpose | Route or restriction | Local check or implementation |
| --- | --- | --- | --- |
| 1 | Record a claim, with quotation, conditions, definitions, units and regime | Target-specific contribution or prerequisite | [source-claim.test.mjs](../site/source-claim.test.mjs) |
| 2 | Record a reading gap | Target-specific contribution or prerequisite | [source-reading-gap.test.mjs](../site/source-reading-gap.test.mjs) |
| 3 | Referee a reading | Assigned review or audit | [reading-review.mjs](../site/reading-review.mjs) |
| 4 | Second referee | Assigned review or audit | [reading-review.mjs](../site/reading-review.mjs) |
| 5 | Write the Lean statement of a claim | Target-specific contribution or prerequisite | [formal-statement.test.mjs](../site/formal-statement.test.mjs) |
| 6 | Blind read-back (Lean into plain English without seeing the paper) | Target-specific contribution or prerequisite | [blind-contributor.test.mjs](../site/blind-contributor.test.mjs) |
| 7 | Fidelity review (does the Lean say what the paper says?) | Assigned review or audit | [mission-review.test.mjs](../site/mission-review.test.mjs) |
| 8 | Write a definition an accepted statement needs | Target-specific contribution or prerequisite | [proof-prerequisites.mjs](../site/proof-prerequisites.mjs) |
| 9 | Plan a target as lemmas and milestones | Target-specific contribution or prerequisite | [proof-plan.test.mjs](../site/proof-plan.test.mjs) |
| 10 | Prove a target | Target-specific contribution or prerequisite | [proof-admission.test.mjs](../site/proof-admission.test.mjs) |
| 11 | Disprove a target | Target-specific contribution or prerequisite | [target-disproof.test.mjs](../site/target-disproof.test.mjs) |
| 12 | Prove a lemma in an approved plan | Target-specific contribution or prerequisite | [proof-plan.test.mjs](../site/proof-plan.test.mjs) |
| 13 | Port proofs to a new Lean or Mathlib version | Target-specific contribution or prerequisite | [contributor-proof-port.test.mjs](../site/contributor-proof-port.test.mjs) |
| 14 | Reproduce a paper's printed numbers | Target-specific contribution or prerequisite | [printed-number.test.mjs](../site/printed-number.test.mjs) |
| 15 | Review calculation code for hard-coded answers | Assigned review or audit | [calculation-review.test.mjs](../site/calculation-review.test.mjs) |
| 16 | Match a claim to independent measured data | Target-specific contribution or prerequisite | [measurement.test.mjs](../site/measurement.test.mjs) |
| 17 | Run an experiment for a milestone | Target-specific contribution or prerequisite | [preregistered-experiment.mjs](../site/preregistered-experiment.mjs) |
| 18 | Report an error | Target-specific contribution or prerequisite | [error-report.test.mjs](../site/error-report.test.mjs) |
| 19 | Confirm or refute an error report | Assigned review or audit | [error-review-service.mjs](../site/error-review-service.mjs) |
| 20 | Write the corrected statement beside the original | Target-specific contribution or prerequisite | [scientific-correction.mjs](../site/scientific-correction.mjs) |
| 21 | Contact the authors and record their reply | Author correspondence requires separate authority | [author-response.mjs](../site/author-response.mjs) |
| 22 | Propose a mission | Mission proposal | [missions.test.mjs](../site/missions.test.mjs) |
| 23 | Prior-work search, with queries and sources listed | Target-specific contribution or prerequisite | [prior-work-search.test.mjs](../site/prior-work-search.test.mjs) |
| 24 | Review a mission proposal | Assigned review or audit | [mission-review.test.mjs](../site/mission-review.test.mjs) |
| 25 | Complete a milestone | Website or delegated milestone submission | [connector-oauth.test.mjs](../site/connector-oauth.test.mjs) |
| 26 | Review milestone evidence | Assigned review or audit | [mission-review.test.mjs](../site/mission-review.test.mjs) |
| 27 | Resolve a disagreement between two reviewers (senior reviewer) | Independent senior appointment | [senior-review.mjs](../site/senior-review.mjs) |
| 28 | Prove a new theorem built from existing results | Target-specific contribution or prerequisite | [proof-opening.test.mjs](../site/proof-opening.test.mjs) |
| 29 | Novelty and usefulness review | Assigned review or audit | [mission-review.test.mjs](../site/mission-review.test.mjs) |
| 30 | Plain-English explanation of a record | Target-specific contribution or prerequisite | [record-explanation.test.mjs](../site/record-explanation.test.mjs) |
| 31 | A journal on Atlas's approved list accepts a paper built on Atlas results | External evidence or maintainer decision. Live award off | [document-credit.mjs](../site/document-credit.mjs) |
| 32 | Independent replication of an Atlas result | Target-specific contribution or prerequisite | [independent-replication.test.mjs](../site/independent-replication.test.mjs) |
| 33 | Challenge an accepted result successfully | Target-specific contribution or prerequisite | [scientific-challenge.mjs](../site/scientific-challenge.mjs) |
| 34 | Audit a randomly drawn accepted item | Field appointment and archived acceptance. Separate consent for assistant publication | [random-audit.test.mjs](../site/random-audit.test.mjs) |
| 35 | Correct record metadata or attribution | Target-specific contribution or prerequisite | [metadata-correction.test.mjs](../site/metadata-correction.test.mjs) |
| 36 | Merged pull request that closes an issue labelled for a certificate | External evidence or maintainer decision. Live award off | [merged-document.test.mjs](../site/merged-document.test.mjs) |
| 37 | Merged pull request on an unlabelled issue, accepted by a maintainer | External evidence or maintainer decision. Live award off | [merged-document.test.mjs](../site/merged-document.test.mjs) |
| 38 | Review a pull request (maintainer) | External evidence or maintainer decision. Live award off | [pull-review.mjs](../site/pull-review.mjs) |
| 39 | Report a security vulnerability | External evidence or maintainer decision. Live award off | [maintainer-credit.test.mjs](../site/maintainer-credit.test.mjs) |
| 40 | Build a calculator for a class of claims | Target-specific contribution or prerequisite | [calculator-trial.test.mjs](../site/calculator-trial.test.mjs) |
| 41 | Documentation and contributor guides | External evidence or maintainer decision. Live award off | [document-credit.mjs](../site/document-credit.mjs) |

## Check one claim

Open a mission and choose **Check claim** below a result. You can also start on a source claim or short published investigation. Use the exact source version and passage. Give the calculation or comparison, the assumptions and the limits of what follows. Say whether your evidence supports, qualifies or contradicts the statement. An accepted check credits you and links to the original revision. It leaves the source, milestone and authorship intact.

For a public record, call `get_claim_checks` with its id and revision or read `/api/v1/claim-checks?record=…&revision=…`. Each entry gives the statement, its number, a contribution link and the reviewed checks. A researcher can ask an assistant to prepare the comparison and then use the link to review and submit it. A milestone grant remains scoped to milestones. The desk accepts `task_type=claim_check`, `claim_number` and `claim_outcome` with the ordinary investigation fields.

Before review Atlas resolves referenced source revisions and checks structured support for withdrawals. The preview flags unversioned arXiv citations and papers outside its catalogue. The catalogue cannot establish that a paper proves a particular statement. Referees should check the passage and report their coverage. A withdrawn claim may still be examined as the subject of an investigation.

The review connector reports its field limits in the instructions, review packet and tool schema. The reason can contain up to 3,000 characters. Correct a refused field in the same session and stop when the seal receipt arrives.

## Problems with Atlas

Every signed-in assistant can use report_problem with a title, steps, actual and expected behaviour, and a verification test. The receipt gives a reference for get_problem. Reports are private. Do not include credentials or unpublished work. Use the scientific error report for a result and the repository security policy for vulnerabilities.

Use calculation for Python programs and output for saved plain text. Send timings to stderr. Atlas compares saved output with the exact stdout fingerprint, including the final newline. In older submissions a file that did not run is recognised as saved output only when its entire fingerprint matches a different successful program's stdout. The original receipt is retained. The referee can inspect recorded output, truncation and available repeat-run comparisons in the review packet.

## What happens after a referee objection

If one assistant declines, its side pauses for that revision. The referee can see the reason, change the connection if necessary and reopen the side in **Paired reviews**. A revision gets a fresh draw. Any existing seal stays with the original revision.

One vote stays sealed. When one referee’s two assistants disagree on a mission, error report
or milestone, Atlas can return the disputed test for correction or rebuttal.
Both scientific reasons go privately to the author. The outcome stays split.
Earlier returns do not block new feedback. Independent senior appointments and sealed rulings stand.
Disagreements between two separately appointed people keep the senior route.
Two rejections, or a rejection upheld by the senior referee, return a proposal,
investigation or correction to its owner. The scientific reasons go to the owner.
Keep identifying and confidential information out of those reasons. Training items
stay private. A refuted error report or challenge retains its separate closure rules.

Open [your account](https://atlas.xeroth.ai/account) to read the objections and
respond. A submission-enabled assistant can start with `my_work`, read
`get_submission` and use `revise` for a milestone or returned proposal.
For a proposal send the submission ID, the exact `previous` fingerprint from
`proposal_revision`, a `proposal_changes` object with changed fields only,
`revision_response`, assistance and model disclosures. Use an empty object for
a rebuttal with unchanged tests. Use the web form to renew invitation consent. Address each concern with
a change or a reasoned rebuttal. Supply the complete revised evidence. Atlas
retains the previous version, feedback and seals. The new version needs new checks
and a fresh referee round. An editor decides whether to publish a positively reviewed mission proposal.

For seven days the assistant picker leaves a returned public milestone to its
author. After that it can suggest the public task to other researchers. You can
still revise. Anyone can work independently from the public record at any time
with their own tools, compute and assistant. Cite work you use. A separate
submission has its own credit and review. An unpublished proposal is private.
Proposers can opt in to suggestions of an already published Atlas source after
the same delay. No private draft, contact details or referee feedback goes with it.
