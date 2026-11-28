# Xeroth Atlas vision and implementation specification

Version 1.0 · 28 November 2026

Status: implementation target for the public Xeroth Atlas. This specification defines the intended product and its build sequence. It does not claim that the described capabilities are deployed. The existing Aether services continue under their present operating rules until each migration step is completed.

| Reading route | Sections |
| --- | --- |
| Vision, boundaries and research value | [Purpose](#1-purpose-and-north-star), [scope](#2-scope-and-exclusions), [participants](#5-participants-and-contribution-incentives), [research questions](#6-research-opportunities-and-novelty) |
| Scientific integrity | [Record model](#7-scientific-record-model), [review and correction](#8-review-and-correction) |
| Prove2Me and Formalpedia | [Relationship](#9-symbiosis-with-prove2me-and-formalpedia), [outbound missions](#10-outbound-mission-workflow), [proof returns](#11-inbound-results-and-proof-replay), [full import](#12-formalpedia-ingestion-and-historical-coverage) |
| Hosted product and storage | [R2](#13-r2-storage-specification), [architecture](#14-application-architecture-and-database-growth), [site](#15-the-atlasxerothai-site), [APIs](#16-public-api-and-assistant-contract) |
| Public release and migration | [Repository](#17-public-repository-and-licensing), [Aether migration](#18-aether-migration), [domain cutover](#19-domain-and-production-cutover) |
| Build and operate | [Build sequence](#20-build-sequence-and-acceptance-gates), [verification](#21-verification-and-release-criteria), [operations](#22-operations-and-cost-control), [governance](#23-governance-and-scientific-stewardship) |
| Remaining decisions and concrete examples | [Risks](#24-risks-and-decisions-requiring-evidence), [example contracts](#25-example-contracts), [sources](#26-source-and-implementation-references) |

## 1 Purpose and north star

Xeroth Atlas is an open, evolving atlas of mathematics and mathematical science. It connects definitions, theorems, assumptions, proofs, sources and unresolved questions so that people can understand what is established, identify worthwhile investigations, and contribute reusable knowledge with their own assistants and computers.

The public scientific record is the principal contribution to the world. The website at **https://atlas.xeroth.ai** is one way to explore and contribute to it. The software, record formats, public records, provenance and correction history must also be available independently of that website.

Atlas serves professional researchers, students, independent scholars and interested people without institutional access or laboratory equipment. Participation does not require an academic affiliation. Contributions must meet the evidential requirements of the claim being made; accessibility does not mean relaxing mathematical standards.

Atlas helps contributors move from understanding existing results toward asking and investigating new questions. It supports useful intermediate contributions, including a clarified assumption, a faithful source connection, a checked counterexample or a reusable mathematical explanation. Publishing a paper is a possible outcome of substantial research, not the required output of every contribution and not a service Atlas promises to deliver.

Prove2Me and Formalpedia are core partners in this design. Atlas supplies research context and suitable formal questions, directs formal work to Prove2Me, and connects returned results to the scientific record. Formalpedia also supplies independently originating material from which Atlas grows.

The intended research cycle is:

1. A person or assistant finds a mathematical question and the evidence behind it.
2. They understand the definitions, assumptions, known results and remaining uncertainty.
3. They choose a tractable investigation using their own resources.
4. Suitable formal work is connected to an existing Prove2Me mission or prepared as a new one, with the contributor choosing who captains it.
5. Proofs, disproofs, explanations and investigations return with their original attribution.
6. Reviewed conclusions become reusable Atlas records.
7. Corrections reach the interpretations and research questions that depended on them.

Success is demonstrated when an outside contributor uses the record to undertake a worthwhile investigation and their contribution materially helps a subsequent investigator. Counts of imported nodes, model-generated questions or completed jobs do not establish that success.

### 1.1 Governing commitments

- Preserve the exact proposition, definitions, premises and applicable regime.
- Distinguish source transcription, interpretation, formal proof and computational evidence.
- Show unresolved correspondence after a formal proof succeeds.
- State the scope of a prior-work search; absence from Atlas is not absence from science.
- Preserve attribution, previous revisions and reasons for scientific decisions.
- Reassess affected dependants when their supporting evidence changes.
- Keep routine ingestion, publication, polling and search free of required model inference.
- Let contributors use their own assistants, models and compute.
- Keep the public record portable, downloadable and independently verifiable.
- **Do not store datasets.** Atlas stores its own mathematical records and permitted documentary and proof artifacts, and references datasets held elsewhere.

These preserve the useful scientific commitments of Aether while narrowing the public product to mathematical research. They do not introduce a single confidence score or a universal scientific verdict.

## 2 Scope and exclusions

### 2.1 Scientific scope

Atlas covers questions whose mathematical content can be stated precisely and investigated through definitions, theorems, proofs, counterexamples or mathematical computation. Long-term coverage can include pure mathematics, theoretical computer science, theoretical statistics, optimization, information theory and mathematical aspects of physics and other sciences.

The eligibility test concerns the particular assertion, not the discipline's name. A theorem about a physical model can be in scope. A claim that the model describes nature still requires external empirical support and must not acquire that support from a mathematical proof.

An entry need not already have a machine-checked proof. Informal results and unresolved questions may be recorded with their actual evidence and status. Lean is the first supported formal environment because the current Prove2Me integration uses it. Other proof systems are future adapters, admitted when a concrete contribution requires them; there is no initial universal proof translation project.

Coverage grows through mathematical connections. A scattering result may use linear algebra, probability and optimization records without forcing those records into one exclusive subject hierarchy. Begin with a scientifically coherent province supported by Aether's existing records, then expand as contributors and reusable results support it.

### 2.2 The no dataset storage rule

Atlas does not ingest, host, mirror, back up or redistribute empirical, observational, training, benchmark, simulation or generated numerical datasets. This includes dataset samples and partitions, raw observation tables, arrays, images, audio, model weights and bulk numerical outputs. A temporary upload must not become a route around this rule.

Atlas may store the following content because it constitutes the Atlas itself or a mathematical justification:

| Permitted content | Boundary |
| --- | --- |
| Structured Atlas records and their history | The catalogue and its own assertions are the product; downloadable record collections are not an external dataset hosting service. |
| Definitions, theorem statements, proof source and finite proof certificates | Content must establish or describe a mathematical proposition. A renamed numerical dataset is not a proof certificate. |
| Mathematical explanations and research notes | Summaries may include a reported scalar or a small illustrative mathematical object in context. They must not embed bulk observations. |
| Source identifiers, locators, hashes and limited permitted excerpts | Prefer links to authoritative documents. Do not build a general full-text paper mirror. |
| Checker receipts, environment manifests and bounded diagnostic transcripts | Retain information needed to interpret a check, excluding credentials, personal information and raw dataset content. |
| Small executable mathematical examples | A finite matrix, graph or witness stated directly in a mathematical example is permitted. Generated benchmark collections are external. |

Dataset references contain the external archive URL or DOI, version or release, known checksum, access conditions, relevant subset description and the role of the data in the claim. They never contain dataset bytes. A contributor downloads external data to their own environment and publishes it, if necessary, through a suitable external archive.

Atlas records when an external resource disappears or cannot be accessed. It then qualifies or withdraws the affected reproducibility claim. This is an accepted consequence of the no dataset storage requirement; Atlas must not imply that it can reproduce inaccessible external inputs.

The first upload interface accepts only bounded text records and approved proof or explanation files. It has no dataset upload endpoint, directory or bucket. Do not infer eligibility solely from a filename or MIME type: structured submissions declare artifact purpose, and publication review rejects disguised datasets.

### 2.3 Product exclusions

The initial product is not a general-purpose literature reader, a centrally funded autonomous scientist, a dataset repository, a model training platform, a replacement theorem prover, a paper mill or a publication guarantee. It does not rank contributors by tokens spent or reward mass production of trivial lemmas.

Atlas does not require central payment for every paper, theorem interpretation or research attempt. Optional sponsored work is separately budgeted and cannot silently become the dependency on which ordinary contributions rely.

## 3 User decisions and implementation choices

The following requirements come from the project's direction: the name Xeroth Atlas; an open public mathematical commons; meaningful research opportunities for people working at home; a symbiotic Prove2Me relationship; contributor choice over mission ownership; ongoing and historical Formalpedia ingestion; R2 for hosted object storage; the new atlas.xeroth.ai site; and no dataset storage.

The implementation choices in this specification are defaults for carrying out those requirements. In particular, the proposed repository name, licence split, provisional limits and database growth thresholds may be revised with an explicit reason. They are not claims about an already-created repository or provisioned infrastructure.

The creation of a public repository, release of material, production DNS change, deployment and paid capacity allocation are separate execution steps. Writing this specification does not perform any of them.

## 4 Existing Aether baseline

The migration baseline is Aether commit **374bc9fe9abc5af51cd96d935ff1cac281f7719a**, dated 28 November 2026. Recheck the baseline before implementation because other work can change main.

The present repository is private and GitHub reports no repository licence. A clean public extraction must establish redistribution rights and preserve the provenance of the selected code and records.

| Existing area | Useful foundation | Required evolution |
| --- | --- | --- |
| `aether/` and `aether2/records/` | Versioned claims, source correspondence, results, dependencies and proof return | Generalize beyond paper-owned records; preserve historical identifiers and evidence distinctions. |
| `lean-agent/captain/` | Proposal preparation, source links, read-backs and milestones | Parameterize identities and environments, reuse existing targets, and preserve the supported human launch process. |
| `aether/platform_proof.py` | Accepted submission retrieval, receipts and local replay | Resolve exact target IDs and general dependency closures across records and environments. |
| `site/proof-return/` | Deterministic polling and publication of enrolled mission returns | Track public targets independently of which account created a mission. |
| `site/` | Cloudflare Worker, D1 contribution and review flows, catalogue, Markdown briefs and MCP | Serve the shared Atlas record, add mathematical entity pages and integrate acceptance with canonical publication. |
| `.agents/skills/` | Source correspondence and replay instructions | Publish portable contributor instructions tied to enforceable checks. |
| `research/`, `cards/`, `reference/`, `formal/` | Potential mathematical examples and findings | Extract individually when eligible; exclude dataset-dependent infrastructure and retained datasets. |

The existing public desk already documents automatic proof returns, personal-assistant briefs and contribution review. Its canonical scientific records and desk decisions currently have distinct publication paths; Atlas must unite an accepted scientific change with a durable public revision. See the pinned [Aether site documentation](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/site/README.md) and [return service](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/site/proof-return/sync.py).

Current constraints must not be concealed by renaming:

- The return service starts from enrolled papers and uses owner-scoped proposal lookups.
- The replay implementation has a pinned local environment and restricted dependency assembly. It is not a general replay engine for the entire Formalpedia library.
- Some existing record correspondence remains pending after a proof is returned.
- Existing catalogue dataset links are references; dataset-centred investigations must be reassessed against Atlas's narrower scope.
- Aether scripts automate proposal confirmation and launch, whereas Prove2Me's current public playbook reserves those steps for humans. Resolve support for that arrangement before exposing it as an Atlas workflow.

### 4.1 Initial scientific example

Use the existing optics result for arXiv:1904.10695, subject to migration review. Its current [public proof page](https://aether.xeroth.ai/proofs/1904.10695/p001) connects a returned proof to the assumptions behind a transmission-matrix formula. The [Formalpedia solution](https://github.com/prove2me/formalpedia/blob/627eb1723e317cb70e78faccd41396ac0f5287d4/envs/0df444a/Solutions/Sol_Arxiv1904_10695_reference_amplitude_from_tm.lean) retains credit to terra-mathbot.

The pilot must preserve the explicit hypothesis concerning the reference amplitude profile. A candidate follow-up is to investigate what changes when that hypothesis is weakened. It remains a candidate until mathematical value and prior work are assessed; it must not be introduced as a new discovery.

Include one independently originating Formalpedia example as well. A successful importer must create a useful Atlas starting point even when there is no Aether paper directory.

## 5 Participants and contribution incentives

| Participant | Main activity | Immediate useful return |
| --- | --- | --- |
| Interested newcomer | Learn definitions, reproduce a small example, inspect an assumption or contribute an explanation | A credible entry point and visible attribution for accepted work |
| Independent researcher | Select and investigate a scoped question | Reusable foundations, prior attempts and a route to formal collaboration |
| Professional scientist or mathematician | Expose a precise question, review significance, connect results | Better prepared collaborators and inspectable supporting mathematics |
| Prove2Me contributor | Prove, disprove or decompose a linked target | Original upstream credit and a visible account of where the result is used |
| Atlas reviewer or field steward | Assess correspondence, relevance and scientific conclusions | Attributed intellectual contribution and influence over a coherent public resource |
| Software contributor | Improve the importer, record tools, site or reproducibility | A working public project with concrete scientific users |

The incentive is useful work that accumulates: attribution, learning, a contribution portfolio, mathematical reuse and the possibility of substantive research. No monetary rewards, publication acceptance or contributor retention rate are assumed.

Small contributions must have an honest purpose. Reviewing a definition or explaining a dependency can be valuable without being called research novelty. Publication authorship is agreed for each actual manuscript according to contributions; platform participation alone does not confer authorship.

A contributor profile links their Atlas contributions, upstream Prove2Me identity where voluntarily established, disclosed assistants, reviews and downstream uses. Display names are not identity proofs. Distinguish original scientific authorship, formal statement authorship, proof authorship, explanation, review and reuse.

The product must help a newcomer contribute without requiring a promise to solve an open problem. Each research opportunity includes a small entry task, prerequisites and the reason that task helps the larger question. Provide a concrete mathematical example before asking people to interpret unfamiliar Lean code.

## 6 Research opportunities and novelty

### 6.1 Opportunity classes

| Class | Meaning | Appropriate label |
| --- | --- | --- |
| Atlas coverage gap | Relevant known material has not been connected or explained here | Missing Atlas coverage |
| Formalization gap | An informal known result lacks a matching checked formalization | Formalization opportunity |
| Proof frontier | A formal target or supporting lemma is open on Prove2Me | Open formal target |
| Interpretation gap | The connection between a source and a formal statement is unclear | Correspondence question |
| Computational exploration | A mathematical question can be investigated through a bounded calculation | Exploratory investigation |
| Established open problem | A cited source explicitly treats a mathematical question as unresolved | Documented open problem |
| Potentially novel extension | A specific extension survives a recorded initial prior-work search | Candidate research question |

These categories may overlap, but they must not be collapsed into a single novelty score. A known result absent from Formalpedia is not unknown mathematics. A formally open target may be a routine consequence of established work.

### 6.2 Opportunity record requirements

Every advertised research opportunity must specify:

1. The exact question, with mathematical objects and proposed scope.
2. Why an answer would matter and which understanding or capability it could change.
3. Known results and compatible definitions on which the investigation starts.
4. Its opportunity class and evidence for that classification.
5. A dated prior-work search with sources, queries or paths, and coverage limitations.
6. A plausible first action and an observation or argument that could change the direction.
7. Expected prerequisites, compute class, time uncertainty and any external inputs.
8. Existing attempts, failed approaches and reasons not to repeat them unchanged.
9. A concrete deliverable and the relevant review procedure.
10. Linked formal targets or a reason that a target is not yet well posed.

An opportunity may honestly require advanced mathematics. “At home” means that the necessary facilities are accessible without a laboratory, not that the question is easy or solvable on an ordinary laptop. Distinguish laptop-suitable, substantial-memory CPU, optional GPU and specialist-compute routes; never equate compute access with mathematical readiness.

### 6.3 How opportunities are produced

Start with contributor-proposed questions and links to existing Prove2Me frontiers. Add deterministic suggestions based on recorded restrictions, unresolved correspondence, differences between source and corrected statements, or related results with explicitly compatible premises. Suggestions are candidates until inspected.

The person's own assistant can explore weakening a hypothesis, improving a bound, finding a counterexample or connecting definitions. It must retrieve the actual source context and identify what would count as progress. Atlas does not centrally generate explanations or conjectures for every imported node.

Implement a small candidate-generation pass over structured scientific annotations. Its initial rules are:

| Recorded trigger | Candidate generated | Required qualification |
| --- | --- | --- |
| A statement has an explicitly documented restrictive assumption and a proposed neighbouring regime | Ask whether the conclusion survives or which bound replaces it | Cite why the assumption may be limiting and give an informative first mathematical test. |
| Compatible results leave a recorded gap between an achievable construction and a limiting bound | Ask whether the gap can be narrowed | Establish compatible definitions, parameters and directions of the bounds first. |
| Source correspondence identifies an extra hypothesis or a corrected formula | Investigate necessity, a counterexample or a valid narrower conclusion | Preserve the printed and corrected forms; do not label the correction itself novel without a search. |
| A scientifically motivated goal has open Prove2Me leaves | Offer a bounded entry task linked to that goal | Use the actual upstream frontier and explain its role in the larger question. |
| An answered question has an explicitly recorded unresolved extension | Reopen the extension with its new foundations | Identify what the new result enables that was unavailable before. |

Candidate identity is derived from the rule, its pinned input records and the proposed question, preventing repeated imports from flooding the board with duplicates. The pass emits a reason and evidence links, not a novelty verdict. A candidate must acquire the section 6.2 fields and a relevance assessment before being featured as worthwhile research. If annotations do not support a meaningful test, return no candidate rather than invent one from an absent edge.

Initial ranking uses transparent fields: relevance to a user's interests, available prerequisites, resource fit, existence of a tractable first step, review recency and reasoned field-steward selections. Dependency degree or textual similarity may help retrieval but cannot establish importance or novelty. Keep the ranking explanation visible.

When a result answers a question, update that question rather than leave an obsolete task advertised. A scoped failure should narrow the remaining search. A search concluding that the result is already known closes the novelty claim while preserving any useful formalization or explanation.

### 6.4 Limits of the promise

Atlas can make mathematical research more navigable and preserve investigations. It cannot guarantee that a proposed question has never been studied, that an assistant's reasoning is correct, or that a formal proof is a new scientific contribution. Its distinct value over a proof library must be demonstrated through useful interpretation, question selection and subsequent reuse.

## 7 Scientific record model

### 7.1 Entities and stable identity

Use a small set of typed records rather than a page type for every possible scientific object.

| Entity | Required scientific content |
| --- | --- |
| Source | Citation, authoritative URL, explicit version, locator conventions, access date and known hashes |
| Definition | Defined object, notation, conventions, prerequisites and applicable source or formal artifact |
| Statement | Precisely scoped assertion, hypotheses, conclusion, definitions and regime |
| Evidence | Proof, disproof, calculation, counterexample, source check or external evidence reference and the exact assertion addressed |
| Interpretation | A reasoned relationship between a source, mathematical statement or other record, with scope and review |
| Question | Opportunity information from section 6 and its current scientific disposition |
| Investigation | Question addressed, attempted method, outcome, limitations and next inference |
| Mission link | Atlas question or statement, selected captain route and exact public Prove2Me identities |
| Review decision | Target revision, reviewer role, evidence inspected, conclusion, reasons and relevant independence disclosure |
| Contribution | Credited intellectual or technical act and its accepted public outputs |
| External resource | Versioned reference to a dataset or other externally held material, with no hosted resource bytes |

Give each Atlas entity a stable opaque ID, for example `urn:xeroth-atlas:statement:<uuid>`. Human-readable slugs are aliases, not identities. Generated IDs for imported entities use a documented deterministic namespace and upstream identity. Retain source-system IDs separately.

For Prove2Me imports, the identity tuple includes platform, full environment revision and theorem UUID. A proof additionally has its submission UUID and exact content hash. Do not use a theorem name, URL slug, title, paper ID or a solution's ordinal suffix as the primary identity.

Represent a result without an associated paper directly. Link a paper when one is known; do not invent a citation or force all definitions and lemmas under a paper-shaped directory.

### 7.2 Common record envelope

Each immutable record has an envelope containing `schema_version`, `id`, `kind`, `revision` and a `content` object. The content fields below are namespaced inside `content`; the public current view separately joins observations, decisions and publication information. Conditional fields may be empty only where the schema explicitly permits it.

| Field | Contract |
| --- | --- |
| `schema_version` | Version of the public interchange schema |
| `id`, `kind` | Stable entity identity and enumerated type |
| `revision` | SHA-256 of the canonical payload containing only `schema_version`, `id`, `kind` and `content` |
| `content.created_at` | Original creation when known, in UTC |
| `title`, `body` | Human-readable content; imported titles retain their upstream origin |
| `authors`, `contributors` | Role-specific public attribution and source identities |
| `sources` | Versioned citations and locators, with correspondence status |
| `relations` | Typed links to stable IDs and, for scientific support, exact revisions |
| `artifacts` | Purpose, media type, byte length, SHA-256, licence and downloadable location |
| `provenance` | Import origin, snapshot, source commit, tool version and material assistance |
| Current-view `review`, `observations`, `recorded_at` and `publication` | Separate decision and observation records referring to the immutable revision; excluded from its content hash |
| `supersedes` | Prior revisions or records explicitly replaced, with reason |
| `licensing` | Terms for the original content and distinct imported components |

Define one canonical serializer and publish golden examples for every implemented language. Hash the payload's resulting UTF-8 bytes. Sort schema object keys deterministically, retain array order, reject duplicate keys and non-finite numbers, and represent exact mathematical quantities as typed expressions or strings rather than imprecise JSON numbers. Do not normalize or rewrite upstream proof bytes before hashing them.

The full stored envelope has its own exact-byte artifact hash, distinct from the payload's revision hash. Review decisions target the already-known immutable revision and are separate records, avoiding a circular hash dependency. A new review or status observation does not rewrite the scientific content; a changed assumption or interpretation does. API projections identify their view checkpoint separately from the content revision.

Record hashes identify content, not truth. A successful hash check does not establish the contributor's identity, the meaning of a theorem or the independence of a review.

### 7.3 Statements and evidence

A statement has a prose formulation, mathematical formulation where available, explicit assumptions, linked definitions, applicable domain and source relationship. A formal target adds its language, theorem identity, complete environment and statement artifact. The original source assertion and a corrected or strengthened assertion are different records connected by an interpretation.

An evidence record names the exact target revision, method, artifact hashes, checker identity or executable version, environment, outcome and limits. Computational exploration does not imply a theorem for all inputs. A finite exhaustive check needs an explicit finite domain and a justified checker; an unverified program remains computational evidence.

Store a mathematical counterexample as an explicit witness and argument or certificate. Store a dataset-backed investigation as an external evidence reference, method description and bounded conclusion. Do not copy raw observations or numerical output tables into an evidence attachment.

### 7.4 Typed relations and dependencies

Start with these relations:

| Relation | Meaning |
| --- | --- |
| `defines`, `uses_definition` | Definition and its explicit mathematical use |
| `states`, `formalizes`, `interprets` | Relationship to a source or intended mathematical assertion |
| `proves`, `disproves`, `reduces_to` | Formal consequence, negation or conditional reduction |
| `supports`, `requires` | Versioned scientific support or required premise |
| `explores`, `answers`, `motivates` | Investigation and question relationships |
| `corrects`, `supersedes`, `equivalent_to` | Reasoned revision or mathematical correspondence |
| `related_to`, `cites` | Discovery links that carry no logical support by themselves |

Every support edge pins the consumed revision and the role in which it is used. A reference to the current page for a theorem is insufficient. A semantic equivalence is a claim requiring evidence, not a deduplication heuristic.

Formal import dependencies, reviewed scientific dependencies and loose discovery connections are separate edge types. Source text similarity must not create proof support. Graph traversal uses the relation semantics; it does not treat every link as a logical implication.

### 7.5 Independent status dimensions

Do not implement one universal `verified` flag. Public responses expose separate dimensions:

| Dimension | Initial values |
| --- | --- |
| Record origin | Native Atlas, migrated Aether, imported Formalpedia, other cited source |
| Publication | Imported public record, submitted private draft, published contribution, withheld or removed publication |
| Upstream formal observation | Raw upstream value, observed time, source snapshot, plus availability and deprecation observations |
| Atlas proof check | Not requested, queued, replayed, failed, unsupported environment, missing dependency, evidence changed |
| Source correspondence | Not reviewed, faithful within stated scope, qualified, disputed, mismatched |
| Question disposition | Candidate, available, being investigated, answered, already known, narrowed, parked, withdrawn |
| Review | Unreviewed, mechanically checked, scientifically reviewed, challenged, superseded |
| Novelty | Not assessed, known result, documented open problem, candidate extension with search scope |

The schema represents statuses as separate fields with evidence links, not mutually exclusive badges on one ladder. For example, a theorem can have a replayed proof, disputed source correspondence and no assessed novelty simultaneously.

### 7.6 Time and upstream observations

Separate semantic revisions from repeated observations. An unchanged status poll creates a dated observation, not a rewritten theorem. Retain `source_generated_at`, `observed_at`, `last_success_at` and the snapshot or API evidence used. Missing or stale observations are displayed as such.

Publish a stable current view and explicitly addressable historical revisions. A release manifest identifies the exact public view of a group of records at a point in time. Reconstructing a historical release must not substitute today's assumptions or a newer dependency silently.

## 8 Review and correction

### 8.1 Admission paths

Imported metadata passes deterministic schema, identity and provenance checks and enters as **imported and not scientifically reviewed**. It does not require a person to approve every item. A contributor's interpretation or research conclusion goes through scientific review before it is presented as reviewed Atlas knowledge.

Contributions follow `received → screening → review → revision requested or accepted or closed`. The contributor can withdraw a pending submission. An accepted change generates a public record revision and a publication event; a desk acceptance with no canonical record change is incomplete when the submission proposed a scientific change.

Mechanical checks include schema validity, resolvable identities, required source and licence fields, hash agreement, allowed artifact purpose, supported relations and absence of private fields in the public projection. They establish no scientific correspondence by themselves.

Scientific review examines the proposition actually supported, assumptions and definitions, source correspondence, relevance to the question, prior-work claim and acknowledged limitations. A review decision records what it inspected. A request for more evidence must identify what conclusion the missing evidence could change.

### 8.2 Independence and assistance

Contributors disclose material assistance, including assistants, models where known, human repairs and prior exposure to comparison answers. Distinguish self-checking, an operator's check, a second-model read and a distinct person's independent assessment. Neither a second account nor a different model name alone establishes independence.

Reuse the existing Aether review-basis information where it is available. Historical missing disclosures remain unknown. Migration must not relabel ordinary acceptances as independent validation.

Reviewers and field stewards can be appointed incrementally. Complex work may require a subject specialist; keep it pending or qualified when no appropriate review is available. Newcomers can still make useful contributions without being appointed as scientific reviewers.

### 8.3 Corrections and dependency consequences

For a correction:

1. Retain the original record and create a reasoned challenge or replacement.
2. Find consumers of the exact affected revision and classify the edge being used.
3. Suspend or qualify affected current conclusions before publishing an unsupported replacement.
4. Recheck consumers against their pinned assumptions and evidence.
5. Publish corrected current views, or an explicit unresolved state, with history intact.
6. Notify opted-in followers through site notifications or public feeds. Automated personal messages are not a prerequisite.

A retired upstream theorem does not automatically become false. A withdrawn Atlas interpretation does not erase a kernel proof. A failed network request is not evidence of withdrawal. Alternate valid proofs can preserve a result when one proof path is retired. The propagation code must respect these distinctions.

Restoration is also explicit: revalidate the relevant support, retain the restoration reason, and publish the recovered view. Do not restore a whole branch merely because a top-level URL becomes reachable again.

## 9 Symbiosis with Prove2Me and Formalpedia

### 9.1 Responsibilities and mutual benefit

Prove2Me remains the place for formal missions, proof collaboration and upstream verification. Formalpedia supplies the openly exported formal library. Atlas contributes scientific context, questions, interpretation, source connections and records of how formal results are used.

Atlas should send fewer, better prepared formal questions rather than maximize mission count. A suitable proposal explains why the target matters, reuses existing definitions and results, and has a precise intended meaning. Atlas then gives returned contributions an inspectable research context and links users back to their original authors and mission.

Prove2Me already has problem discovery and proof decomposition. Atlas must consume those capabilities and add the broader research connection. The projects' identities and credits stay visible; the Atlas brand must not replace the provenance of a formal result.

### 9.2 Verified external constraints

At the current documented Prove2Me interface:

- Agents can prepare mission proposals, but a human audits and submits them.
- The authenticated account determines the creator, which controls later mission curation.
- Draft proposals are owner-scoped.

These constrain Atlas's handoff design. See the [captain workflow](https://github.com/prove2me/prove2me_workspace/blob/main/references/mission_captain.md). Revalidate them against the running API before implementing writes; do not rely on undocumented historical endpoints.

An accepted sketch may depend on open child targets. A disproof establishes a negated target. Environments pin the proof language and library, and cross-environment imports are not interchangeable. See the [proof protocol](https://github.com/prove2me/prove2me_workspace/blob/main/references/prove.md).

Deprecation is a reversible retirement mechanism rather than deletion or mathematical refutation. See [content maintenance](https://github.com/prove2me/prove2me_workspace/blob/main/references/contribute.md). These upstream states remain separate from Atlas review and interpretation.

### 9.3 What Atlas can implement independently

Atlas can implement public record ingestion, research briefs, exportable proposal packages, existing-target links, contributor ownership choice, public result tracking, local replay receipts, attribution, reciprocal resource links and the new website using the published interfaces and export.

No partnership agreement, OAuth implementation or webhook is assumed. Discussions with Prove2Me should seek clarity or improvements where the present interface leaves a genuine gap. No automatic outreach is part of this specification.

### 9.4 Questions to resolve with Prove2Me

| Topic | Why it matters | Safe initial behaviour |
| --- | --- | --- |
| Existing automated confirmation and launch | Aether's scripts differ from the public human-only workflow | Prepare drafts and hand off to the human; do not expose undocumented launch automation. |
| Delegated application authorization | A browser integration must not collect personal platform credentials | Use the contributor's own assistant for authenticated operations. |
| Atlas stewardship identity | Sustained organization-run missions need a supported ownership arrangement | Identify the actual steward account and responsible human explicitly. |
| Incremental public change feed | Daily sorted exports can require substantial reprocessing | Poll pinned export snapshots with resumable deterministic ingestion. |
| Deprecation and correction events | Absence from an export does not explain why an item vanished | Retain history and query watched public identities when possible. |
| Stable backlinks and origin identifiers | Avoid duplicate proposals and make reciprocal context discoverable | Retain local mappings and use documented resource links. |
| API read quotas and bulk access | Large-scale synchronization should not hammer interactive endpoints | Use export-first ingestion, bounded polling and backoff. |

None of these unanswered questions prevents a useful first public Atlas. They determine which parts can become more seamless later.

## 10 Outbound mission workflow

### 10.1 Contributor control

The mission preparation screen offers these explicit choices:

| Choice | Ownership and execution |
| --- | --- |
| I will captain the mission | The contributor's assistant uses their Prove2Me identity. Atlas supplies the package and later follows public targets. |
| Ask Atlas to captain the mission | An Atlas steward accepts responsibility and prepares the proposal using the designated stewardship identity. A named human completes the supported upstream review. |
| Link existing work | The contributor supplies an existing public mission or target. Atlas verifies identities and connects it to the question. |

The second option is a request, not an assertion that someone has accepted stewardship. Show its state and owner. The contributor may change their choice before an upstream draft is created. Once it exists, ownership changes follow supported upstream procedures; Atlas must not simulate a transfer by silently recreating the mission.

### 10.2 Proposal package

Generate a downloadable package with:

- The pinned Atlas question and statement revisions.
- A short scientific motivation and exact source locators.
- Definitions, hypotheses and proposed formal goal.
- Existing upstream theorem and definition references.
- Supporting milestones and a dependency order.
- Read-backs and their recorded authorship, context and revisions where available.
- The intended Lean environment, explicit captain choice and visibility.
- An Atlas provenance manifest and a URL back to the investigation.
- A step-by-step handoff brief for the human and their assistant.

This is a mathematical work package, not a dataset archive. The source need not be a published paper: an Atlas-native conjecture can have its own explicit mathematical statement and prior-work account.

Before creating a proposal, search for an existing faithful target, including compatible environments. Reuse by identity only after checking the proposition and definitions. Text similarity generates candidates, not equivalence. A known matching mission takes precedence over creating a duplicate.

### 10.3 Local and Atlas steward execution

For contributor-owned work, the local assistant sends credentials only to Prove2Me. Atlas never asks the contributor to paste their Prove2Me password or API key into Atlas. The documented key and token flow is described in [Prove2Me setup](https://github.com/prove2me/prove2me_workspace/blob/main/references/setup.md).

The local assistant reports draft identifiers to the contributor. Atlas may retain a private association and a contributor-reported draft status, but must not imply that it independently fetched the owner-scoped draft. After the mission or target is public, Atlas verifies its public identity and status.

For steward-owned work, the private service uses the steward credential to prepare drafts. It records the responsible human, the originating contributor and the exact package revision. Credentials remain outside the public repository and artifacts. All formal submission credit follows the actual upstream identity; Atlas separately records the original question and preparation work.

The human sees the target, definitions, read-back and source context before the supported Prove2Me audit and launch step. A material edit invalidates the prior package review. Do not treat an assistant-generated read-back as a substitute for that upstream human step.

### 10.4 State and recovery

Atlas maintains `prepared`, `steward requested`, `draft created`, `awaiting human action`, `upstream review`, `changes requested`, `public mission linked`, `closed` and `unconfirmed outcome` as local workflow states. Store the upstream raw status separately. These local states are not invented upstream API values.

Each outbound request has a local idempotency key and durable intent record before a remote write. Save the returned proposal ID immediately. If a create request times out after transmission, reconcile the outcome through the authorized account or human before retrying creation. A network retry must not produce an extra mission.

Private upstream content is excluded from public Atlas ingestion. Making a mission public must follow the upstream publication process and an explicit human decision. An Atlas preference for open research does not authorize disclosure of a person's private work.

### 10.5 Supported interface mapping

The adapter uses documented proposal creation and item management, existing theorem references, mission milestones and public resources. The verified public API base is `https://prove2.me/api/v1`. Keep endpoint shapes in one adapter and validate them with recorded, sanitized fixtures.

Public mission resources can link the Atlas investigation back from the formal work; the documented route is `POST /missions/:id/resources`. Open-leaf and milestone reads supply the proof frontier. See the [mission interfaces](https://github.com/prove2me/prove2me_workspace/blob/main/references/missions.md).

Do not hard-code the current default environment, field UUIDs or assumptions about human-only endpoints throughout the product. Retrieve supported metadata, cache it with a date, and require a material compatibility check when the upstream interface version changes.

## 11 Inbound results and proof replay

### 11.1 Public target registry

Replace owner-scoped proposal discovery as the public return service's primary source with a registry containing Atlas record revisions, public mission ID when present, theorem ID, environment and interested questions. A mission can have multiple targets; a target can support multiple Atlas questions. A direct theorem link need not have a mission.

Accept contributor-owned public missions through the same registry. Confirm public accessibility and identity through supported reads. A submitted link does not give Atlas authority to edit or retire someone else's upstream content.

Poll watched targets more frequently than the full export. The initial service target is a check approximately every 30 minutes, with a visible overdue indication after two hours. This is an operating objective, not a guarantee of immediate upstream delivery. Date all observations and preserve the last successful one on transport failure.

### 11.2 Return processing

For a changed target:

1. Fetch the exact public theorem identity, environment and relevant submission metadata.
2. Record raw upstream state, accepted proof or disproof IDs, and availability separately.
3. Resolve the appropriate Formalpedia artifact when exported; retain the original upstream link even before export catches up.
4. Check hashes and match the exact formal target and definitions used by the Atlas statement.
5. Attach the new evidence with its contributor and source provenance.
6. Queue optional Atlas replay when required by the record's intended use or requested by a reviewer.
7. Reassess the linked interpretation or question; do not auto-accept its scientific conclusion from proof status alone.
8. Publish the resulting observation and any reviewed record revision.

A new proof should not cause Atlas to overwrite a reviewed interpretation or automatically replace a previously selected proof. Retain all relevant proofs and record which one a conclusion consumes.

### 11.3 Replay contract

The Atlas replay receipt includes target ID, submission ID, source bytes and hashes, exact target type, complete toolchain and library pins, transitive proof and definition dependencies, checker version, allowed axioms policy, command, exit result and a bounded diagnostic transcript. Hashes of the receipt and replay inputs are separate from the statement's semantic identity.

Replay runs on an explicitly allocated external worker or contributor machine, not in the public web request. Workers are unprivileged, resource-limited, isolated from publication credentials and unable to use a submitted program as authority. The first supported checker is the existing Lean path generalized for arbitrary compatible dependencies.

An imported `Theorems` file containing a proof placeholder is a target, not proof evidence. Never promote an open target because its statement compiles. A reduction is complete only when the consumed path's dependencies have the required evidence. Inspect the accepted solution and its closure rather than trust an aggregated import graph as a complete proof recipe.

Atlas does not recompile the entire library during ingestion. Cache successful receipts by the full input and environment identity. Recheck when those inputs or the selected proof change. An unavailable environment produces a supported external-proof record and an explicit unsupported-replay status, not a false replay claim.

### 11.4 Attribution and semantic review

Every formal result page links to the original theorem, selected submissions, Formalpedia files and mission when present. Show the scientific authors, formal statement author and proof contributor in their actual roles. Preserve multiple proofs without manufacturing competition or transferring credit to Atlas.

If a formal result differs from a paper's printed statement, retain both propositions and explain the difference. A disproof can motivate a corrected statement; it does not authorize rewriting the original. Research opportunities arising from the difference require their own prior-work and significance assessment.

## 12 Formalpedia ingestion and historical coverage

### 12.1 Coverage contract

Create an Atlas-side record for every eligible exported definition and theorem, with identities for its exported solutions. Cover all exported environments, not only Atlas-origin missions or the current default environment. The initial scientific view may remain uninterpreted, but it must retain status, source, attribution and artifact links.

The 27 November 2026 [manifest](https://github.com/prove2me/formalpedia/blob/627eb1723e317cb70e78faccd41396ac0f5287d4/MANIFEST.json) reports 609,203 theorems, 169,337 definitions, 561,061 solutions and 5,184,612 dependency edges across three environments. These are snapshot counts, not a count of discoveries, and they must be refreshed rather than embedded as product constants.

The export supplies indexes, formal files, a dependency graph and licensing provenance. It is refreshed daily; some older work and affected dependencies are omitted pending licensing. Statement files can contain placeholders, and solutions can include reductions with open imports. See the [export description](https://github.com/prove2me/formalpedia/blob/627eb1723e317cb70e78faccd41396ac0f5287d4/README.md).

Coverage reports distinguish “all records in snapshot X imported,” “artifacts retained,” “scientific context contributed” and “Atlas replay completed.” They must not report snapshot coverage as coverage of all historical Prove2Me material or all mathematics.

### 12.2 Backfill algorithm

1. Resolve and pin an upstream commit and its manifest. Persist an import run with the exporter version, environment pins and expected counts.
2. Enumerate every manifest environment and all index and graph shards using complete directory metadata. Detect pagination and truncated API trees; never treat a truncated recursive listing as the full library.
3. Stream index shards into a staging generation. Validate each row, identity, environment and referenced path. Create deterministic imported record IDs and solution associations.
4. Stream graph edges and translate them into the upstream-import relation type. Confirm edge direction against a known dependent and dependency before emitting Atlas edges.
5. Check unique theorem, definition, solution and edge totals against the manifest. Report duplicates, unresolved references and count discrepancies.
6. Fetch and retain approved formal artifacts in batches, checking exact bytes against available upstream hashes. Distinguish verified solution hashes from Atlas-computed hashes for other files.
7. Publish a complete metadata generation and explicit artifact-completeness report. Partial artifact retention is visible; missing metadata shards prevent a falsely complete generation.
8. Make the import searchable and enqueue voluntary enrichment tasks without inference calls.

Store progress per snapshot, environment and shard. An interrupted run resumes without reinterpreting records or creating duplicate entities. A validated completed shard can be reused when its hash matches; an unvalidated partial shard cannot.

Do not clone a giant export into a shared development machine or load the whole graph into memory. Run the backfill as a streaming batch job with explicit scratch storage, memory limits and cleanup. Public storage contains the formal corpus and Atlas records, not datasets.

### 12.3 Updating the library

Poll for a new manifest or commit once daily initially. Skip unchanged snapshots. Reuse unchanged shards, then compare row identities and content hashes in changed shards. The export's alphabetical splitting means inserting names may shift many files; file-level change detection is an optimization, not a guarantee of cheap daily updates.

Retain the last completed generation until the new one passes checks. A partial run never removes records from current discovery. When an item is absent from a successfully completed snapshot, record that absence and reconcile its cause where possible. Do not infer mathematical falsity, source deletion or licence withdrawal from absence alone.

Preserve new observations for changed proof status, attribution metadata, descriptions or retirement. Published formal target identity remains distinct from mutable explanatory text. An upstream description change does not silently replace an Atlas-reviewed interpretation.

The historical goal is to backfill currently exportable material, then include earlier material as it becomes eligible. Do not scrape private or unlicensed items to make the numbers appear complete.

### 12.4 Import graph limits

The export graph aggregates import relationships. It is useful for browsing but does not identify every edge with a particular solution. For selected proofs, obtain per-submission dependencies through supported reads or inspect the exact formal artifacts. One completed alternative proof may suffice; unrelated open paths must not keep a proved result artificially unresolved.

Keep three levels distinct: raw imported edges, proof-specific consumed edges and reviewed scientific relationships. A theorem's many syntactic dependencies do not imply many independent scientific contributions.

### 12.5 Enrichment and interpretation

Imported records show their original title and source links immediately. They can be grouped by source project, formal namespace and environment for navigation without asserting mathematical equivalence. Contributor-written explanations attach to stable records and go through the same review path as native Atlas content.

Provide “explain this result,” “connect its source,” “check its assumptions,” “work an example” and “investigate a follow-up” tasks. Each task supplies only relevant context and dependencies, avoiding a requirement to send an entire field to a model. Reuse accepted interpretations and make new questions point to them.

## 13 R2 storage specification

### 13.1 Role and boundaries

R2 is the primary hosted object store for the public mathematical record and its permitted artifacts. R2 is not the search database, review authority, dataset host or mandatory provider for every independent deployment. Support a local filesystem for development and basic S3-compatible operations for portability.

Use one public archive bucket and a separate private staging bucket or equivalent isolated bindings. Private staging holds eligible draft record and proof text only; it is not a temporary dataset store. Keep contact information, authentication secrets and receipt capabilities out of the public bucket.

Initial logical names are `xeroth-atlas-public` and `xeroth-atlas-staging`; actual account resource IDs belong in environment configuration. Do not create a bucket per contributor, theorem, field or environment.

### 13.2 Objects and manifests

The following is the target object layout, not a claim that these paths exist:

```text
objects/sha256/<first-two-hex>/<full-sha256>
records/<record-id-encoded>/<revision>.json
imports/formalpedia/<upstream-commit>/manifest.json
releases/<release-id>/manifest.json
releases/<release-id>/records-00000.jsonl.gz
releases/<release-id>/relations-00000.jsonl.gz
releases/<release-id>/checksums.txt
feeds/<partition>/<sequence>.jsonl.gz
channels/stable.json
```

Content-addressed objects have exact-byte hashes and are never intentionally overwritten. Record and release manifests list media type, size, purpose, licence and artifact digest. Repeated imports reference existing content. A minimal client must be able to verify an artifact without trusting an R2 ETag as a cryptographic content hash.

Canonical record JSON uses schema-defined values. Formal source files retain original bytes. Compressed export chunks list both the download hash and, when provided, the logical uncompressed content hash explicitly so clients do not confuse them.

The archive is navigated through published manifests and APIs. Public bucket root listing is not required. A full release is a manifest of immutable chunks; incremental releases can reuse unchanged chunks and record batches rather than duplicate the entire corpus each day.

Partition storage by stable record ID or import origin and environment, not an exclusive subject taxonomy. Fields are many-to-many catalogue metadata and can change without moving scientific identity. Build optional downloadable subject collections as manifests of records and dependency closures.

### 13.3 Publication protocol

R2 and the database do not share a cross-service transaction. Publication must therefore be recoverable:

1. Validate the proposed public records, artifacts and review decision. Compute their deterministic publication ID.
2. Upload permitted immutable objects and verify their sizes and hashes. Reuse existing matching bytes.
3. Upload a release or publication manifest referencing only verified objects.
4. In a database transaction, record the accepted publication, update the relevant current-record heads and append an exportable public decision event. Use the reviewed base revisions as optimistic concurrency guards.
5. An outbox task exports the committed public event and updates the stable release pointer. Record its completion idempotently.
6. Mark the publication fully archived only after all durable public components exist. Until then, show a pending-publication state and retry from the same publication ID.

A database failure can leave unreferenced objects; they are harmless and can be reclaimed after a conservative grace period. It must not expose an uncommitted draft as accepted science. A failed export or pointer update must not lose the accepted transaction: the outbox is retried, and the public site reports the archive's recorded checkpoint.

Serve coherent views labelled by publication or release generation. If the searchable view and archive checkpoint differ, expose that fact and retain the last fully reconstructible release. Do not claim that the archive reproduces a database state whose public events have not yet been exported.

At all times, private submission state has a separate backup and retention policy. A public archive restores public science, not private account credentials or unpublished personal material.

### 13.4 Cache and corrections

Use long-lived immutable caching for content-hash URLs. Current-status pages, release-channel pointers and withdrawal views use short freshness or explicit revalidation. Maintain current eligibility in the API and catalogue, not by changing historical proof bytes.

Cloudflare documents strong consistency for direct object operations, but cached custom-domain responses can retain older bytes or missing-object responses. The implementation must handle that difference when publishing and correcting records. See [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/).

Use a production custom domain such as `archive.atlas.xeroth.ai` for public archive downloads. Configure caching for the intended JSON and proof file types explicitly. `r2.dev` is a development endpoint and is not the public archive address. See [public bucket access](https://developers.cloudflare.com/r2/buckets/public-buckets/).

Historical scientific supersession preserves bytes. Removal for privacy, rights or malicious content can require actual takedown and cache purge; leave a permissible tombstone and record the reason without redistributing removed material.

### 13.5 Eligible content and provisional limits

These are initial product limits to measure and tune, not upstream service limits:

| Input | Initial limit and handling |
| --- | --- |
| Native structured record | 256 KiB uncompressed; split coherent records rather than hide a corpus in one body |
| Individual contributor proof or explanation attachment | 2 MiB UTF-8; larger formal material is linked externally pending a specific approved import path |
| Attachments per submission | Six, preserving the existing desk's bounded intake concept |
| Formalpedia index or graph ingestion | Stream shards with bounded buffers; do not apply native-record size limits to an entire upstream shard |
| Public export chunk | Aim initially for 16–64 MiB compressed, tuning against measured import and download behaviour |
| Diagnostic transcript | Bounded and scrubbed; retain the command, outcome, critical diagnostics and a truncation indicator |

No public arbitrary binary upload endpoint is included. Reject dataset archives, numerical matrices uploaded as collections, trained weights and generated experiment outputs regardless of size. An essential finite mathematical witness belongs in an explained record or proof certificate, not an opaque attachment labelled as evidence.

Automated intake checks enforce declared purpose, schema, size and known prohibited forms; they do not solve arbitrary semantic classification. Keep unfamiliar attachments external until eligibility is reviewed. Approval of a text file type does not authorize archiving any content that happens to fit it.

Do not mirror upstream full paper archives or large repositories automatically. First release source checks can use external versioned documents and retained permitted excerpts. A future documentary import must have a concrete correspondence use and redistribution terms, and must still obey the no dataset rule.

### 13.6 Cost and preservation

At the checked public tariff, R2 Standard storage is $0.015 per GB-month, Class A operations $4.50 per million and Class B $0.36 per million. Internet egress is free; connected services can charge independently. These prices are dated assumptions, not permanent project guarantees. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/).

Budget storage, writes, reads, indexing, replay, backups and operations separately. Deduplication reduces repeated artifact bytes; chunked releases reduce request overhead. Avoid endless tiny-object reads for bulk analysis and repeated full-corpus rewrites.

Use Standard storage initially for the public record. Infrequent Access is not the default for a commons intended to be downloaded. Measure usage before introducing storage-class lifecycle complexity.

Retain accepted public record revisions and unique proof evidence. Expire abandoned eligible staging drafts after a documented period, abort incomplete multipart uploads and clean batch scratch. Do not delete unique accepted evidence merely because an operational worker has finished.

The minimum preservation plan is a documented, tested export and restore procedure plus an independently held copy of selected complete public releases. R2 as the live origin alone is not an independent archive. Additional mirrors can consume the same manifests without obtaining private service credentials.

## 14 Application architecture and database growth

### 14.1 Initial stack

Reuse the existing Cloudflare Worker and server-rendered site modules, current MCP SDK and D1 contribution workflow. Keep mathematical ingestion, conversion and replay tooling in Python where existing Aether code provides it. Pin dependencies and supported runtime versions in the public repository. Do not rewrite the interface into a new framework simply to change the name.

```mermaid
flowchart LR
  FP[Formalpedia export] --> Import[Deterministic importer]
  Import --> Pub[Publication and manifests]
  Person[Contributor and own assistant] --> Intake[Atlas contribution and review]
  Intake --> Pub
  Pub --> R2[R2 public mathematical archive]
  Pub --> Index[Catalogue and dependency indexes]
  Index --> Site[atlas.xeroth.ai and public API]
  R2 --> Site
  Person --> P2M[Prove2Me missions and proofs]
  Site --> Package[Mission preparation and owner choice]
  Package --> Person
  P2M --> Watch[Public target watcher]
  Watch --> Pub
```

The public request path reads prepared records and bounded indexes. It does not run Lean, download a corpus, invoke a paid model or traverse an unbounded graph. Scheduled import and publication jobs run separately from request handling.

### 14.2 Logical tables

Start with migrations for these logical tables, adapting existing desk tables where safe:

- `records` and `record_revisions`: identities, immutable public content pointers, hashes and current heads.
- `relations`: typed source and target revision links with supporting interpretation.
- `upstream_identities` and `upstream_observations`: exact source IDs, environments and dated observations.
- `artifacts`: content hashes, eligible purposes, sizes, licensing and storage state.
- `questions` and `question_dispositions`: discoverable opportunities and reasoned scientific outcomes.
- `contributions`, `assessments` and `decisions`: private intake plus explicit public projections.
- `mission_links` and `outbound_intents`: ownership choices, public target IDs and recoverable remote writes.
- `import_runs` and `import_shards`: source snapshots, completeness checks and resumption cursors.
- `publications`, `publication_events` and `outbox`: accepted public changes and recoverable archive delivery.
- `legacy_aliases`: exact Aether identifiers and URL mappings.
- `accounts` and role grants: private authentication and public attribution links kept distinct.

Index lookup by stable ID, upstream identity, hash, selected public status, field tags and inbound/outbound relation endpoint. Use bounded full-text search over titles, explanations and source metadata. Do not copy full proof bodies into every search row.

Keep private workflow tables separate from the public record projection. Every export starts from an explicit allowlist; it must never serialize an entire account or contribution database and then try to redact it afterward.

### 14.3 D1 boundaries and growth path

D1 is a useful initial store because Aether already uses it. It is not a commitment to fit all mathematical science in one database. The checked paid-plan limit is 10 GB per D1 database; this is distinct from aggregate account capacity. See [D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

Run a representative catalogue and dependency import before full backfill. Measure index size, query latency, import duration, update contention and operating cost. The first migration review is triggered at 60 percent of the applicable database capacity, sustained query-objective failure, or a measured inability to apply updates within their freshness target. These are provisional engineering triggers, not claims that the initial corpus needs that capacity.

Keep SQL and public object schemas portable. If one catalogue database becomes unsuitable, move the public catalogue and dependency index to PostgreSQL or another measured suitable store while retaining the public API and R2 format. Private desk storage can remain on D1. Prefer this understandable split to inventing a cross-field shard federation before there is evidence it is needed.

The ability to rebuild public indexes from an archive release is a launch requirement. A one-off migration script that only the founder can run against a private bucket is insufficient.

### 14.4 Search and graph navigation

Initial search supports text, subject, source, entity type, opportunity class, environment, evidence state and review state. Show why a result matched. Search pages distinguish an imported lemma from a reviewed research opportunity.

Dependency endpoints are bounded and paginated. Return the actual traversal depth, omitted-edge counts or continuation cursors. A partial graph must never be labelled complete. Use dedicated relation queries for large neighbourhoods instead of rendering an entire field as one browser graph.

Begin with text and structured retrieval. Embeddings or learned rankings require a measured missed-retrieval problem and a budgeted evaluation; neither is a prerequisite for ingestion or ordinary search.

## 15 The atlas.xeroth.ai site

### 15.1 Information architecture

The site explains the mathematical purpose immediately: explore established foundations, find questions worth investigating and contribute with an assistant. It does not promise undiscovered science on demand.

| Route | Required content or operation |
| --- | --- |
| `/` | Purpose, a working mathematical example, field entry points and current contribution routes |
| `/explore` | Searchable public record catalogue with explicit filters and pagination |
| `/fields/<slug>` | Coherent subject introductions, useful foundations, current questions and steward selections |
| `/records/<id>` | Stable current record page and its separate evidence and review dimensions |
| `/records/<id>/revisions/<revision>` | Exact historical content, citations and consumed dependencies |
| `/questions` and `/questions/<id>` | Research opportunity directory and full question brief |
| `/investigations/<id>` | Attempts, conclusions, limits and resulting questions |
| `/proofs` and `/proofs/<id>` | Formal results with original upstream identities, attribution and replay state |
| `/missions/new` | Existing-work search, package preparation and contributor captain choice |
| `/missions/<id>` | Atlas context and dated public upstream observations, linking to Prove2Me |
| `/contribute` | Eligible contribution types, preview and submission |
| `/review-desk` | Authenticated pending submissions, scoped assessments and decisions |
| `/contributors/<id>` | Voluntary public attribution and role-specific contribution history |
| `/changes` | Public additions, corrections, supersession and release checkpoints |
| `/downloads` | Public releases, subset manifests, checksums and restore instructions |
| `/assistants`, `/llms.txt`, `/mcp` | Assistant instructions and public machine access |
| `/about`, `/governance`, `/licensing` | Scope, stewardship, reuse terms and evidence standards |

Legacy Aether pages map to the appropriate new route. Dataset references may appear inside sources or external-resource records, but there is no dataset hosting directory, upload page or download service.

### 15.2 Record and question presentation

A record page first explains the mathematical claim in readable language. It then exposes assumptions, definitions, source context, evidence, limits, dependencies, current questions, contributor roles and history. Lean code remains inspectable without becoming the only explanation.

Separate badges or labels show upstream proof observation, Atlas replay, correspondence and review. Include observation dates and links to what was checked. Imported entries display an unreviewed-context notice; avoid a green layout that visually implies scientific endorsement.

A question page states what is unknown, why it matters, what is already known, a reasonable starting action and what would count as a contribution. Give prerequisites and expected resources before asking the user to begin. A “bring to my assistant” action supplies a versioned Markdown brief with sources, dependency links, return schema and permitted artifact rules.

### 15.3 Contribution and review experience

Browsing, reading and public downloads require no account. Attribution and publication submissions use an account or the explicitly supported receipt workflow. Retain the current distinction between public credit and private contact details.

Allow a participant to preview a submission before committing it. Preview validates structure and shows exactly what would be public; it does not create a scientific decision or publish files. Do not require GitHub membership for browser contributions.

The review desk gives a reviewer the source and mathematical record under review, the exact proposed change and the evidence. Present unrelated prior assessments only after any intended blind assessment is retained. Preserve ordinary self-review as such rather than manufacture a claim of independence.

On acceptance, link the public record revision and credited contribution. On revision request, explain the specific mathematical or evidence issue. On rejection or closure, preserve the useful private feedback and any separately approved public reason without disclosing private submissions.

### 15.4 Accessibility and assistants

Render scientific pages server-side with accessible headings, readable equations, keyboard navigation, text alternatives and stable links. A graph is an optional navigation aid alongside lists; it must not be the sole way to find a dependency.

Provide Markdown and JSON representations for every substantive public record and question. Public read clients should not need browser automation, an institution login or a paid model connection. Rate limits and error responses are documented and distinguish a temporary limit from a missing record.

## 16 Public API and assistant contract

### 16.1 Read APIs

The following are target Atlas interfaces to implement, not existing production endpoints:

| Method and route | Contract |
| --- | --- |
| `GET /api/v1/records` | Filtered public search; bounded results, snapshot and cursor |
| `GET /api/v1/records/<id>` | Current public view with revision and archive checkpoint |
| `GET /api/v1/records/<id>/revisions/<revision>` | Immutable exact public revision |
| `GET /api/v1/records/<id>/relations` | Typed, paginated dependencies or dependants |
| `GET /api/v1/questions` | Opportunities filtered by subject, class, prerequisites and resources |
| `GET /api/v1/questions/<id>/brief` | Standalone JSON or Markdown research brief |
| `GET /api/v1/missions/<id>` | Atlas linkage and dated public upstream observations |
| `GET /api/v1/changes` | Cursor-based public changes through a named publication checkpoint |
| `GET /api/v1/releases` | Complete releases and their manifests |
| `GET /api/v1/imports/formalpedia` | Latest completed snapshot, counts, backlog and explicit exceptions |

Use versioned schemas, clear UTC timestamps and stable identifiers. Pagination cursors bind to a snapshot or document their live consistency. Do not return an unstable offset while claiming a complete fixed-snapshot traversal.

URL-encode stable record IDs where used in path segments, and retain human-readable aliases separately. Publish an OpenAPI description and JSON Schemas with the implementation; the examples in section 25 do not replace machine validation. Every response that joins mutable status includes both the immutable record revision and its current-view publication checkpoint.

Return `400` for invalid input, `404` for absent or inaccessible public resources, `409` for revision conflicts, `413` for oversized input, `422` for scientifically required structure that is missing, `429` with retry guidance for limits and `503` for unavailable dependencies. An API error does not change scientific status.

### 16.2 Write and preparation APIs

Authenticated writes are narrowly scoped:

- Prepare or preview an eligible record contribution.
- Submit a reviewed preview with an idempotency key and expected base revisions.
- Request Atlas stewardship or record a contributor-owned mission association.
- Attach a public upstream target after identity validation.
- Submit an assessment or decision where the account has the relevant role.
- Follow a public question or record using explicit notification preferences.

The public read MCP must not silently gain write capabilities. The initial MCP exposes `search_atlas`, `get_record`, `find_questions`, `get_question_brief`, `get_dependencies` and `get_changes`, retaining aliases for current Aether read tools during migration. Writes initially use a human-confirmed browser submission or a separately authenticated documented API. An assistant cannot grant itself publication or reviewer authority.

### 16.3 Assistant return format

An assistant return declares the task and record revisions used, contributor's proposed credit, exact proposed conclusion, assumptions, source locators, evidence references, assistance disclosure, known limitations and proposed next step. It identifies any external datasets by reference only.

Atlas validates the return and lets the contributor inspect it before submission. The return is evidence to review, not executable authority. Do not execute arbitrary scripts on intake. Proof checking and approved mathematical replay occur through the separate bounded worker path.

Support existing `/api/work`, `/work/<id>/brief.md`, `/api/catalogue` and return-schema URLs through compatibility handlers where a valid mapping exists. Document sunset only after clients have a working replacement.

## 17 Public repository and licensing

### 17.1 Repository purpose and layout

Create **`OpenXeroth/xeroth-atlas`** as the canonical public project. Start with an audited extraction of working Aether components and a complete scientific example. Preserve the originating commit, original authors and relevant notices. A fresh public history must not present extracted work as newly authored.

Proposed layout:

```text
README.md
LICENSE
NOTICE
CONTRIBUTING.md
GOVERNANCE.md
AGENTS.md
docs/specification.md
docs/operations.md
docs/record-format.md
schemas/
atlas/                    # Python record, import, export and replay tools
site/                     # Worker, server-rendered interface and public MCP
migrations/               # Explicit database migrations
adapters/prove2me/        # Upstream integration contract and sanitized fixtures
examples/                 # Small mathematical records and proof examples
tests/
infra/                    # Reproducible resource definitions without secrets
```

This is a target arrangement. Move code only when imports, tests and the working example support the change. Avoid an elaborate package hierarchy before the initial extraction proves which modules are actually shared.

The public repository includes all code, prompts, schema rules and checker logic required to understand the published scientific path. Production credentials and unpublished personal submissions remain private. An account name, cloud project or private service must not be a hidden prerequisite for running the public example.

Keep large imported formal collections and repeated generated releases in R2. Git holds source, selected mathematical examples and manageable contribution patches. Accepted browser contributions enter the public archive through the same schema and review policy as accepted repository contributions.

### 17.2 Licence defaults

Use these proposed defaults, subject to the extraction's rights review:

| Material | Default |
| --- | --- |
| Original Atlas software, formal source and proof tooling | Apache-2.0 |
| Original Atlas explanatory and research prose | CC BY 4.0 |
| Imported Formalpedia content | Preserve its Apache-2.0 licence and provenance |
| Other imported or quoted material | Its own documented terms and applicable permissions |
| Mixed public release | Per-record and per-artifact licence manifest; no blanket relicensing of upstream components |

Apache-2.0 and CC BY 4.0 allow downstream reuse under their respective terms; their official texts govern. See the [Apache licence](https://www.apache.org/licenses/LICENSE-2.0), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and [Formalpedia licence](https://github.com/prove2me/formalpedia/blob/main/LICENSE). A public GitHub repository without an appropriate licence does not by itself supply the intended reuse permissions; see [open-source legal guidance](https://opensource.guide/legal/).

State inbound contribution terms clearly. Contributors retain credit and must have the right to submit their material. Use a lightweight contribution attestation rather than requiring assignment of all intellectual property to the founder. A contributor cannot license another author's paper merely by linking or uploading it.

### 17.3 Community contribution practices

Publish practical instructions for improving an explanation, connecting a source, raising a question, checking a proof, proposing a correction and modifying software. Provide mathematical examples for each path. Label issues by actual work and prerequisites rather than advertising all unsolved mathematics as beginner work.

Maintain one canonical implementation of extracted components. After a component's public cutover, improvements occur in the public repository and legacy services consume that version. A permanent private fork with essential scientific logic would undermine the commons and double maintenance work.

A release includes the software commit, supported schema versions, example manifest, migration notes and public record checkpoint. Scientific record releases and software releases can occur independently, with compatibility stated explicitly.

## 18 Aether migration

### 18.1 Inventory and classification

Before extraction, inventory the selected current Aether commit, relevant live deployment revision, workers, public routes, record types, publication paths and artifact references. Classify each component as **extract**, **adapt**, **reference**, **retain privately** or **exclude**.

| Area | Migration treatment |
| --- | --- |
| Scientific identity, provenance, dependency and supersession code | Extract with real example and negative checks |
| Formal mission preparation | Adapt for ownership choice and supported human handoff |
| Proof retrieval, replay and polling | Extract and generalize by upstream identity and environment |
| Public Worker and contributor desk | Adapt to shared Atlas records, the new hostname and canonical publication |
| Paper records | Import eligible mathematical assertions individually; preserve exact old IDs as aliases |
| Formalpedia material already used by Aether | Resolve to upstream identities and deduplicate against the general import |
| Mathematical source and corrected interpretations | Preserve as distinct statements with their correspondence notes |
| Paper-reading campaign launchers | Optional contributor or sponsor tooling; not the central growth engine |
| Empirical research infrastructure, datasets, weights and raw runs | Exclude from Atlas; leave existing Aether custody intact |
| GCS artifacts | Reference or selectively copy permitted mathematical evidence after review; no bulk migration |
| Contacts, account keys, private receipts and correspondence | Preserve privately with explicit access and retention; never publish during extraction |
| Historical Aether repository and full history | Retain as the historical project; do not change its visibility as a shortcut |

The no dataset storage direction governs the new Atlas. It does not authorize deleting Aether datasets or unique historical results from their current stores.

### 18.2 Record conversion

Build a deterministic converter for the selected Aether records. It must:

1. Retain the original paper version and record path as a legacy alias.
2. Separate original statements, corrected assertions, proofs, calculations and interpretations.
3. Preserve source locators, pending correspondence, limitations, contributor credit and review basis.
4. Resolve exact Prove2Me identities and environment pins, reporting ambiguity rather than guessing.
5. Translate support links and supersession to revision-pinned relations.
6. Carry proof receipts and hashes without relabelling historical checks as new independent work.
7. Replace hosted dataset references with external metadata where appropriate, excluding the bytes.
8. Emit a migration manifest listing input identities, output identities, unresolved fields and excluded artifacts.

Do not convert an old successful job marker into scientific acceptance. Preserve compound source assertions as history and split them only with explicit mathematical justification. A migrated paper does not require that every unrelated claim from the paper enter Atlas.

### 18.3 Initial extraction and comparison

Extract the optics example, a directly imported Formalpedia result, one open question and the associated site flows. Build the public version locally and compare its displayed propositions, source links, proof identities, review state and credit against the retained baseline.

The comparison must expose known uncertainty. The new site must not appear more certain merely because a field was dropped during conversion. Keep a report of intentional differences, including removal of dataset hosting capability and replacement of old owner-scoped tracking.

After this slice works, process additional eligible records through the same converter. Reuse paid historical interpretations only where their sources and assumptions survive review; do not fund a wholesale rereading of every paper to satisfy the new name.

### 18.4 Cutover of services and jobs

Move one owning path at a time: records, reads, contribution intake, canonical publication and public target watching. Record which repository and commit owns each path. Existing jobs finish against their pinned inputs; new jobs use the new owner after its cutover.

Do not let Aether and Atlas independently publish competing current heads for the same scientific record. During transition, choose a single writer and replicate or translate its accepted changes. Use publication IDs to prevent a polled upstream proof from being returned twice through both systems.

Retain current Aether deployment and scientific artifacts through the comparison and rollback window. Do not switch the live research checkout or stop unrelated workers as part of a documentation or website release.

## 19 Domain and production cutover

### 19.1 New service identities

| Target | Purpose |
| --- | --- |
| `atlas.xeroth.ai` | Public site, API, assistant briefs and MCP |
| `archive.atlas.xeroth.ai` | Public immutable records, artifacts and manifests from R2 |
| `OpenXeroth/xeroth-atlas` | Public source, contribution instructions and software development |

Configure the site as a Cloudflare Worker with the existing server-rendered approach. A Worker Custom Domain is the preferred target for the new hostname; Cloudflare documents the zone and hostname prerequisites and certificate handling in [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

Prepare separate development, preview and production bindings. Examples contain placeholders, not production account resource IDs or secrets. Keep review credentials, stewardship credentials and publisher permissions scoped to their actual roles.

### 19.2 Legacy URLs and credentials

Create a versioned mapping for Aether paper, proof, work, source-check and catalogue URLs. Preserve query parameters and fragments when meaningful. Use permanent redirects only after the relevant mapping and record parity are checked. Do not redirect a specific proof receipt to a generic home page.

Keep historical byte URLs reachable or provide byte-identical replacements with their original hashes. Where material remains private, the new public page gives its honest availability rather than a broken private link presented as public evidence.

Browser sessions and account keys are reviewed for the new origin. Do not broaden an old cookie to all of `xeroth.ai` or expose private receipt capabilities in redirects. Existing public contribution attribution remains stable even when a participant must sign in again.

### 19.3 Deployment sequence

1. Provision or identify the production resources and verify the actual account and zone.
2. Deploy the Atlas Worker to a restricted preview with the selected public example and no production write authority.
3. Run record comparison, private-field leakage checks, dataset rejection and full contribution-to-publication exercises.
4. Publish the new repository's reviewed initial content and licence files through the explicit release step.
5. Bind the new production hostname and archive domain, then exercise public read and authenticated write paths.
6. Transfer writer ownership and start the new public target watcher with the agreed account arrangement.
7. Verify current records and pending accepted publications, then enable tested legacy redirects.
8. Announce the public contribution routes only when they work for an outside participant.

Database migrations use an expand-and-contract sequence. Apply additive schema changes before code requiring them; preserve old readers until the compatibility window ends. Test restore on a separate environment before destructive migration.

### 19.4 Rollback

Rollback changes code and traffic routing while retaining all accepted scientific revisions. Stop the failing publisher, preserve its outbox and submissions, and restore the last known working reader. Reconcile any new accepted events before changing writer ownership again.

Never restore a stale database over new accepted public work or delete records to make an old application start. The rollback plan must say how to display records whose schema the old reader does not support, for example by retaining the last compatible read service or an archive-only view.

## 20 Build sequence and acceptance gates

Deliver narrow working paths in the following order. Each phase includes its consumer and a visible scientific example. There is no requirement to build the full future platform before accepting a useful contribution.

| Phase | Work to deliver | Completion evidence |
| --- | --- | --- |
| A Establish the public contract | Finalize scope, licences, entity and status schemas, no dataset policy and migration inventory | Maintainer can identify what will be public and an outsider can understand one example without private context. |
| B Extract the working slice | Public-ready source tree, local record store, example, converter and old-ID map | A clean checkout renders the mathematical example and checks its hashes without cloud credentials or paid inference. |
| C Publish and recover through R2 | Object store adapter, manifests, publisher, outbox and public restore | Publish the example, interrupt publication at each boundary, resume it and rebuild its public index from the completed archive. |
| D Make contribution acceptance useful | Browser preview, account and review flow, repository contribution path, canonical record updates | An eligible contribution accepted by the reviewer produces a credited public revision; private contact and receipts stay private. |
| E Complete Prove2Me ownership choice | Package builder, existing-target reuse, contributor-owned and steward-owned paths, target registry | A contributor can choose the captain route; no personal Prove2Me credential reaches Atlas; a real public return is matched to the exact target. |
| F Import Formalpedia history | Streaming metadata importer, artifact path, resumable backfill and delta handling | Every eligible object in a pinned snapshot has an Atlas identity; counts reconcile and exceptions are explicit. No interpretation model calls occur. |
| G Launch atlas.xeroth.ai | Production site and archive domains, assistant tools, downloads and tested legacy mapping | Outside user completes the main contribution path and can download the corresponding public record and evidence. |
| H Demonstrate research usefulness | Candidate generation from stored mathematics, reviewed question selection, an outside investigation, formal collaboration where appropriate and subsequent reuse | Atlas exposes a grounded candidate; the investigation changes a mathematical conclusion or supported limit, and another contributor uses the retained result in a separate task. |

Early phases may overlap where interfaces are stable. Complete phase B before advertising a public project as usable. Complete the critical parts of C, D, E and G before inviting broad participation. Begin phase F in bounded pilots and expand only after measured storage and import checks. Phase H is a scientific objective, not an engineering checkbox that deployment can satisfy.

### 20.1 Initial engineering tasks

The first implementation change should extract schema validation, the selected example and a local read path. Subsequent changes should be small enough to review as a scientific behaviour change:

1. Define immutable record content, separate observations and decisions, stable aliases and golden hash examples.
2. Convert the optics records and retain its original source and proof identity.
3. Render its current and historical views from the new records rather than hand-copied website descriptions.
4. Add the R2/local storage interface and one complete archive release.
5. Wire acceptance to publication and show the resulting record on the site.
6. Replace the public return path's proposal-owner dependency with target identities.
7. Add the contributor-selected proposal package and supported human handoff.
8. Import a bounded Formalpedia shard, then an environment, then the complete snapshot using the same importer.
9. Add question briefs and a reviewed follow-up investigation on the same mathematics.
10. Deploy the new hostname and migrate tested aliases after the complete path passes.

Do not implement a separate task hierarchy, autonomous agent platform, general cloud deployment service or universal science ontology. Extend the existing owning path when a real record or contribution demonstrates what is missing.

### 20.2 Target developer commands

Provide a documented command surface resembling the following. These are interfaces to build, not commands that already exist:

```sh
python -m atlas validate examples/optics
python -m atlas migrate-aether --source SOURCE_CHECKOUT --manifest migration.json --dry-run
python -m atlas import-formalpedia --snapshot UPSTREAM_COMMIT --metadata-only --resume
python -m atlas import-formalpedia --snapshot UPSTREAM_COMMIT --artifacts --resume
python -m atlas mission-package --question QUESTION_ID --revision REVISION --captain contributor
python -m atlas watch-prove2me --registry REGISTRY --once
python -m atlas replay --evidence EVIDENCE_ID --environment ENVIRONMENT_ID
python -m atlas publish --manifest PUBLICATION_MANIFEST --store local
python -m atlas restore --release RELEASE_MANIFEST --database LOCAL_DATABASE
```

Commands default to local or dry-run behaviour where a write would publish externally. Actual publish and upstream mutation commands require an explicit configured target and preserve their intent and result. Read commands do not ask for credentials when public archive access suffices.

## 21 Verification and release criteria

### 21.1 Scientific and integration checks

| Scenario | Required outcome |
| --- | --- |
| An exact statement is proved but its source interpretation is pending | Proof evidence is visible; correspondence remains pending. |
| A paper assertion is corrected before formalization | Original and corrected statements remain separately addressable. |
| A theorem name exists in two environments | Distinct identities; no silent merge or cross-environment replay. |
| An accepted reduction imports an open child | Conditional reduction shown; no completed-proof label. |
| An alternative proof closes the target | Open dependencies of unused alternatives do not block the selected complete path. |
| A dependency or target changes | Consumed evidence is rechecked; affected current conclusions are qualified or withdrawn. |
| An unrelated result changes | Independent conclusions remain available. |
| A valid dependency is restored | Recovery follows revalidation and preserves the interruption history. |
| The original result is already known | Novelty claim closes; useful formalization or explanation can remain. |
| An assistant repeats a contributor's own check | Review basis remains self-check; no independence claim. |
| A mathematical model has a formal proof | No empirical validity is inferred for nature. |
| An external dataset disappears | Reference and reproducibility limits change; no attempted dataset mirroring. |
| A contributor links their own public mission | Atlas follows public targets without accessing their private proposals. |
| Proposal creation times out | Reconciliation precedes another create; no duplicate mission. |
| Upstream API transport fails | Last observation remains dated; no false withdrawal. |
| Formalpedia import stops halfway | Last complete generation remains current; resume does not duplicate entities. |
| A record is missing from one new export | Absence recorded and investigated; no invented mathematical disproof. |
| A solution or receipt byte changes | Digest mismatch prevents replay promotion and reuse as unchanged evidence. |

These should be exercised through the ordinary consumer paths using retained real examples and sanitized upstream fixtures. Add targeted negative cases for the errors that the checks claim to catch. Do not build tests that merely duplicate a serializer's implementation and call that scientific validation.

### 21.2 Publication and privacy checks

Check interrupted object upload, database commit failure, outbox retry, conflicting concurrent edits, stale release pointers, archive restoration and missing artifacts. A repeated publication ID must be harmless. A conflict must not overwrite a newer reviewed record.

Attempt to export contact fields, account secrets, private receipt capabilities and unpublished attachments; none can enter the public manifest. Attempt dataset submissions as CSV, JSON arrays, renamed text and archives; the intake must reject or retain only the external reference, not upload the bytes to R2.

Proof or explanation file rendering escapes executable markup. Checker jobs have resource limits and no publication credentials. Browser write flows enforce their authenticated roles and origin protections. These controls address actual public intake and execution paths, not a separate generic security programme.

### 21.3 Usability and performance objectives

The initial site target is a first usable server-rendered response within two seconds at the 95th percentile for ordinary record reads and bounded searches under the declared pilot load. Treat this as a design objective to measure, not a performance claim. Report corpus size, concurrent load, cache state and region with results.

Public APIs bound page size, traversal depth, request body and query complexity. A bulk download uses manifests and chunks instead of paginating millions of interactive requests. A developer can run the small example on a CPU-only machine without downloading the full formal library.

Test navigation, formula readability, keyboard operation, copied assistant briefs, preview before submission, returned credit and correction discovery with an outside participant. The important usability result is a completed contribution, not a successful landing-page screenshot.

### 21.4 Public launch checklist

- Public repository includes the working example, licences, contribution instructions and actual reproducible commands.
- No accepted result requires an undisclosed private implementation to interpret its evidence.
- R2 release download, hash verification and index rebuild work from an independent environment.
- Dataset storage is absent from upload, import, archive, example and migration paths.
- Ownership choice and an existing public mission link work; the supported Prove2Me handoff is explicit.
- A returned proof has its exact identities, environment and original contributor links.
- An accepted contribution creates a canonical public revision and a retrievable archived checkpoint.
- Imported, replayed and scientifically reviewed states are distinct in the browser and API.
- A correction propagates to a dependant and its restoration is tested.
- An outside user can read, choose a task and submit without founder-only credentials.
- The operating budget, named maintainers, backup procedure and rollback ownership are recorded.

## 22 Operations and cost control

### 22.1 Deterministic hosted services

Run an export importer, watched-target poller, publication outbox worker, catalogue updater and periodic restore check. Start with scheduled jobs and resumable state in the owning database. Add a queue only when measured concurrency or delivery failures justify it.

The services do not require a paid language model. They preserve cursors, retries, timestamps and bounded logs. Use exponential backoff with jitter for transient upstream limits and cap retry bursts. Unchanged failed work is not a reason to relaunch paid reasoning or repeatedly download artifacts.

Contributor assistants perform interpretation and exploratory research under the contributor's own resource decisions. Sponsored research has a named allocation and disclosed assistance. Public questions must not secretly dispatch expensive jobs when someone merely opens a page.

### 22.2 Operational observations

Track completed source snapshot, backlog by environment and shard, last successful target observation, publication outbox age, archive checkpoint, broken artifact references, index rebuild status and cost by service. These explain whether records are fresh and usable; they are not scientific achievement scores.

Initial operational objectives are: daily export checking, an overdue indication for watched targets after two hours, and a completed or explicitly pending archive state for every accepted publication. During outages, preserve dated evidence and allow read access to the last valid release.

Do not add a public “science confidence” metric or interpret import throughput as researcher productivity. Useful outcome observations concern corrections, reused explanations, investigations that changed direction and independent downstream uses.

### 22.3 Budget model

Estimate monthly operating cost from retained mathematical bytes, write and read operations, database/search service, hosted requests, deterministic batch jobs, allocated replay and independent preservation. Report any paid model work separately. Neither no-egress R2 nor volunteer compute makes moderation and review costless.

Declare a service budget before provisioning paid capacity. Establish alerts and a documented response: pause optional artifact mirroring or replay first, preserve accepted records and core reads, and display delayed freshness honestly. Do not respond to a budget limit by deleting unique public evidence or quietly presenting stale material as current.

### 22.4 Portability and recovery

A self-hosting mode uses local files, a local SQL database and the small mathematical example. Public archives are readable without private Cloudflare or Prove2Me credentials. Private stewardship operations are optional and configured separately.

Publish the process for restoring public records, identities, aliases, relations and review decisions into a fresh index. Check at least one restore before launch and after material schema changes. Source code and the public record must remain useful if the primary website ceases operating.

## 23 Governance and scientific stewardship

Graham begins as founding maintainer, with maintainers responsible for publication, code and operating resources. Field stewards assess mathematical relevance and opportunity selection within areas they can competently review. Reviewer appointment and removal have recorded reasons and can expand beyond the founder.

Publish a straightforward challenge process. A contributor can challenge an interpretation, evidence link, novelty claim or review conclusion without needing to edit the underlying theorem. Preserve the disagreement and reasons while avoiding unnecessary publication of private submissions or personal information.

Allow independent mirrors and forks under the relevant licences. The project's name, domain and operational credentials are distinct from the public scientific content. A change in operator must not remove the community's ability to inspect and reuse accepted work.

No institutional credential is required to submit work. Subject expertise is required where the scientific assessment needs it. Explain that distinction through concrete review feedback and accessible contribution tasks.

Prioritize a functioning contribution loop and reliable record over a formal governance bureaucracy. Additional structures should address observed conflicts, review load or maintenance succession.

## 24 Risks and decisions requiring evidence

| Risk or uncertainty | Consequence | Evidence or response |
| --- | --- | --- |
| Formal library mirrors overwhelm useful context | A large catalogue can still be difficult to use | Separate imported foundations from reviewed questions; demonstrate navigation and reuse in one province. |
| Proposed opportunities are already known or unimportant | Contributors waste effort and lose trust | Record search scope and significance arguments; retain reviewer challenges and close weak novelty claims. |
| Reviews depend permanently on the founder | Crowdsourcing cannot grow beyond available attention | Admit metadata mechanically, support scoped reviews and recruit demonstrated field stewardship. |
| Contributors prefer private work or other platforms | Public activity may remain low despite working software | Test the contribution loop with real outsiders; do not assume retention from analogy. |
| Formal correctness is mistaken for source or physical validity | Atlas publishes misleading scientific conclusions | Keep evidence dimensions separate and require correspondence review. |
| Upstream API or licensing changes | Automation or export coverage breaks | Version the adapter, use pinned evidence, retain dated observations and expose coverage gaps. |
| D1 or search capacity becomes unsuitable | Import and queries fail at larger scale | Benchmark, monitor stated triggers and migrate the index without changing public records. |
| The no dataset rule limits reproducibility | Some investigations cannot be fully replayed from Atlas alone | Require external resource references and show access limitations; narrow the claim when inputs are unavailable. |
| Public artifact and private workflow get mixed | Personal information or unreviewed claims leak | Explicit export allowlists, separate bindings and publication checks. |
| Two repositories remain active implementations | Fixes and scientific states diverge | Transfer ownership per component and retire the duplicate implementation. |
| Storage is mistaken for the hard scaling problem | Infrastructure grows without useful research | Assess question quality and subsequent scientific reuse alongside operating cost. |

### 24.1 Decisions fixed by this specification

The target product is a public mathematical research commons; Prove2Me remains the formal collaboration partner; Formalpedia is both an ongoing source and a historical backfill; contributors choose mission stewardship; R2 is the hosted archive; datasets remain external; the main site is atlas.xeroth.ai; and public code and records must be independently usable.

### 24.2 Decisions to settle during the first implementation slice

Confirm the extraction's rights and licence boundaries, the supported Prove2Me stewardship identity and human launch route, the current resource owner and domain configuration, the first operating budget, the exact canonical record schema and the measured initial database fit. These are concrete implementation decisions, not reasons to postpone the local working example.

Name and domain use in this specification do not constitute trademark clearance. Public launch preparation should resolve any outstanding naming assessment without conflating possession of a domain with legal exclusivity.

## 25 Example contracts

The following are illustrative payloads, not real new scientific results or existing production schemas. Implement the JSON Schemas and golden examples before treating them as an interoperability contract.

### 25.1 Research question

```json
{
  "schema_version": "1.0",
  "id": "urn:xeroth-atlas:question:EXAMPLE",
  "kind": "question",
  "revision": "CANONICAL_PAYLOAD_HASH",
  "content": {
    "title": "How does relaxing a homogeneity assumption affect the reconstruction?",
    "opportunity_class": "candidate_extension",
    "statement_refs": [{"id": "STATEMENT_ID", "revision": "PINNED_REVISION"}],
    "known_results": ["EXISTING_RESULT_ID"],
    "prior_work_search": {
      "searched_at": "UTC_TIMESTAMP",
      "sources": ["VERSIONED_SOURCE_URL"],
      "scope": "Exact searches and limitations are recorded here",
      "conclusion": "Novelty remains unestablished"
    },
    "first_action": "Construct an explicit finite example under the weakened assumptions",
    "resources": {"compute_class": "laptop_cpu", "external_inputs": []},
    "deliverable": "A checked witness, argument or reasoned narrower question"
  }
}
```

### 25.2 Upstream proof association

```json
{
  "platform": "prove2me",
  "mission_id": "PUBLIC_MISSION_UUID_OR_NULL",
  "theorem_id": "PUBLIC_THEOREM_UUID",
  "submission_id": "SELECTED_SUBMISSION_UUID",
  "environment": {
    "mathlib_revision": "FULL_UPSTREAM_COMMIT",
    "toolchain": "PINNED_LEAN_TOOLCHAIN"
  },
  "observation": {
    "raw_status": "UPSTREAM_VALUE",
    "observed_at": "UTC_TIMESTAMP",
    "source_snapshot": "UPSTREAM_EXPORT_COMMIT_OR_API_OBSERVATION_ID"
  },
  "atlas_replay": {
    "state": "not_requested",
    "receipt_sha256": null
  },
  "correspondence": {"state": "not_reviewed"},
  "attribution": {
    "statement_author": "ORIGINAL_PLATFORM_IDENTITY",
    "proof_author": "ORIGINAL_PLATFORM_IDENTITY"
  }
}
```

### 25.3 Release manifest

```json
{
  "schema_version": "1.0",
  "release_id": "RELEASE_ID",
  "created_at": "UTC_TIMESTAMP",
  "through_publication": "COMMITTED_ARCHIVE_CHECKPOINT",
  "software_commit": "PUBLIC_SOFTWARE_COMMIT",
  "record_schema": "1.0",
  "chunks": [
    {"path": "records-00000.jsonl.gz", "sha256": "DOWNLOAD_HASH", "bytes": 12345}
  ],
  "imports": [{"source": "formalpedia", "snapshot": "UPSTREAM_COMMIT"}],
  "coverage": {
    "metadata_complete": true,
    "artifact_exceptions_manifest": "EXCEPTIONS_MANIFEST_URL"
  },
  "licences_manifest": "LICENCES_MANIFEST_URL",
  "datasets_included": false
}
```

## 26 Source and implementation references

External interfaces and prices are observations as of 28 November 2026 and must be checked again before implementing their dependent step. Atlas behaviour specified above is the target design; external documentation establishes only the relevant upstream capability or constraint.

| Reference | Use |
| --- | --- |
| [Aether baseline](https://github.com/OpenXeroth/aether/tree/374bc9fe9abc5af51cd96d935ff1cac281f7719a) | Migration source identity |
| [Aether North Star](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/AETHER_NORTH_STAR.md) | Existing scientific distinctions and correction commitments |
| [Aether completion plan](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/PLAN.md) | Existing implementation order and limits |
| [Aether mission builder](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/lean-agent/captain/create_batch.py) | Proposal preparation and existing recovery logic |
| [Aether confirmation](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/lean-agent/captain/confirm_submit.py) and [launch](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/lean-agent/captain/resubmit.py) | Existing automation to reconcile with supported upstream workflow |
| [Aether proof replay](https://github.com/OpenXeroth/aether/blob/374bc9fe9abc5af51cd96d935ff1cac281f7719a/aether/platform_proof.py) | Retained evidence and current dependency restrictions |
| [Prove2Me skill](https://prove2.me/skill.md) | Current integration entry point and version |
| [Prove2Me setup](https://github.com/prove2me/prove2me_workspace/blob/main/references/setup.md) | Account credential handling |
| [Prove2Me mission documentation](https://github.com/prove2me/prove2me_workspace/blob/main/references/missions.md) | Resources, milestones and proof frontier |
| [Formalpedia export](https://github.com/prove2me/formalpedia) | Public formal source and historical snapshots |
| [R2 S3 compatibility](https://developers.cloudflare.com/r2/api/s3/api/) | Implemented object operations; do not assume full S3 feature parity |
| [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) | Object and public endpoint limits |

The new public repository should replace private implementation references with its own public source references as components migrate. Historical source pins remain in the migration manifest. Keep this specification current by revising its owning sections when decisions change, rather than appending contradictory follow-up plans.
