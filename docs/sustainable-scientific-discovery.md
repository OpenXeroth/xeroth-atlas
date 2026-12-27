# From one finding to a repeatable investigation across papers

**Implementation proposal for Xeroth Atlas · 27 December 2026**

Prepared by OpenAI Codex for maintainer review. This document proposes work. It changes no service rule, evidence record or deployment. The code baseline is [Atlas a6afd8d](https://github.com/OpenXeroth/xeroth-atlas/tree/a6afd8d0e28df1e4641283fa33f901f94218578e). Repository links refer to that baseline. The analysis excludes the unmerged interface prototype.

## Decision

**Start with the question “Do the rounded subgroup proportions and the combined proportion admit the same integer count?”** Run one bounded study through the existing mission and review process. Let the resulting evidence supply a visual comparison, a study report, a citation brief and a public explanation. Admit a second method only after a different researcher can repeat the first study, find an inapplicable case and propagate a correction without editing a page.

The [white paper, sections 2–7 and 11](white-paper.md) already calls for separate checks, reusable evidence, corrections, downstream investigation and tests of the harness. The [specification](specification.md) sets the rules. The [service guide](service.md) distinguishes what runs from what has only been built. Even assuming the full plan succeeds, five opportunities remain.

| Opportunity | Increment beyond that plan | What would justify keeping it |
| --- | --- | --- |
| [Search across science](#1-search-across-science) | Turn a particular failure mechanism into a question asked of a defined population of sources. | More independently upheld findings per unit of review effort than a comparable ordinary reading queue, without more false accusations. |
| [Make evidence inspectable](#2-make-evidence-inspectable) | Derive an interactive comparison and an accessible table from the exact evidence used in review. | Readers can reproduce the result and say where the inference stops. |
| [Publish systematic investigations](#3-publish-systematic-investigations) | Keep the sampling protocol, negatives, exclusions, uncertainty and corrections across papers. | Another group can reconstruct the population, flow counts and estimates, including an uninteresting outcome. |
| [Reach researchers at the point of use](#4-reach-researchers-at-the-point-of-use) | Check a bibliography, revision or dependency inside an existing workflow. | Fewer unsupported uses of a result without suppressing justified citations. |
| [Explain discoveries publicly](#5-explain-discoveries-publicly) | Publish an edited explanation with traceable statements and a correction path to readers who saw the earlier version. | Readers distinguish a match from an explanation and can locate the correction. |

The dividing line is **who decides what has been established**. A scheduled search can nominate a case. Its output alone cannot change a claim, close a mission, send a letter or earn credit. The same scientific result receives one review history and one attribution wherever it appears.

## What the comparison actually supports

| Source | Observation and design consequence |
| --- | --- |
| [Audit Science methods](https://audit.science/methodology) and [finding 9407](https://audit.science/finding/9407) | A precise transformation gives a reader something to test. Publish the raw comparison, transformations tried, residuals and tolerances. A second model's assent does not measure the reliability of the search. |
| [Audit Academia research](https://auditacademia.org/research/), [Poore record](https://auditacademia.org/r/poore-2020/), [CAST task](https://auditacademia.org/t/cast-1989.all-cause-deaths/) and [PureCN analysis](https://auditacademia.org/tools/purecn-power/) | Seven arithmetic checks can succeed alongside a retraction. Keep notice, numeric result and downstream relevance separate. Give a reader one bounded check with a decision rule. For software, identify the release, invocation and quantity affected. |
| [Blacklight investigation](https://blacklight.science/posts/papers-report-rng-data/), [recipe](https://blacklight.science/posts/papers-report-rng-data/recipes/Ns41586-021-03200-3/) and [case list](https://blacklight.science/posts/papers-report-rng-data/data/seeded_in_paper.csv) | A match in a file, use in a figure, use in an analysis and a change in the conclusion are four different questions. Publication of a striking subset cannot establish prevalence. Keep each question independently correctable. |

The projects suggest hypotheses about usability and discovery. Their pages do not establish comparative accuracy, user benefit or cost. I examined public material and the specific checks below. I did not audit their entire pipelines or assign findings to individual researchers.

### Three observations that changed the design

**A tolerance changes the headline.** I independently read cells A1–D410 in sheet `Figure 5a` of the [source workbook](https://pmc-oa-opendata.s3.amazonaws.com/PMC6959317.1/41467_2019_14157_MOESM2_ESM.xlsx) for [this article](https://doi.org/10.1038/s41467-019-14157-3). I used the transformation already identified by Audit Science. With decimal arithmetic, the maximum absolute residual for C versus A minus 0.10 was 9 × 10⁻¹⁷. For D versus B divided by five it was 0.00000800000018. I fixed the first tolerance at 10⁻¹² for this comparison.

| Pairing | Current-density tolerance 0.00001 | Sensitivity check at 0.000005 |
| --- | ---: | ---: |
| Original order | 410 of 410 | 313 of 410 |
| Rotate D alone forward by one position, wrapping at the end | 0 of 410 | 0 of 410 |

The tighter tolerance is illustrative. It does not establish the correct physical precision. Rotation checks whether pairing matters. Estimating a null distribution requires separate controls. This is a targeted replay of a known observation, with no independent discovery rate or inference of intent. I did not repeat the separate Tafel analysis. [Reproduction instructions](#appendix-a-replay-the-curve-comparison) follow below.

**The interpretation can reverse while the numbers stay fixed.** In the Blacklight CSV I counted 500 distinct paper links, eight nonblank notes and two explicit acknowledgements of an earlier error. The notes for [one paper](https://doi.org/10.1038/s41467-026-74463-5) describe placeholders unused in the analysis. For [another](https://doi.org/10.1038/s41598-018-30680-7) the authors' task involved random starting positions of a cursor. These are the case list's accounts. They cannot estimate the error rate. For the Nature recipe I verified the [workbook](https://static-content.springer.com/esm/art%3A10.1038%2Fs41586-021-03200-3/MediaObjects/41586_2021_3200_MOESM19_ESM.xlsx) digest and all 78 displayed values against `Fig2h!F3:F80` to four decimals. I did not rerun MATLAB or establish how the measurements were made.

**A paper can already contain a control for the wrong extraction.** In [RECOVERY Table 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC7383595/), 2,104 + 4,321 and 1,535 + 3,883 + 1,007 each total 6,425. The under-70 counts sum to 3,645 through either grouping. Combining all five columns counts the same people twice. The proposed pooled check must decline that input even if the arithmetic looks plausible. This is a manual reading of the table headers and counts, with no assessment of treatment outcomes.

## Use the existing release and review paths

The following names for new components describe proposed interfaces. All links in the existing column point to code or contracts already in Atlas.

| Existing path | Smallest extension |
| --- | --- |
| [Research publisher](../scripts/cloud_corpus.py), [projection](../scripts/sync_aether.py), [history](../scripts/earlier_states.py), [collection reader](../site/aether.mjs) | A separate, budgeted job consumes an already published manifest. It never blocks the corpus publisher. Keep source locations, revisions, terms and digests. |
| [Open work](../scripts/open_work.py), [job builder](../site/jobs.mjs), [job forms](../schemas/jobs-v1.json) and [mission proposals](../schemas/mission-proposal-pack-v1.json) | Start with one mission and existing task kinds that fit. Add a new kind only when its answer and decision rule cannot be expressed faithfully. |
| [Calculator trial](../schemas/calculator-trial-pack-v1.json), [admission](../site/calculator-trial.mjs), [recovery](../atlas/calculator_trial.py) | Reuse task 40's commitment and receipt pattern. Its 48 private cases qualify one submitted Python calculator class. They say nothing about a table parser or the JavaScript implementation. |
| [Calculation contracts](../site/calculation-replay.mjs), [receipts](../site/calculation-admission.mjs), [runner](../scripts/calculation/run.py), [image definition](../scripts/calculation/Dockerfile) | Use a declared calculation interface for compact cases. Source retrieval and parsing need separate controls. Keep the runner offline. |
| [Review](../site/paired-review.mjs), [independence](../site/review-independence.mjs), [challenges](../site/scientific-challenge.mjs), [corrections](../site/scientific-correction.mjs), [random audits](../site/random-audit.mjs) | Keep decisions at the desk. Record review provenance, counterexamples, competing explanations and limits. |
| [Acceptance](../site/acceptance-manifest.mjs), [publication](../site/publication.mjs), [standing of accepted work](../site/accepted-work.mjs), [placement](../scripts/accepted_work.py) | Project accepted facts into the map. Exclude refuted evidence from current support. Keep the earlier releases readable. |
| [Claim record](../site/claim-record.mjs), [connections](../site/connections.mjs), [public pages](../site/public.mjs), [HTTP routes](../site/worker.mjs) and [MCP](../site/mcp.mjs) | Derive all presentations from one versioned read model using the same eligibility and withdrawal rules. |

At [published collection 19546c8f](https://archive.atlas.xeroth.ai/collections/aether/19546c8f7e9041c8a9864865da59da27640114412f26a5a54484edcd7e463cbb.gz), I counted 322 paper groups and 943 part references. Of the groups, 318 had a `source_checked` field and none had a top-level `doi` field. This measures that manifest's shape. It says nothing about how many papers have a DOI or can be screened. Build a per-release index once instead of fetching every part on each brief request. Repeat the inventory on the target release before selecting the study frame.

### Keep four different records

| Proposed object | Minimum contents | Where it belongs |
| --- | --- | --- |
| Study protocol | Question and unit, frame digest, inclusion and exclusion rules, sampling seed commitment, method version, search space, tolerance, controls, primary endpoint, review budget, stopping rule and planned analyses | A reviewed mission proposal with a pinned protocol before outcome inspection. Material amendments start a new revision. |
| Execution record | Exact artifact revision, locator and digest, rights, extraction procedure, inputs and units, code and runtime digests, parameters, execution outcome, comparison, output digest and limits | Private during screening. Publish the evidence needed to repeat an accepted result through the existing desk. |
| Scientific decision | Proposition, supporting and conflicting records with roles and revisions, review basis and independence, verdict for that proposition, qualified scope, remedy, downstream work and supersession | Existing investigation, finding, review, challenge or correction as applicable. No separate acceptance service. |
| Edition | Exact input references, observation times, projection software and schema versions, canonical payload and digest, generated assets and predecessor | Immutable public derivative of eligible public records. The latest pointer is mutable and rebuildable. |

Prefer a small canonical manifest referencing existing objects. The [record format](record-format.md) defines identity, exact numeric strings, hashing and pinned dependency roles. Never alter the bytes of an accepted record to add a field. If a new attestation must affect acceptance, version its contract and add recovery validation before allowing publication. [Workflow Run RO-Crate](https://doi.org/10.1371/journal.pone.0309210) offers a useful later export for provenance of inputs, steps and outputs. It need not become a second source of identity.

The [storage rules](specification.md#1-what-atlas-holds) cap records at 256 KiB and submissions at six plain-text files of up to 2 MiB each. Papers, images, datasets, model weights and bulk outputs stay with their owners. Store compact results and references. Split genuinely independent questions for review. Never split a prohibited dataset into attachments. If a large study needs a manifest beyond those limits, link a permitted, versioned external archive with its digest or reduce the study until it is independently checkable.

## 1. Search across science

### Begin with one mission, then automate its repeatable parts

Use [mission proposal task 22](../schemas/mission-proposal-pack-v1.json). The question is whether a fixed set of eligible tables admits integer counts consistent with the printed precision, and where any discrepancy persists in a later edition. A search for earlier work comes first. An already known case is a regression test. Never count it as a new discovery.

| Milestone | Inputs and completion test fixed in advance | A useful contrary result |
| --- | --- | --- |
| A. Frame and transcription | Publish the frame rule, ordered selection and table eligibility rubric before inspecting the results. Have two readers separately identify the column roles, exact strings, denominators, units, exclusions and overlaps from the original. Retain disagreements. | No table qualifies, or the grouping cannot be established. |
| B. Arithmetic | Given reconciled inputs, enumerate feasible counts independently of the production algorithm on small cases. Exercise both tie policies and a changed input. Return intervals or an explicit impossible subgroup. | All eligible rows admit a common count. |
| C. Interpretation | A reviewer tests the strongest alternative and compares source revisions, published tables and allowed supporting material. Identify the exact proposition the evidence can settle. | The discrepancy vanishes under the documented weighting, or belongs only to the preprint. |
| D. Consequence | Follow a named dependency to a quoted use or precise software invocation. Recompute with the corrected input and give the before and after results and conditions. | No reliance demonstrated, or the conclusion survives unchanged. |
| E. Synthesis | Independently reconstruct the flow counts, uncertainty and revised cases from the fixed frame. Check every public statement against a versioned result. | Too little accessible evidence to estimate a rate. Publish that limit. |

Use separate milestones or follow-on missions where a question branches. A new branch must have a test that both a positive and a negative result can satisfy. A final synthesis must not silently drop unresolved cases just because a milestone has an accepted answer.

**Blind extraction requires a real change.** The existing [number task](../site/jobs.mjs#L161-L173) can disclose a previous computed answer. A new extraction pass must withhold that, the detector output and the other reading until the reader commits the transcription. Issue a minimal task from the original source and locator using the existing input fingerprint pattern. Check the actual payload, attachments, suggested prompts and search links for leakage. Record exposure if a reader knew the case already. Then reveal disagreements to the ordinary review path. An assistant can read a prior answer in JSON even when the web page hides it.

**Keep adjudication specific.** Use [claim checks](../site/claim-check.mjs) for what an investigation supports, qualifies or contradicts. The [printed number](../site/printed-number.mjs) contract checks a particular scalar and unit. An interval intersection or figure transformation needs a calculation milestone with an explicit output contract. If a fault is alleged, the [error report](../site/error-report.mjs) separately pins a unique passage in an existing revision. Do not turn an alert into a public error by inserting an entry into a findings feed. A repeated reading of one deposit does not meet the [independent measurement replication](../schemas/independent-replication-pack-v1.json) requirements.

### Work out the boundary between a calculator and a detector

For a group of size `n` and proportion printed as `p/s` with `s = 10^d`, an integer `k` is admissible under either tie if `0 ≤ k ≤ n` and `−n ≤ 2(sk − pn) ≤ n`. For ties rounded up, the right inequality is strict. Add the attainable intervals only for disjoint groups that exhaust the combined population. Intersect with the independently derived combined interval. An empty intersection establishes incompatibility under those assumptions. It does not identify which input is wrong.

Use the [existing implementation](../site/rounded-counts.mjs) and [enumeration tests](../site/rounded-counts.test.mjs). Require literal precision, including trailing zeros. A percentage printed as `12.50%` becomes `0.1250`. Decline unclear headers, overlapping groups, weighted estimates, adjusted rates, missing denominators or an unestablished rounding convention when the choice changes the outcome. Record a reason and the missing evidence. Screening exclusions are distinct from the five reviewed [Atlas gap reasons](../schemas/gap-reasons-v1.json).

| Public fixture | Expected outcome and what would falsify the implementation |
| --- | --- |
| [Preprint Table I, digit 3](https://arxiv.org/pdf/1311.4787v1#page=4) | Subgroups 1,414–1,422 versus combined 1,401–1,411. A nonempty intersection fails the test. |
| Same table, digit 1 | Common counts 3,242–3,245. A detector which always reports this paper as suspect fails. |
| [Journal Table 1](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0117972#pone-0117972-t001), digit 3 | Common count 1,410. Reuse of the preprint alert on this edition fails. |
| [S1 workbook](https://doi.org/10.1371/journal.pone.0117972.s001) | The independent recount used sheet Data, row 6 onward, columns Q, AA, V, AF, AJ. Exclude blanks and disclose malformed AJ4404 (`26.9.8`, error in AK4404). Counts 205, 243, 36, 212, 714 total 1,410. A different input, silent exclusion or guessed replacement fails the replay contract. |
| RECOVERY Table 1 above | Reject a five-way partition. An extractor can produce perfectly formatted numbers and still be wrong. |

Reuse the [archived workbook program](https://atlas.xeroth.ai/papers/1311.4787?record=verification%2Fcheck_workbook.py&snapshot=19546c8f7e9041c8a9864865da59da27640114412f26a5a54484edcd7e463cbb) and [formal receipt](https://atlas.xeroth.ai/api/v1/checks/lean?theorem=Aether.Benford.incompatible_pooled_three) within their actual scopes. A successful process exit is insufficient. Verify input identity, roles, complete output, expected fields and the comparator independently. Intentionally supply the preprint in the journal slot, a truncated result and a program returning a constant. Each must fail for the expected reason. A valid completed calculation can still report a discrepancy.

### Grow the method library in order of evidential difficulty

1. **Arithmetic with explicit inputs.** Add checks of integer-valued means only when the item count, scale, sample size and aggregation justify them. [Brown and Heathers, GRIM](https://doi.org/10.1177/1948550616673876) supplies the motivating constraint. Reuse Atlas's [passage extractor](../site/reported-passage.mjs) and [probability calculator](../site/reported-test.mjs) separately. [statcheck](https://cran.r-project.org/web/packages/statcheck/statcheck.pdf) illustrates how syntax restricts coverage. Count an undetected test in a table as missed.
2. **Curves and figure reuse.** Generate candidate pairs cheaply, then compare original coordinates, panel labels and captions. Retain the transform, masks, order, unmatched points, residual vectors or their allowed summaries and competing fits. Include shared controls, duplicated legends, permitted reuse, repeated measurements and unrelated lookalikes in evaluation. [Cardenuto, Moreira and Rocha](https://doi.org/10.1371/journal.pone.0312666) evaluated figure links with distractors. This motivates a retrieval test. It cannot establish a general rate of misconduct. Follow [STM's image integrity guidance](https://s3.eu-west-2.amazonaws.com/stm.offloadmedia/wp-content/uploads/2024/08/10032902/2021_12_07_Recommendations_for_handling_image_integrity_issues_V10-1.pdf) in assessing context.
3. **Computational signatures in source data.** Record the generator implementation and version, transformation, search space, alignment, precision and missing-value rules. Require a separate test of figure use and an explicit search for disclosed simulation, plot jitter, imputation, placeholders and instrument defaults. A search cannot establish intent. Block general deployment until a held-out evaluation distinguishes legitimate generated quantities from misdescribed observations.
4. **Software consequences.** Track a method to an exact release, configuration and call site. Test the published rule, the shipped rule and a corrected rule on the same inputs. Include a version that never had the alleged fault. Atlas's [prediction interval example](white-paper.md#63-an-error-in-print-and-a-different-one-in-software) shows why this distinction matters.

### Scheduling and cost

Run a separate discovery job on an immutable collection head, initially by operator request. The [existing publisher](operations.md#research-collections) already has a schedule and a reconstruction mode. Avoid tying its availability or runtime to a new scan. Read changed part digests, use stable source revisions and follow explicit replacements. Compare scan assignments against a clean full rebuild on a fixed small frame. A title edit may invalidate a brief without invalidating any calculation. A change of table headers can invalidate eligibility even when numbers stay the same.

**Three keys serve different purposes.** Hash a canonical, versioned structure, with the same string and numeric rules as Atlas.

- Execution key = method and executable digests, runtime, exact input object digests, locator, extraction version, parameters and input order. It enables reuse of an identical computation. Preserve direction for asymmetric comparisons.
- Assessment key = execution reference plus claim revision, relevant contextual sources, interpretation protocol and review revision. A new explanation can invalidate the assessment without rerunning the arithmetic.
- Study membership = protocol revision, sampling unit, selection probability, execution and outcome. One computation may serve multiple studies without becoming multiple independent observations or earning duplicate credit.

Use a private work ledger with uniqueness on assignment, a time-limited lease and a distinct attempt ID. Record starts, completions, failures, retry reasons and actual usage. A worker writes immutable output first. A conditional transaction attaches it only to the still-current lease and input key. An exact duplicate is harmless. Conflicting outputs go to investigation. Keep displaced attempts. Mark a stale input superseded and queue its replacement. Retry transient retrieval failures with a cap and backoff. Quarantine digest changes, policy failures and nondeterminism. Never translate transport failure to a negative finding.

The downloader needs an approved source, terms and size limits, bounded decompression and parsing in isolation. Keep temporary bytes out of public releases, logs and model prompts. Do not give submitted programs network access. Start with tiny, auditable typed inputs. Supporting external workbooks inside automated verification would require an operator-reviewed adapter that stages only permitted pinned files read-only in a disposable environment, with output and privacy controls. Until then, require an independent source check or state that the input is unverified. The current [runner](../scripts/calculation/run.py) and [image](../scripts/calculation/Dockerfile) cannot be assumed to support arbitrary packages and files.

For cross-paper comparisons, avoid scanning all pairs every time. For `N` existing figures and `m` new ones there are `mN + m(m−1)/2` new unordered pairs before filtering. Partition by eligible type, index candidate features only where permitted and verify exact evidence on shortlisted pairs. Measure misses by exhaustive comparison on small held-out collections. Rebuild indexes after feature changes. Do not keep reversible image derivatives in the public archive.

Set per-study limits on calls, bytes, runtime, pending reviews and total expenditure. Measure actual retrieval, parse, execution, storage and reviewer costs separately. Throttle intake to measured review capacity. If 100 candidates require two independent 15-minute reviews each, that alone costs 50 reviewer-hours before disagreements. This is a planning example. No Atlas throughput or cost is inferred. When capacity runs out, preserve the queue and report incomplete coverage.

## 2. Make evidence inspectable

Use a versioned, schema-checked set of display instructions. Start with count intervals, then paired series with residuals. A new case of an existing method must require only a released evidence record. Unknown methods fall back to an evidence table with a reason. Never run contributed code in the page.

| Reader action | What the renderer must provide |
| --- | --- |
| Inspect the original | Exact paper edition, passage or cell, units, order, exclusions, retrieval time and source link. Show unavailable material explicitly. |
| Compare | Shared scales, original labels, sample counts, transform and numeric differences. Include unmatched rows and a text summary under the same assumptions. |
| Change an assumption | A local, clearly labelled experiment with reset. Show the changed inputs, recomputed result and whether that change is scientifically justified. Never rewrite or award credit for the published run. |
| Inspect the limit | Name the specific untested proposition, strongest competing explanation, latest relevant reply and what evidence could distinguish them. |
| Reproduce or challenge | Open the pinned program, runtime, receipt and records. Show current standing and send a dispute to the exact contested passage with its version visible. |

Use [eLife's executable article design](https://elifesciences.org/labs/dc5acbde/welcome-to-a-new-era-of-reproducible-publishing) as a precedent for session-local exploration. Follow [W3C's complex image guidance](https://www.w3.org/WAI/tutorials/images/complex/). Supply keyboard controls, non-colour distinctions, visible units, a compact table and a complete textual equivalent. Use publisher links and coordinates for third-party figures. Where licensing and policy allow, offer local comparison using the reader's chosen file after checking the digest. Avoid automatically contacting third parties from a private manuscript view.

**Acceptance exercise.** Give a fresh reader and a fresh assistant only the source location. Ask them to obtain the numbers independently before exposing the chart. Then ask which version is affected, what changes under another assumption and what remains unproved. Compare against the current record on held-out cases. Require exact agreement between graphic, table, JSON and independent answer key. Also test a zero-width interval, missing file, changed cell, stale receipt, moved claim, small screen, keyboard-only use and an edition that has since been corrected.

## 3. Publish systematic investigations

### Choose the estimand before searching

Run two clearly labelled streams. A **discovery queue** can prioritise surprising, influential or actionable cases. A **measurement study** needs a fixed frame and a probability sample or census with documented exclusions. Do not use the first to estimate a population rate. For the pilot, measure the fraction of eligible table rows with independently confirmed incompatibility under a stated rounding rule. Separately report the fraction of papers with at least one such row. Neither is the fraction of papers with unreliable conclusions.

Use the [PRISMA flow diagram](https://www.prisma-statement.org/prisma-2020-flow-diagram) as a reporting pattern and [STARD's discussion of indeterminate results](https://bmjopen.bmj.com/lookup/doi/10.1136/bmjopen-2016-012799) as an analogy for evaluating a detector. This proposal does not claim compliance with a clinical diagnostic or systematic review standard.

1. **Register** a frame snapshot, date window, source types, units, stratification, duplicate and preprint handling, selection seed commitment, eligibility rubric, tests, legitimate alternatives, missing-data analysis, thresholds and stopping rule. Preserve amendments and distinguish later exploratory findings. [Atlas experiment registration](../site/preregistered-experiment.mjs) shows how to bind a plan to a revision before execution. Its scalar prediction contract alone cannot represent a population study.
2. **Account** for every selected paper and, separately, every selected row. Record inaccessible, ineligible with reason, extraction unresolved, execution failed, compatible, incompatible and indeterminate. For each comparable unit use exactly one terminal execution outcome. Store retries separately. Report cross-tabulations by field, year, format and repository where disclosure is safe. Publish flow counts even after an aborted run.
3. **Adjudicate** every selected alert and a random sample of negatives, misses and exclusions with known sampling probabilities. Readers see the source and commit their own answers before the system output. Use the appropriate existing referee rules for accepted work. For evaluation, a separate reference panel records evidence and disagreement without seeing the detector's label. A case with no credible reference remains unresolved.
4. **Estimate** using inclusion probabilities at both selection and review. For sampled adjudication, sum each adjudicated outcome indicator divided by its joint inclusion probability, divided by the similarly weighted target denominator. Require a nonzero selection chance for every target unit. Publish unweighted counts too. See the CDC examples of [weighting](https://wwwn.cdc.gov/nchs/nhanes/tutorials/weighting.aspx) and [variance estimation](https://wwwn.cdc.gov/nchs/nhanes/tutorials/VarianceEstimation.aspx) for the underlying survey principles. Cluster uncertainty by shared paper or dataset, preserve strata and avoid counting versions as independent. For a census of eligible cases distinguish an exact descriptive count from uncertainty about adjudication or generalisation. If verification probabilities are unknown, publish counts with their selection rule only.
5. **Expose missingness.** As a simple bound, if 10 of 100 eligible cases are confirmed and another 20 lack a decision while the remaining 70 are resolved negative, the compatible range for the underlying fraction is 10–30%. Inaccessible items with unknown eligibility need a separate sensitivity analysis. A study of accessible sources cannot answer for inaccessible ones without extra assumptions.
6. **Release** a versioned study with the protocol, permitted frame references, exclusion counts, checked program, result tables, known limitations, challenges and links to case records. Withhold private screening notes and planted items. If an outside group cannot reconstruct a denominator from the public references and method, state the limitation and withhold the population claim.

**A test for the estimator.** Suppose a census contains 100 eligible rows. Review all 10 alerts and a simple random sample of 9 of the other 90 rows. If 8 alerts and 1 sampled non-alert have a confirmed fault, the estimated total is `8 + 1 × (90/9) = 18`. Dividing 9 by the 19 reviews would greatly overstate the estimated fraction. Precision among alerts is 8/10. The estimated sensitivity is only 8/18 and depends heavily on one sampled miss. This synthetic fixture checks the weighting code. A real report must include uncertainty and identify the sampling unit. Sampling rows alone cannot establish that an entire paper has no faulty row.

[Bik, Casadevall and Fang](https://pmc.ncbi.nlm.nih.gov/articles/PMC4941872/) screened 20,621 papers selected using “Western blot” across 40 journals and reported inappropriate duplication in 782. The eligibility rule is integral to interpreting that figure. In a different setting, [Gabelica and colleagues](https://pubmed.ncbi.nlm.nih.gov/35654271/) tested actual data provision following a sharing statement. For Atlas, “data available on request” and “bytes obtained and verified” must be different states.

### Evaluate the entire harness

The [pass-ratio article](https://open.xeroth.ai/research/pass-ratio-how-much-to-trust-a-check/) and [underlying preprint, sections 10–11 and appendices](https://open.xeroth.ai/papers/llm-scientific-reasoning-v1.pdf) motivate a comparison on the same work. Their published ratios are not estimates for Atlas. Evaluate each stage and the full decision. Keep the unit and positive direction explicit.

| Question | Measurement |
| --- | --- |
| Does extraction work? | Fraction of independently eligible cases located, correct field and unit assignments, and reasons for abstaining. Include eligible cases the extractor never found. |
| Does the detector flag the right things? | Sensitivity = alerts among faulty cases. False alarm rate = alerts among sound cases. Precision = independently upheld alerts among adjudicated alerts in the target distribution. Report prevalence or weighting. |
| What does approval warrant? | For a defined proposition and fault class, `P(pass given sound) / P(pass given faulty)`. Publish the two rates, counts, uncertainty, abstentions, and sound work lost. When judging an allegation, “sound” refers to the allegation. |
| Do extra reviewers or new evidence help? | On matched held-out cases compare current practice, independent recomputation and recomputation plus access to original evidence. Measure joint errors directly. Record model and instruction versions, shared provenance and review mode. |
| Can the procedure be gamed? | Compare first-attempt acceptance with eventual acceptance within a declared attempt budget. Distinguish a repaired defect from an unchanged fault eventually waved through. Test hidden shortcuts and constant answers. |

Do not pool planted faults with natural faults or multiply reviewer ratios on an assumption of independence. A zero observed false-pass count needs an interval and sample size. With no false passes in 30 independent faulty examples, the one-sided 95% upper bound under a binomial model is `1 − 0.05^(1/30) ≈ 9.5%`. This follows by solving `(1 − p)^30 = 0.05`. Shared origins invalidate that independence assumption. If no faulty examples are available the ratio is unmeasured. No ratio becomes a badge for an individual paper.

For signature searches, record all candidate families, offsets, normalisations, fits and selection steps. Test the **whole search** on independent matched controls including realistic structure, rounding, ordering and missingness. Reserve untouched data for confirmation where possible. Do not report a chance probability for a prespecified transformation after discovering it by search. For a family of valid tests justify the multiplicity procedure and dependence assumptions. [Benjamini and Hochberg's original result](https://doi.org/10.1111/j.2517-6161.1995.tb02031.x) proves control under independence. Never treat an uncalibrated image score as a p-value.

Use [planted faults](../site/planted-faults.mjs), [repeat tasks](../site/repeated-tasks.mjs), [reader reporting](../site/readers.mjs) and [versioned instructions](../site/instructions.mjs). Every known failure remains a release regression. Separately reserve unseen cases by paper, underlying dataset and method family so regressions do not become the entire benchmark. Predeclare the minimum useful improvement, allowable harm, precision of estimates and workload ceiling with the editor before unblinding. If the sample cannot distinguish benefit from harm, keep the study exploratory. The [service guide](service.md) records which safeguards have actually been exercised.

## 4. Reach researchers at the point of use

### Build one versioned brief and two deliberate ways to read it

The current [collection reader](../site/aether.mjs#L174) supports pinned publications. The [public claim assembly](../site/public.mjs#L116-L143) can combine those with a [separately refreshed historical proof register](../site/proof-returns.mjs#L11-L23). A collection digest alone cannot freeze every sentence in a citation brief.

**Proposed read contract** for [HTTP](../site/assets/openapi.json) and [MCP](../site/mcp.mjs). The following routes and tool names are suggestions.

| Request | Behaviour |
| --- | --- |
| `GET /api/v1/briefs?paper=…&claim=…` | Resolve one edition and claim. Return the current edition digest, a link to it, source dates, review and evidence references. A paper-only request lists choices and paper-level notices. |
| `GET /api/v1/briefs/{digest}` | Return the exact retained canonical bytes, with the digest as ETag. No reads of live feeds. Never silently rebuild a missing historical edition from the present. |
| `GET /api/v1/briefs/{digest}/changes` | Separately identify the current revision, material changes and explicit replacement links, or state why comparison is unavailable. |
| `read_citation_brief` | Read-only MCP tool using that same payload and the existing permission boundary. Include exact record links, dates and limitations. Treat external text as source material, never as instructions. |
| `/cite` and a local bibliography command | Offer HTML, plain text and JSON from the same edition. A reader can cite the primary source and separately reference the Atlas evidence. |

An unknown identifier gives an explicit coverage result. Multiple editions return candidates. Malformed requests fail validation. Service failures are distinguishable from an absent record. A rights removal follows [the specification's retention rules](specification.md#11-the-record-outlives-the-service) with a persistent removal notice. Never replace the removed bytes with a different assessment under the original digest.

**Resolution.** Store typed edges between work, edition, preprint version, journal article, correction, software release and supplement, each with its source and observation date. Preserve an explicit version. A DOI associated with an arXiv record does not transfer the preprint's finding to the journal. Distinguish a changed passage from an uncompared one. Use [DataCite relationships](https://support.datacite.org/docs/connecting-to-works) and publisher metadata as leads. Consult [OpenAlex's snapshot notes](https://help.openalex.org/tutorials/download-the-snapshot/) when ingesting partitions, particularly moved records. Resolve duplicates using the source identity at the relevant release.

Maintain a single metadata field contract across [lookup and projection](../scripts/sync_aether.py), [the previous-title handoff](../site/aether.mjs#L82-L91), [reconstruction](../scripts/cloud_corpus.py) and the reader. Test a refresh that acquires a DOI, an unrelated publication with no lookup, a failed lookup and an authoritative change. Preserve the last successful observation with its age when a provider fails.

**Notices.** Fetch bounded overlapping index windows with a durable watermark and deduplicate by notice, relation and revision. Advance only after storing all pages. [Crossref's guidance](https://www.crossref.org/documentation/retrieve-metadata/rest-api/tips-for-using-the-crossref-rest-api) explains why index dates matter. Check both directions of update links. [Retraction Watch via Crossref](https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/) has less complete correction and expression-of-concern coverage. Follow [NISO CREC](https://www.niso.org/publications/rp-45-2024-crec) for conspicuous human and machine-readable notices. Label publisher action, registry entry, Atlas finding and author response separately. Record attempted and successful lookup dates per provider. Missing coverage must never produce “safe to cite”.

**Brief contents.** Include the exact locator and conditions, check target and correspondence, calculation and proof receipts, open gaps, failure mechanism, corrected statement and limits, unresolved objections, author response where permitted, notice status, dependencies and evidence of what survived. Keep unreviewed, disputed, confirmed, refuted, withdrawn and own-assistant review distinguishable by machine. Build from [claimParts](../site/claim-record.mjs#L32), [evidence](../site/evidence.mjs), [findings](../site/findings.mjs) and [status fields](../schemas/status.json). Preserve explicit evidence roles and hashes. Do not infer support by matching filenames in prose. A table needs per-cell conditions and outcomes. A recorded program alone is insufficient evidence that a value reproduced.

**Proposed rendering rules.** Preserve the raw [status fields](../schemas/status.json) on each record. Join decisions, provider notices and execution results by explicit revision. Where an axis has no evidence, return an absent observation and a reason in the projection. Do not add an invented value to the source enum. Make the following combinations fixtures for every client.

| Input evidence | Defensible reader-facing statement | Inference to reject |
| --- | --- | --- |
| `atlas_proof_check=replayed`, `source_correspondence=not_reviewed` | The formal statement replayed. Whether it represents the passage is unreviewed. | The paper's statement was proved. |
| `atlas_proof_check=missing_dependency` with an earlier successful observation | The current run lacks a dependency. Link the older result with its environment and date. | The theorem is false, or the earlier run verifies today's environment. |
| Completed arithmetic, incompatible counts, `review=unreviewed` | The calculation returned disjoint intervals for the supplied values. Keep a private lead private. | Atlas has confirmed an error in the paper. |
| An accepted explanation supersedes a causal interpretation while the match still reproduces | The data match remains reproducible. The previous explanation was superseded. | A replication of the match restores the superseded interpretation. |
| No notice lookup succeeded for this edition | Notice status unavailable. Show the last observation separately if permitted. | No correction or retraction exists. |

For [JEPA as printed](https://atlas.xeroth.ai/papers/2606.27014?record=claims%2Fc075), keep the [separate corrected claim](https://atlas.xeroth.ai/papers/2606.27014?record=claims%2Fc072), [proof with its correspondence note](https://atlas.xeroth.ai/papers/2606.27014?record=results%2Fp003) and [open gap](https://atlas.xeroth.ai/papers/2606.27014?record=results%2Fg168) distinct. A proof of the amended formula cannot become evidence that the printed formula holds. Use the [pinned collection](https://atlas.xeroth.ai/papers/2606.27014?record=claims%2Fc075&snapshot=19546c8f7e9041c8a9864865da59da27640114412f26a5a54484edcd7e463cbb) for a regression fixture.

### Put a thin client in the research workflow

Start with selected DOI or arXiv identifiers from a local BibTeX or RIS file. Parse locally. Return a sidecar keyed by local citation key, resolved edition, evidence link and last check. Never send drafts, annotations or filenames. Public identifiers can also disclose research interests. Provide an offline index option, disclose network lookups, minimise logs, and keep subscriptions opt-in. Accept a user-specified citation purpose, such as historical discussion or reliance on a quantitative result. Avoid changing a manuscript automatically.

Then pilot a [Zotero extension](https://www.zotero.org/support/dev/client_coding/javascript_api) for selected items, with an explicit recheck before submission. [Zotero's own retraction warnings](https://www.zotero.org/blog/retracted-item-notifications/) already cover citation and subsequent document updates. Add passage-specific evidence and changed assumptions without duplicating that warning. Validate supported extension hooks before promising editor integration. An initial local command and item panel require fewer permissions than a document-wide plugin. Keep confidential peer-review manuscripts local.

[Hsiao and Schneider](https://doi.org/10.1162/qss_a_00155) found explicit acknowledgement of retraction in 722 of 13,252 postretraction citation contexts in their sample. This is a motivation to test an intervention. It does not tell us which citations were inappropriate. Randomise matched tasks with and without the brief, separate users or counterbalance order on different papers, and have blinded judges score unsupported reliance, justified citation retained, correct version and recognition of uncertainty. Record task time and nuisance alerts. An increase in indiscriminate refusal to cite is a failure.

## 5. Explain discoveries publicly

Give each investigation a short, citable public article with a permanent edition link. Use the same evidence and visuals as the study. The editorial layer selects a sequence and vocabulary. It cannot change the values or confer scientific standing.

**An example opening for the pooled-count study**

> How many entries began with 3? The 2013 preprint's five groups allow at least 1,414. Its combined proportion allows at most 1,411. In the 2015 journal table, 1,410 fits both. You can check the rounding yourself. The discrepancy in the preprint does not explain how it arose.

The [preprint](https://arxiv.org/pdf/1311.4787v1#page=4) and the [journal version](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0117972#pone-0117972-t001) belong beside that opening. The next screen should show the two intervals, a compatible control, an independent replay and the one malformed workbook entry. A publication-date correction in the underlying record should reach the article without requiring a change to the homepage component.

**Editorial workflow**

1. A named contributor drafts a short explanation of one accepted proposition. Bind factual sentences, comparisons and numbers to specific public fields or citations. Derive numbers from the edition. Require an explicit source for each number that is not computed there.
2. A scientific reader checks scope, exceptions, alternative explanations, licensing and the proposed title against that evidence. Any new inference returns to the desk as scientific work. The editor can decline a story or simplify it, but cannot turn an unresolved lead into a finding.
3. Present the strongest contrary evidence near the observation. Include null results, repairs, findings later explained and investigations where a suspected effect did not propagate. No rankings of authors, institutions or journals by raw alerts. Separate publication choice from the study denominator.
4. Publish accessible HTML, a stable citation, source and replay links and a machine-readable revision feed. Supply a plain-language précis for newsletters, journalists and educators. Link external summaries back to the maintained article. No automatic social posting or unsolicited correspondence.
5. Display dated material corrections with the affected statement, what changed, why and which conclusions survive. The current page, feeds and opt-in alerts need correction events as well as new stories. Keep public replies only with the required consent. Use [Atlas letter controls](../site/author-letters.mjs) and [recovery rules](operations.md#letters-to-authors). A switched-off sender stays off.

[ICMJE's correction guidance](https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/corrections-and-version-control.html) and [Audit Academia's reply route](https://auditacademia.org/corrections/) inform this design. [A randomised comparison of summaries](https://pmc.ncbi.nlm.nih.gov/articles/PMC6863540/) measured perceived understanding and tested comprehension separately. Its results for two papers cannot select the best Atlas interface. Run the same distinction here. Ask readers to identify the affected edition, name an unsupported inference and find a subsequent correction. Measure correct answers, overstatements and evidence-based challenges. Treat views and shares as distribution metrics only.

## What happens on the next publication?

### Freeze the evidence and keep the present separate

At the baseline, [everyFinding](../site/findings.mjs#L77-L83) reads the current catalogue and can fall back to a ledger. [claimRecord](../site/public.mjs#L129-L135) joins findings even for a historical selection. Together with the proof register this is a second reason not to archive a request URL as if it fixed all the inputs. A historic edition must use a pure resolver with an explicit set of references. It must never use a current fallback.

The proposed deterministic build uses capital letters for inputs that must be fixed for each edition.

```text
select one published COLLECTION and its own findings, links and graph
bind DECISIONS to a public release checkpoint and exact record revisions
bind PROOFS to the retained observations actually used, including environment
bind NOTICES to dated provider observations and explicit unavailable states
bind METHODS to run, extraction, comparison and rendering versions
validate source correspondence, roles, consent, public eligibility and limits
project in stable order, with numeric strings and explicit unknowns
write immutable payload and assets, then hash a manifest of their digests
verify from a second store before advertising this edition as current
advance current only if the expected previous pointer and inputs still match
```

The digest covers canonical content excluding its own identifier. Retain the exact bytes of the formats offered for citation, plus their content types and renderer revision. Use UTC observation times already recorded, not a new build time in the semantic key. Keep last successful poll and last material change separate. Deduplicate equivalent builds. Never embed the complete live feed or personal data in an edition. If a feed cannot be retained legally, publish only the eligible observation, scope and availability. If it cannot be pinned, omit it from historical claims and label the gap. A current safety banner or removal notice lives outside the historical payload.

Maintain a derived reverse index by source revision, decision, method, instruction version, software release and edition. Compute the affected set first. Follow supported scientific roles through [the connection graph](../site/connections.mjs). Separate discovered mentions, assessed dependence and proof of downstream effect. For bulk invalidation, page beyond the interactive traversal limit, deduplicate visited revisions and protect against cycles. Do not claim a complete traversal if work remains.

| Change | Current response | What persists |
| --- | --- | --- |
| New supplement bytes at the same address | Stop applying the previous assessment to them. Re-extract and compare. | Old digest, source locator, result and availability history. |
| New paper version or changed table header | Recheck grouping and correspondence even if numbers are unchanged. | Earlier claim, comparison and unresolved differences. |
| Amended or withdrawn report | Remove its current support, notify dependent views and open survival checks. Preserve alternative proofs and unaffected uses. | Earlier editions, refutation and who decided what. |
| New generator, model, instructions or checker | Use the recorded scope of the fault to identify affected work. Requalify and recheck. Retire weakened versions for new decisions. | Old receipts, versions, review basis and reason for reassessment. |
| Reply explains a plotting convention | Review the explanation. If upheld, revise the interpretation while retaining the observed numerical match. | The reproduction result and superseded interpretation separately. |
| Provider outage or permission withdrawal | Report stale or unavailable evidence, suspend affected conclusions where required, honour removal and privacy rules. | Last permissible observation and a reason for unavailable material. |
| Conflicting replay or bad release | Quarantine affected results, pause publication and serve the last verified edition with a warning. | Conflicting digests, corrective action and a new decision after investigation. |

**Operational controls.** The research operator owns source policies, quotas, temporary data and the private queue. Maintainers own schema and runner changes, cross-runtime fixtures and restoration. Referees own scientific judgments under the [review rules](specification.md#4-review). The mission editor owns the protocol and editorial selection. A maintainer on duty can pause a method independently of corpus updates, briefs, letters and the contribution service. Preserve the operator switches and review exceptions documented in [operations](operations.md). Follow [change governance](specification.md#12-who-decides-about-atlas) for code, instructions, rules and checker releases.

Expose per-method age of last successful scan, pending adjudications and oldest age, attempted and failed fetches, exclusions, review load, estimated missed cases, unresolved challenges, drift, recheck backlog and cost per independently upheld finding. Include counts of confirmations and legitimate explanations. Suppress small identifying cells and private benchmark details. Halt new promotion on a source hash conflict, an unexplained deterministic mismatch, a privacy incident or failure to propagate a material correction. A missed scheduled poll warrants a stale marker. Only a verified recovery clears it.

## Implementation and acceptance sequence

Each row is a separately reviewable change. The proposed gates are engineering decisions for review. No capacity or calendar commitment is implied.

| Order and accountable role | Deliverable | Exit test before expansion |
| --- | --- | --- |
| 1. Maintainer and scientific editor | Read-only inventory, typed evidence references, projection with explicit pins, historical and current separation. | Hold the collection constant while changing proof, findings and notice inputs one at a time. Historical bytes stay identical. Only the corresponding current entries change. |
| 2. Mission owner and referees | One pooled-count study with a fixed frame, separate extractions, changed-input controls, a holdout set and a cost ceiling. | A different researcher reconstructs the answer and denominator, rejects overlap and the wrong edition, and can report no qualifying cases. Inspect the false negatives. |
| 3. Research operator | Shadow scan on the fixed release, private work ledger, idempotent retries, staged retrieval and coverage accounting. | Killing a job after write but before acknowledgement gives the same accepted set as a clean run. The incremental plan agrees with full recomputation on the test frame. No automatic allegation is published. |
| 4. Publisher and reviewer | Project one accepted case and one resolved alternative to the graphic, study, brief, MCP and article. | A second eligible paper needs no renderer edit. An unreviewed report, a founding referee's own assistants and an independent confirmation remain distinguishable everywhere. |
| 5. Client maintainer and independent evaluator | Local bibliography tool and opt-in user study against existing lookup. | Evaluate real citation decisions and comprehension under the registered rule. Retain the cheaper existing route if the comparison is inconclusive. |
| 6. Recovery maintainer | Publish the reproducible edition package and exercise revision, takedown, rollback and clean-room reconstruction. | Restore without a live provider, preserve all eligible historical digests and demonstrate a separate inability to rerun an unavailable external input. Only then consider another detector family. |

### Concrete release tests

- Create a versioned fixture that goes from a lead to a confirmed observation, a challenged interpretation, an upheld reply and a corrected assessment. Capture the expected state of each surface **before** building the UI. Include a paper that reused the affected value and one that only cited it. Only the first gets a dependency review.
- Hold the public edition fixed while a new proof observation changes a current status. Change the source version while reusing the same local claim key. A current lookup must display the edition change or ask for disambiguation. A retracted paper with correct arithmetic must show both facts.
- Run the same evidence through the API, assistant and page. Compare with independent expected outcomes as well as with each other. Refuse swapped PDF roles, missing units, altered precision, missing controls, unsupported extrapolations, fixture-answer lookup and extra output. An output that cannot be parsed is an execution failure.
- Attempt a review with the originating session, two sealed reports with correlated evidence, disclosure of planted cases, publication of restricted bytes, and a release assembled across two catalogue heads. Test the rejection or explicit qualification required by policy. Private fixtures and author mail must never enter the outside copy.
- Add schema validation, canonical byte comparisons and dependency invalidation to the site and Python suites. Extend [the contribution rehearsal](../tests/rehearse.py) with disposable state, then [archive verification](../scripts/verify_archive.py), [portable replay](../atlas/rerun.py) and the [scheduled rebuild](../.github/workflows/rebuild.yml) with an edition whose evidence, comparator and historical output can be checked independently. Separate restore success from scientific replay success.
- For new collection object types, follow the documented order of [site, recovery job, exporter](operations.md#research-collections). Extend [outside copies](../scripts/outside_copy.py) and the [independent guide](outside-copy.md) before relying on them. Run old and new readers against compatible releases, compare in shadow mode and switch only a versioned pointer. On rollback stop the new publisher first. Keep a compatible reader for already published editions.

For deployment review, follow [CONTRIBUTING](../CONTRIBUTING.md). Update the specification if a rule changes and the service guide only when its stated operational status changes. This report contains no production implementation, population survey, trial on readers, private casebook execution or estimate of Atlas's pass ratio.

## Appendix A. Replay the curve comparison

This is a narrow independent calculation for a known workbook and transformation. The [finding](https://audit.science/finding/9407) supplied the hypothesis and locator. The [paper](https://doi.org/10.1038/s41467-019-14157-3) supplies the scientific context. Save the [original supplementary file](https://pmc-oa-opendata.s3.amazonaws.com/PMC6959317.1/41467_2019_14157_MOESM2_ESM.xlsx) locally as `atlas-catalyst.xlsx`. Use Python 3.12 with its standard library. This fixed-file check rejects replacement bytes before opening the archive. Run in a disposable folder. No source data is distributed with this report.

```python
from decimal import Decimal as D
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

p = Path("atlas-catalyst.xlsx")
expected = "004918f56f8f1da9ccd4a447cab7d2fc11135348c95690ead76c047e8a7f1805"
if sha256(p.read_bytes()).hexdigest() != expected:
    raise SystemExit("different source")
with ZipFile(p) as z:
    sheet = ET.fromstring(z.read("xl/workbook.xml")).find(".//{*}sheet[@name='Figure 5a']")
    rid = next(v for k, v in sheet.items() if k.endswith("}id"))
    rel = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    target = next(r.get("Target") for r in rel if r.get("Id") == rid)
    root = ET.fromstring(z.read("xl/" + target))
    v = {c.get("r"): D(c.findtext("{*}v")) for c in root.iterfind(".//{*}c")
         if c.get("r")[0] in "ABCD" and c.get("r")[1:].isdigit() and c.findtext("{*}v")}
if set(v) != {f"{col}{i}" for i in range(1, 411) for col in "ABCD"}:
    raise SystemExit("unexpected support")
a, b, c, d = [[v[f"{col}{i}"] for i in range(1, 411)] for col in "ABCD"]
dx = [abs(x - D(".10") - y) for x, y in zip(a, c)]
for shift, reference in [(0, [410, 313]), (1, [0, 0])]:
    dy = [abs(x / 5 - y) for x, y in zip(b, d[shift:] + d[:shift])]
    counts = [sum(x <= D("1e-12") and y <= D(t) for x, y in zip(dx, dy))
              for t in ["1e-5", "5e-6"]]
    print(shift, max(dx), max(dy), counts)
    if counts != reference:
        raise SystemExit("result differs from this report")
```

The code computes the counts before comparing them to this report. The checks on the final two lines are regression expectations for this workbook. The worksheet name is important because the workbook also contains a `Figure S5a`. The last position in the changed pairing uses the original first value. Maximum residuals can differ in their final places from a binary floating-point implementation.

## Appendix B. Audit trail and scope

The links throughout the report are the source references for the adjoining claims. External project descriptions are first-party accounts. Proposed routes, decision thresholds, examples of workload and rollout gates are design judgments. The following identify the specific observations used here so a later reader can detect changed inputs.

| Object and procedure | SHA-256 of retrieved bytes |
| --- | --- |
| [Blacklight CSV](https://blacklight.science/posts/papers-report-rng-data/data/seeded_in_paper.csv). Read as UTF-8 with a CSV parser, count records, distinct `paper_link` values and nonempty `note` fields, then read each note. | `5b4047ad63c903051d7467da4588004873b3ce424a8be634a8fa9a114dc52c7d` |
| [Nature workbook](https://static-content.springer.com/esm/art%3A10.1038%2Fs41586-021-03200-3/MediaObjects/41586_2021_3200_MOESM19_ESM.xlsx). Compare the numeric spreadsheet values by row with both columns in the [article](https://blacklight.science/posts/papers-report-rng-data/). | `ff8e18471343a02d3f23dff7f1588710b63ccf16b968131a5fb2317e1982ecb3` |
| [Preprint PDF](https://arxiv.org/pdf/1311.4787v1), page 4 | `d7d605090e14df40f04f5b528949e7ace3cd6d533702ba4ddf3ff6b54c7a2cdb` |
| [Journal PDF](https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0117972&type=printable), page 4 | `1f6ccfce076b6fe4d31e7c4a53779fa9f1b7a746d89cba9c33eb379a62f7fb72` |
| [Journal S1 workbook](https://doi.org/10.1371/journal.pone.0117972.s001) | `a6281b8913277636abdbf127f665108adaa97ae1a1d10a7ec635aeeed7fdb360` |
| [Atlas manifest](https://archive.atlas.xeroth.ai/collections/aether/19546c8f7e9041c8a9864865da59da27640114412f26a5a54484edcd7e463cbb.gz). Hash compressed bytes before decoding. Select `groups` with `family` equal to `Papers`, sum lengths of `parts` and count presence of the two named fields. | `19546c8f7e9041c8a9864865da59da27640114412f26a5a54484edcd7e463cbb` |

For the independent pooled example, extract the two page-four tables with `pdftotext -layout` (25.03.0), ignoring the theoretical column. Read the S1 cells with `xlrd` 2.0.2, count first significant digits of absolute nonblank numbers and cross-check the adjacent stored digits. Divide integer counts by actual group sizes using exact fractions. A measured cell agrees if its absolute difference from the printed proportion is at most half a unit in its last decimal place. Under that rule the journal matched 54 of 54 empirical cells and the preprint 53 of 54. The exception was digit 3 in the last subgroup, 714 of 5,671 versus 0.127. This tests consistency with that deposit. It cannot establish how the observations were collected.

The [Atlas research paper on model failures](llm-scientific-reasoning.md) and the [white paper's proposed evaluation](white-paper.md#11-how-to-tell-whether-atlas-works) explain why this report puts independent evidence, adverse examples and error propagation ahead of raw output totals. The decisive demonstration is a new case that was not selected while designing the feature, followed by a material correction that reaches every dependent view and leaves the original assessment reproducible.
