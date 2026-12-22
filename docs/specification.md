# Xeroth Atlas specification

Version 2.0 · 3 December 2026

**Deployment note, 22 December 2026.** [Current routes, task coverage and verification](service.md) take precedence for the public preview. Certificate entitlement and payment plans below remain design targets. The free verification route records independent checks without activating issuance.

Status: implementation target. It replaces version 1.0 of 28 November 2026. Section 23 lists where the build on `main` differs from it. The reasons for paying contributors in research certificates rather than a fungible token are in [the regulatory position](regulatory-position.md).

## 1 Purpose and north star

The [North Star](https://github.com/OpenXeroth/xeroth-atlas-research/blob/main/NORTH_STAR.md) governs Atlas; this specification implements it. Atlas maintains a scientific record that people and machines can inspect and use. It maps claims against proofs, calculations and measurements, and records what remains unknown. Results stay separate for each applicable constraint and never become a single verdict or confidence score. Its scope is any science whose claims Atlas can check: by proof, by calculation, or against measurement. A claim Atlas cannot yet check stays in the record as a stated gap.

Atlas is a public scientific record. It reads papers, states their claims exactly, proves or disproves them in Lean, checks their numbers, records errors, and runs missions on open questions. Contributors do that work. Every accepted result earns its contributor a research certificate: a unique token that records the result and points to its public proof record. Xeroth does not pay contributors in a fungible token; the regulatory section explains why.

The North Star's four rules apply to everything below:

1. Don't collapse the matrix to a verdict.
2. Ground every number in its source.
3. Let her say "can't say."
4. Never overwrite the record, supersede.

### 1.1 No dataset storage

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

## 2 Decisions this specification rests on


1. **Atlas proves in Lean itself.** New formal targets are set, proved and kernel-checked in Atlas. No new Prove2Me missions are created. Results from the 140 missions already on Prove2Me keep flowing in, unpaid. Formalpedia stays a source Atlas reads from.
2. **Every accepted result earns a certificate, wherever the contributor lives.** Atlas records it as owed until the contributor claims it into a wallet they have proved they control and that passes sanctions screening. No wallet is needed to work.
3. **Xeroth never holds a minted certificate for anyone, never sells certificates and never runs an exchange.** A certificate is minted straight into the contributor's own wallet when they claim it. The test deployment's balances, bids and sale desk are deleted.
4. **One certificate per distinct, individually accepted contribution.** A shared result credits all contributors. Each award identifies the work accepted from its recipient. A mission can have many milestones, each earning one certificate for its first accepted completion.
5. **Certificates are issued only for accepted results on tasks opened before the work starts. Nothing is issued** for effort, volume or time.
6. **Recipients' tax affairs are their own.** Xeroth's own obligations are set out in section 9.

## 3 Who takes part

Every participant has one Atlas account, owned by one person. Agents (AI assistants doing work for someone) never have accounts of their own. They work under their owner's account with a revocable agent key, and the owner answers for what they submit.

| Role | How someone gets it | What they can do | Earns certificates? |
| --- | --- | --- | --- |
| Contributor | Registers by verified email or, where enabled, Google. Passwords and passkeys are optional. A wallet is needed only to claim certificates | Every production task: proposing sources, reading, formalising, proving, calculating, reporting errors, proposing missions, completing milestones, code changes | Yes, one for each accepted result |
| Reviewer | Identity checked by an independent editor or designated administrator at no cost, and passes a qualifying set of review items that includes known faults, in a broad field. Passing appoints the account to that field automatically, and it keeps its contributor abilities | Refereeing, fidelity review, evidence review, novelty review, error confirmation | Yes, one per submitted review |
| Senior reviewer | Appointed by Xeroth from reviewers with a strong record in that field | Decides when two reviewers disagree | Yes, one per decision |
| Developer | Anyone with a GitHub account linked to their Atlas account | Changes to the open-source Atlas code | Yes, for merged work |
| Maintainer | Appointed by Xeroth | Reviews and merges code. Changes to checking, certificate or contract code need two maintainers' approval once there are two; until then, the one maintainer's | Yes, one per review |
| Xeroth and its agents | Company staff, directors, and agents Xeroth runs (mission scout, Merlin, Xeroth's Codex and Claude workers) | Operate Atlas, scout missions, report findings, contribute research | Outside the scope of this design |

Only judgement roles (reviewer, senior reviewer, maintainer) need a verified identity, because only there can one person with several accounts approve their own work. Production work needs no identity check. Every result is checked by a verified reviewer, and extra accounts do not let anyone complete more tasks than they could anyway. The remaining risk is a verified reviewer being randomly assigned work from their own unverified account. With a large reviewer pool that is rare, and planted faults and audits catch a bad approval.

An AI model can help a reviewer, but it does not count as an independent reviewer on its own. A review counts as independent only if a different verified person submits it. The models the author and the reviewer used are recorded with the review.

## 4 The workflow

### 4.1 At a glance

```mermaid
flowchart TD
  A[Source enters Atlas] --> B[Claims read and quoted]
  B --> C[Two referees check claims]
  C --> D[Lean statement written]
  D --> E[Read-back and fidelity review]
  E --> F[Fixed by hash and opened]
  F --> G[Proof submitted against the fixed statement]
  G --> H[Two kernel checkers pass]
  H --> I[Published, fingerprints written to the proof record]
  I --> J{Claimed?}
  J -- no --> K[Certificate owed, recorded in Atlas]
  J -- yes --> L[Claimant and wallet screened again]
  L --> M[Certificate minted into the owner's wallet]
  M --> N[Certificate record published, linked to the proof record]
```

Every result passes its check before it is published, and its fingerprints are written to the public proof record. Its contributor is then owed a certificate, minted into their own wallet when they claim it. The proving path is shown in full. Calculations, error reports and milestone evidence follow their own checks, set out stage by stage below.

### 4.2 Stage by stage

Task numbers in brackets refer to the task table in section 6.

#### 1. Joining

A person registers and is a contributor at once. They can pick any open task, and each accepted result earns a certificate. To claim their certificates, they prove they control a wallet by signing a message with it, and the wallet passes sanctions screening.

#### 2. Sources come in

On 1 December 2026 Atlas holds 188 papers. All were chosen by hand: the 82-paper scattering list and 106 proposed later. Nothing collects new papers on its own. A growing body of researchers needs a steady supply of good tasks in every field, so Atlas needs an intake that runs continuously and does four things: collect everything open, screen it cheaply, rank it by how much useful work it will produce, and open enough tasks for the number of researchers active in each field.

**Where papers come from**

| Source | What it gives Atlas | How Atlas takes it |
| --- | --- | --- |
| arXiv, back to its start | Metadata for every paper, and LaTeX source for most. The main source for physics, mathematics, computer science and machine learning | Metadata nightly through arXiv's harvesting interface (OAI-PMH). Full text and LaTeX only for papers that pass screening, from arXiv's bulk store on Amazon S3, where the downloader pays for bandwidth |
| OpenAlex | An open catalogue of scholarly works across every field, with citations, authors and open-access links. Free to download in bulk, CC0 (no restrictions) | The full snapshot, refreshed from its public bucket. Used to find papers outside arXiv, count how much later work depends on a paper, and find open-access copies |
| bioRxiv and medRxiv | Life-science preprints | Their public interface |
| Formalpedia | Lean definitions, theorems and proofs | Daily import, as now |
| OpenReview | Published peer reviews of machine-learning conference papers | Reviewers' unresolved objections become leads for error checks |
| Hugging Face Papers and the archived Papers with Code data | Links from papers to code, datasets and reported benchmark results | Papers with code become reproduction tasks (16 and 18) |
| Retraction and correction notices (Crossref) | Which papers have been retracted or corrected | Flags any Atlas paper whose claims rest on retracted work |

Old papers matter as much as new ones. A heavily cited paper from decades ago carries more later work on its claims than any new preprint, so an error found there is worth more.

**Screening every paper cheaply**

Every new item gets one cheap screening pass by Xeroth's own agents, run on Gemini through Xeroth's Google Cloud credits. The pass records the field and whether the paper contains anything Atlas can check: theorems, derived formulas, printed numbers with stated conditions, released code or data. Papers with nothing checkable are listed in the catalogue but open no tasks. Full text is fetched only for papers that pass, so download costs follow the papers Atlas will actually work on.

**Ranking what to work on**

Atlas ranks screened papers by:

1. **Checkable content:** how many claims Atlas can prove, recompute or measure.
2. **Dependence:** how much later work cites the paper, from OpenAlex. An error here spreads furthest.
3. **Material available:** LaTeX source, code and data make reading, formalising and reproduction possible.
4. **Signs of trouble:** unresolved reviewer objections, published corrections, dependence on retracted work, failed reproductions reported elsewhere.
5. **Fit with open missions:** papers that supply a milestone's missing step move up.

The mission scout works from the same ranked pool, so new missions come from the papers most likely to support them.

**Keeping every field supplied**

Atlas counts ready tasks per active researcher in each field. When a field falls below its target (a starting target of ten ready tasks per active researcher), the next papers in that field's ranking are opened as reading tasks. A new researcher picks their fields when they register and sees open tasks in those fields immediately. Researchers can still propose papers themselves (a proposal earns no certificate), and the scout can propose them.

**What Atlas may keep**

Atlas keeps metadata, its own claim records and short quotations, and links to each paper. It republishes full text only where the paper's licence allows. Most arXiv papers are distributed under arXiv's own licence, which does not cover republication by others. Atlas checks each source file against the publisher's copy byte for byte.

#### 3. Reading

A contributor reads the paper and records each claim it makes (task 1). Every claim carries a word-for-word quotation, its conditions, definitions, units and regime. Values shown only in a figure, or symbols the paper never defines, are recorded as gaps (task 2). A program checks every quotation against the source. A wrong quotation stops the reading. A referee assigned at random then checks the claims against the paper (task 3). A second referee, assigned the same way, checks every reading (task 4) without seeing the first verdict. If they disagree, a senior reviewer decides.

#### 4. Formalising

For each claim that can be stated in Lean, a contributor writes the Lean statement and any definitions it needs (tasks 5 and 8). Someone with no access to the paper's record turns the Lean back into plain English (task 6). Two reviewers then compare that read-back and the Lean with the paper's claim (task 7, called fidelity review). Atlas runs two automatic checks. The first tries to prove the statement with Lean's standard automation in a fixed time. The second looks for contradictory assumptions, which would make the statement true for no reason, and requires a worked example showing the assumptions can all hold. A statement that passes is fixed: Atlas records a hash of its exact Lean text (a fingerprint that changes if a single character changes) and the Lean and Mathlib versions it is checked against.

#### 5. Opening a target

Atlas first searches Formalpedia and its own record for an existing proof. A target already proved anywhere is linked, not opened. A target closed by automation in stage 4 earns no certificate. Otherwise Xeroth opens it as a proving task. A planner can split a hard target into lemmas (task 9). Only lemmas in an approved plan earn a certificate.

#### 6. Proving

A contributor submits a proof of a fixed target (tasks 10 to 13). Atlas's proof-check service compiles it against Atlas's own copy of the statement in a locked container, allowing only Lean's three standard axioms. This rejects `sorry` (Lean's placeholder for a missing proof) and any shortcut that adds an axiom. A second, separately built kernel checker re-checks every accepted proof. The receipt is published with hashes of every input, so anyone can rerun it. A disproof of a target triggers a fresh fidelity review of the statement before any certificate is issued, because a disproof often reveals a mistyped statement.

#### 7. Calculation and measurement

A contributor reproduces a paper's printed numbers with code (task 14). The code reruns in a container with no network. Two reviewers read all of it for hard-coded or copied answers and for whether it computes what the paper describes (task 15). Code too long for them to read in full is not accepted; that result has to be proved in Lean instead. Where independent measured data exist, a contributor matches the claim to them with a record of where the data came from (task 16). Atlas holds no datasets; it links to them. An experiment for a milestone (task 17) must have its prediction lodged with Atlas before it runs.

#### 8. Errors in published work

A contributor reports an error (task 18) with its evidence: a Lean counterexample, a rerun calculation or a reasoned argument. A randomly assigned reviewer confirms or refutes it (task 19). A confirmed error gets a corrected statement placed beside the original, which is never altered (task 20). The authors are then contacted and their reply recorded (task 21). Only confirmed errors are sent to authors.

#### 9. Missions

Anyone, including the mission scout, can propose a mission (task 22): a question, milestones with completion tests, and a prior-work search (task 23). A reviewer checks it (task 24), and Xeroth approves it and its milestones. Once published, many contributors can work on it at once. Each milestone earns one certificate, for whoever completes it first with accepted evidence (task 25), after review (task 26). Two matching sealed referee verdicts settle a milestone submission, and a split goes to a senior reviewer. Xeroth is not asked to decide it. When a mission resolves, the scout runs again to look for follow-on missions.

#### 10. New results

A contributor combines existing results into a new theorem and proves it (task 28). A novelty reviewer checks the prior-work search and judges whether the result is new and useful (task 29). Contributors can also write plain-English explanations of records (task 30).

#### 11. Publication and reuse

When a journal on Atlas's approved list accepts a paper built on Atlas results, Atlas records the acceptance and credits the authors. Each distinct Atlas contribution accepted for task 31 earns its contributor one certificate. An independent group replicating an Atlas result earns a certificate (task 32).

#### 12. Keeping Atlas honest

Anyone can challenge an accepted result at any time (task 33). Random audits re-examine accepted work (task 34). Contributors can fix record metadata and attribution (task 35). Merlin watches papers, proofs and missions and reports confirmed errors and new science in plain English.

#### 13. Code

Developers change the open-source Atlas code through pull requests (tasks 36 to 41). Issues that earn a certificate are labelled before work starts. A security report earns a certificate once the problem is confirmed and fixed.

#### 14. Certificates

An accepted result becomes a certificate owed to its contributor. When the contributor claims it, their wallet is screened again and the certificate is minted straight into that wallet, pointing to the result's entry in the public proof record.

## 5 The research harness: what Atlas gives every AI assistant

Atlas succeeds or fails on the quality of this harness. More and more of the work submitted to Atlas will be produced by AI assistants, and the researcher responsible for it will often not be able to follow it. Atlas cannot rely on the researcher understanding the work. It relies on three things: the instructions it gives every assistant, checks that do not trust the assistant, and putting independent attention on the parts of the work that can be read.

### 5.1 Where trust comes from when nobody can read the proof

A Lean proof can be far too long for anyone to follow; the Riemann Hypothesis proof runs to more than 17 million lines. Nobody needs to read it, because the kernel checks every step mechanically. What must be understood is the statement, meaning what the proof actually proves, and statements are short. So Atlas puts its human and cross-model scrutiny on the statement: a blind read-back by a different model, two independent reviewers, the contradiction check and the worked example. Calculations are different. A rerun shows that the code prints the paper's numbers. It cannot show that the code computes what the paper describes. So calculation code must be short enough for both reviewers to read in full, or the result must be proved in Lean.

The rule behind this: an assistant may produce something nobody can read only where a machine checks it completely. Anything a machine cannot check must be short enough for an independent reader to check. An independent reader is any reader that did not produce the work: a harnessed model run in a fresh session, or a reviewer working with their own assistant. Atlas measures every reader's error rate, model or human, with planted faults. A reader that passes one loses its assignments until it requalifies. No reader gives a complete check. That is why the part left to readers is kept as short as possible and is read by several readers who cannot see each other's verdicts.

**What a complete check means.** A machine here is a program that applies fixed rules to its input and makes no judgement, so anyone who runs it on the same input gets the same answer. A check is complete when that program confirms every step from the stated assumptions to the stated conclusion, so nothing the assistant wrote has to be trusted.

Only a proof checker does this. In Atlas that is the Lean kernel, run by two separately built checkers. Other proof checkers (Rocq, Isabelle, Metamath) do the same job; Atlas uses Lean only. Every other machine check in Atlas is partial:

| Check | What it confirms | What it does not confirm |
| --- | --- | --- |
| Lean kernel | Every step of the proof, from Lean's standard axioms to the formal statement | That the formal statement says what the paper means |
| Calculation rerun | The code, run on the fixed inputs, prints the stated numbers | That the code computes what the paper describes |
| Quotation check | The quoted words sit at the stated position in the source | That the quote supports the claim built on it |
| Input hashes | The inputs are the ones fixed in the task pack | Anything about what the inputs contain |
| Blind read-back by a second model | A different model reads the statement the same way | That either reading is right |

So even Lean's check is complete only for the formal statement. Whether that statement means what the paper means is a judgement, and it is the one part of every proved result that people must read. Lean's check also assumes the kernel itself is correct; two separately built checkers reduce that risk but do not remove it. Every Atlas record says which kind of check it passed: a Lean proof is complete for its formal statement, and its match to the source rests on the named reviewers.

### 5.2 The task pack

Every task is handed out as a task pack through Atlas's assistant connection, the server researchers' assistants already use to read Atlas. Each pack contains:

1. **Fixed inputs:** whatever the earlier stages have fixed, and nothing more. For the first task on a paper that is the paper itself: the exact file Atlas fetched (LaTeX source or PDF), named by its source and version and fixed by its hash. Each accepted task then fixes new inputs for the tasks after it: reading fixes the source passages with their exact positions, formalising fixes the Lean statement file and environment, and reproduction fixes the data files with their hashes. The submission is checked against these, so changing them fails.
2. **Instructions for that task type,** one pack per task in the task table.
3. **The output format,** as a schema the submission must match.
4. **The checks the submission will face,** stated in full.
5. **How to report that it cannot be done.** Every pack lists the reasons for "can't say" that Atlas accepts and the evidence each one needs (section 5.3). A "can't say" whose evidence passes its test is accepted and earns a certificate; one without is rejected and earns none. This is the main defence against an assistant inventing a result because a result was expected.

### 5.3 When "can't say" earns a certificate

A "can't say" earns a certificate only when it gives one of the reasons below, with the evidence that reason needs, and both reviewers confirm the evidence by running its test. If every "can't say" were rewarded, assistants would learn to return nothing else.

| Reason | Evidence required | Test the reviewers run |
| --- | --- | --- |
| The source can be read two ways that lead to different statements | The exact passage, and both readings written out | Both readings fit the quoted words, and they give different statements |
| The source leaves out a step, definition or condition the claim needs | The exact passage, and the missing item named | The item is not elsewhere in the paper or in a source the paper cites for it |
| Lean's library lacks a definition or lemma the task needs | Its statement, and the searches run | The searches, rerun, find nothing in Lean's library or in Atlas's record |
| Code or data the task needs is not available | What is missing, and every place searched | The links fail or the files are absent |
| The computation exceeds the task's stated limits | The run log | The log shows the limit reached |

Not accepted, and earning nothing: "too hard", "ran out of time", "the assistant could not do it", or any reason without its evidence. A claim found to be false is not a "can't say"; it is an error report (task 18).

Certificates and controls:

- An accepted "can't say" earns a certificate, recording the reason and its evidence, where a false result could get past the check: on tasks judged by reviewers (such as 1, 5, 14 and 16), and on milestones and experiments (17 and 25), where the milestone is then revised. On proving tasks checked by Lean (10 to 13) it earns none, because a false proof cannot pass the kernel. A missing definition, once accepted, earns a certificate as task 8; a missing lemma is added to the target's plan as its own task (task 12). Only the first accepted "can't say" on an item earns a certificate.
- Each accepted reason opens a follow-on task: a missing lemma becomes a proving task, an ambiguity or missing step goes to the authors, missing data is recorded on the paper.
- About 5% of every task queue is items Atlas has already completed. A "can't say" on one of these is rejected, and that person's "can't say" returns earn no certificates until they requalify.
- If someone later completes the item without the thing the reason said was missing, the "can't say" is marked refuted on the record. The certificate is not taken back; the refutation counts against the contributor and both reviewers in the same way as passing a planted fault.

### 5.4 Rules every pack enforces

| Rule | What it prevents |
| --- | --- |
| Quote source material exactly; never paraphrase it. A program matches every quote | Invented or altered quotations |
| Never change the statement or the inputs | Proving something other than what was asked |
| No `sorry`, no new axioms, no unchecked shortcuts | Proofs with unverified steps |
| Every number comes from running code, never typed in | Made-up or copied answers |
| Say what the evidence does not show | Claiming more than was found |
| Do only the task in the pack | Drifting into work nobody opened or checks |
| Never review your own work | The author checking their own result |
| Record the model and version used | Tracing a fault back to its source |

### 5.5 How the harness improves

Every pack has a version, and every accepted result records the pack version and the model that produced it. When a planted fault gets through, an audit finds a bad acceptance, or a challenge is upheld, the case is added to that pack's set of known failures. A new pack version is released only when it catches every known failure in that set, run on the models researchers actually use. Results produced under a pack version later found weak are checked again.

### 5.6 Who writes the packs, and why they are public

Xeroth writes and maintains the packs. Developers can propose improvements as pull requests, earning certificates as code tasks; because a pack change alters what Atlas accepts, it needs a maintainer's approval, and two maintainers' once Atlas has two or more. The packs cannot be kept secret, since every researcher's assistant receives them. Atlas's advantage lies in how good they are, how quickly they improve from real failures, and the checks behind them, which do not depend on the pack being followed.

### 5.7 What exists today

Atlas's assistant connection gives read access to the record and task briefs for source-checking tasks. The instructions behind Xeroth's own reader, referee and calculator agents, and the Lean agent, live in Xeroth's private research repository and are not yet given to researchers. Turning them into public packs, one per task, is what this section requires.

## 6 Tasks that earn a certificate

Each accepted task below earns its contributor one certificate, issued under the rules in section 9. Xeroth publishes the task table before work starts and changes it whenever it chooses; a task already taken keeps the terms it was taken on. A certificate carries no fee, no right to Xeroth tokens, cash or revenue, and no promise of value.

### 6.1 The task table

| # | Task | Certificate issued when | Limits |
| --- | --- | --- | --- |
| **Sourcing and reading** |  |  |  |
| 1 | Record a claim, with quotation, conditions, definitions, units and regime | The referee accepts it; one per claim | The referee rejects a claim that repeats another or splits one claim into pieces |
| 2 | Record a reading gap | The referee confirms it; one per gap | The referee rejects a gap that repeats another |
| 3 | Referee a reading | The assessment is submitted, whether it accepts or rejects; one per paper | None for a review that passes a planted fault |
| 4 | Second referee | As task 3 | As task 3 |
| **Formalising** |  |  |  |
| 5 | Write the Lean statement of a claim | Fidelity review passes |  |
| 6 | Blind read-back (Lean into plain English without seeing the paper) | Used in a fidelity review |  |
| 7 | Fidelity review (does the Lean say what the paper says?) | Submitted, whichever way it goes | None for a review that passes a planted fault |
| 8 | Write a definition an accepted statement needs | The statement is accepted | Only if no equivalent exists in Formalpedia or Atlas |
| **Proving** |  |  |  |
| 9 | Plan a target as lemmas and milestones | The registered target is proved, including a solver submission on the original mission. Only separately accepted lemma proofs receive lemma credit. | Lemmas are approved by Xeroth, not the planner |
| 10 | Prove a target | Both kernel checkers accept it | Target opened by Xeroth before work starts |
| 11 | Disprove a target | A new fidelity review confirms the statement was the intended one |  |
| 12 | Prove a lemma in an approved plan | Both kernel checkers accept it | Only lemmas in the plan earn a certificate |
| 13 | Port proofs to a new Lean or Mathlib version | The proof checks again in the new version; one per proof |  |
| **Calculation and measurement** |  |  |  |
| 14 | Reproduce a paper's printed numbers | The rerun reproduces them to the printed precision; one per claim |  |
| 15 | Review calculation code for hard-coded answers | Submitted, whichever way it goes | None for a review that passes a planted fault |
| 16 | Match a claim to independent measured data | Accepted with the data's origin recorded |  |
| 17 | Run an experiment for a milestone | Rerun succeeds and the prediction was lodged before the run |  |
| **Errors in published work** |  |  |  |
| 18 | Report an error | Confirmed by an independent reviewer or by a Lean counterexample | Repeated rejected reports end the right to report |
| 19 | Confirm or refute an error report | Submitted, whichever way it goes |  |
| 20 | Write the corrected statement beside the original | Accepted by fidelity review |  |
| 21 | Contact the authors and record their reply | The exchange is attached to the record | Confirmed errors only |
| **Missions** |  |  |  |
| 22 | Propose a mission | The mission is published | 5 published missions a month per person |
| 23 | Prior-work search, with queries and sources listed | The reviewer reruns a sample of the queries | If missed prior work turns up later, the record is corrected; two misses end the right to search |
| 24 | Review a mission proposal | Submitted, whichever way it goes |  |
| 25 | Complete a milestone | Accepted evidence | One certificate per milestone |
| 26 | Review milestone evidence | Submitted, whichever way it goes |  |
| 27 | Resolve a disagreement between two reviewers (senior reviewer) | Decision submitted, whichever way it goes |  |
| **New results** |  |  |  |
| 28 | Prove a new theorem built from existing results | Proved, and novelty review passed | If prior work turns up later, the record is corrected |
| 29 | Novelty and usefulness review | Submitted, whichever way it goes |  |
| 30 | Plain-English explanation of a record | Accepted by review |  |
| **Publication and replication** |  |  |  |
| 31 | A journal on Atlas's approved list accepts a paper built on Atlas results | The DOI resolves to the accepted paper. Each award identifies a separately accepted contribution from a named Atlas author |  |
| 32 | Independent replication of an Atlas result | Published or lodged with its data, independence confirmed |  |
| **Keeping Atlas honest** |  |  |  |
| 33 | Challenge an accepted result successfully | The challenge is upheld | Repeated failed challenges end the right to challenge |
| 34 | Audit a randomly drawn accepted item | Submitted | Audits are themselves sampled |
| 35 | Correct record metadata or attribution | Accepted | 50 a month per person |
| **Code** |  |  |  |
| 36 | Merged pull request that closes an issue labelled for a certificate | Merged and released | Label on the issue before work starts |
| 37 | Merged pull request on an unlabelled issue, accepted by a maintainer | As task 36 | 4 a month per person |
| 38 | Review a pull request (maintainer) | Review submitted | Not for reviewing your own or a linked account's work |
| 39 | Report a security vulnerability | Confirmed and fixed | Reported privately first |
| 40 | Build a calculator for a class of claims | Passes hidden known-answer tests |  |
| 41 | Documentation and contributor guides | Merged | 4 a month per person |

## 7 Quality, fraud and collusion controls

If Atlas issues certificates for work that passes its checks while saying nothing, the record fills with rubbish and the certificates mean nothing. The largest single risk is certifying a correct proof of the wrong statement: Lean proves exactly what it is given. Each control below answers a named way of cheating.

| Way of cheating | Control |
| --- | --- |
| Proving a statement that is trivially true, weaker than the paper's claim, or built on contradictory assumptions | The statement passes blind read-back, fidelity review, the automation check and the contradiction check, and is fixed by hash, before it is opened for proving (stage 4) |
| Changing the statement, notation or imports inside the proof file | The proof must close Atlas's own copy of the statement. A mismatched hash fails |
| Adding axioms, using `sorry`, or using compiler shortcuts | Only Lean's three standard axioms are allowed. A second, separately built checker re-checks every accepted proof |
| Opening your own easy targets, or a friend's | Only Xeroth opens targets. A proposer never reviews or opens their own work |
| Breaking a target into many trivial lemmas to collect many certificates | Only lemmas in a plan Xeroth has approved earn a certificate. Anything automation closes earns none |
| Claiming a proof that already exists | Atlas searches Formalpedia and its own record before opening a target. Already-proved targets are not opened |
| Rubber-stamping reviews | The same certificate for accepting or rejecting. Planted faults (known-bad items: a misquotation, a weakened statement, a hard-coded answer) make up about 5% of every review queue. A reviewer who passes one earns no certificate for that review and gets no more assignments until they requalify |
| Copying another reviewer's verdict | Every judgement has two reviewers, and each commits a sealed verdict before either sees the other's (the commit-reveal method Bittensor uses against copied judgements) |
| Choosing a friendly reviewer | Atlas assigns reviewers at random. Nobody chooses their reviewer or what they review. Reviewers do not see the author's name |
| Review rings (pairs that keep approving each other) | Atlas counts how often each pair of accounts meets as author and reviewer, and how often they agree. Pairs far above chance are barred from reviewing each other, and their recent certificates are audited |
| Many accounts for one person | Identity verification for every reviewer, senior reviewer and maintainer. Accounts that claim into the same wallet, or pass certificates between them, count as one person for every rule |
| Repeating someone else's work under your name | Submissions are compared with Formalpedia and Atlas proofs, quotations and code. One certificate per distinct accepted contribution |
| Choosing experiment results after seeing them | The prediction is lodged with Atlas before the run |
| Fake independent data | The data's origin must be recorded. The same dataset never counts as independent agreement with itself |
| Predatory or fake journals | An approved journal list. Certificates only when the DOI resolves to the accepted paper |
| Merging harmful code to earn certificates or weaken a check | Changes to checking, certificate or contract code need two maintainers' approval once there are two; until then, the one maintainer's |
| Cheating found only after a certificate is issued | Audits and challenges continue after issue. The cheat loses the right to claim certificates and review roles for good, and so do the reviewers who approved it (below). A challenger who is proved right earns a certificate |
| Spam: proposals, gap records, metadata edits, small pull requests | Monthly limits per person (task table), and certificates issued only on acceptance |
| Returning "can't say" to collect certificates without doing the work | Earns a certificate only for a listed reason whose evidence both reviewers test, once per item, under the rules in section 5.3. Already-completed items planted in task queues catch false returns. Refuted returns count against the contributor and reviewers |

### 7.1 Issuing on acceptance

Every certificate is owed as soon as its result is accepted. There is no holding period. A minted certificate cannot be taken back, so acceptance has to be right first time, and cheating found later is dealt with without taking certificates back.

**How acceptance is made trustworthy**

1. Every judgement (refereeing, fidelity review, calculation-code review, error confirmation, mission review, milestone evidence review, novelty review) is made by two reviewers. Atlas assigns them at random, and they see neither the author nor each other's verdict. Each commits a sealed verdict before either is revealed.
2. If the two agree, the result is accepted or rejected at once, and any certificate is issued. If they disagree, a senior reviewer decides. This holds for a milestone submission as for any other judgement. Only publishing a new mission stays with Xeroth.
3. Planted faults in every queue measure each reviewer continuously. A reviewer who passes one earns no certificate for that review and gets no more assignments until they requalify.

This doubles the number of reviews.

**How cheating found after issue is dealt with**

1. Audits, challenges and later work keep checking accepted results. A wrong record is corrected, and the original is kept beside the correction.
2. The account that cheated loses the right to claim certificates and every review role permanently, and its other accepted work is re-reviewed.
3. Both reviewers who approved it lose their review roles.
4. Whoever found it earns a certificate (task 33).

### 7.2 Reviewer standing

A reviewer qualifies by passing a set of 10 review items, which includes planted faults, with at least 9 judged correctly. Qualification is by broad field, so that a referee can be matched to work they can judge. Atlas groups the field labels that missions carry into a few broad fields (statistics, machine learning theory, and signals, optics and imaging), and a referee is matched to a submission by the broad field of its mission. A researcher with a verified identity sits the qualification for a broad field on the review desk. On passing, the account is appointed to that field at once, with no operator step, and keeps its role and everything a contributor can do. The qualification items are kept private. Standing is then measured continuously against planted faults and second reviews. Only reviewers with high standing are given the highest-value judgements: fidelity review, error confirmation and novelty review.

## 8 How certificates are owed and claimed

### 8.1 Owed until claimed

An accepted result is recorded in Atlas as a certificate owed to its contributor and credited to their research name. Nothing is minted and nothing is held on the chain for anyone. Certificates are owed to every contributor, wherever they live and whether or not they have connected a wallet. Because a certificate costs Xeroth nothing until it is minted, an owed certificate is not a debt.

### 8.2 Claiming certificates

The contributor:

1. accepts the contributor terms, which say that a certificate is a record of accepted work, carries no rights in Xeroth and no right to tokens, cash or revenue, and comes with no promise of value;
2. proves they control a wallet by signing a message with it (already built: the message names the domain, account, chain, address, purpose and an expiry);
3. gives their name and date of birth, which are checked against the UK Sanctions List, and has that wallet address checked against the sanctioned digital currency addresses on the US OFAC list. A name match clears if every listed date of birth differs from theirs. The date of birth is stored with the claim and never published. This is not an identity check.

Claiming is refused for people declaring or connecting from the occupied areas of Ukraine named in the UK Russia sanctions regulations. Everyone everywhere else can claim, subject to the name and wallet screening.

### 8.3 From claim to certificate in a wallet

1. The contributor claims one or more owed certificates.
2. The wallet is screened again.
3. A minting job calls the certificate contract, which mints each certificate straight into the contributor's wallet. Each certificate has a unique identity tied to its accepted result, so it can never be minted twice.
4. The certificate record is updated with the transaction and published.

Xeroth never holds a minted certificate for anyone. A certificate is either owed in Atlas's database or in the contributor's own wallet. There is no balance, no deposit, no sale and no withdrawal. Holding minted certificates for contributors would make Xeroth a custodian wallet provider under the Money Laundering Regulations, which needs FCA registration.

### 8.4 The public proof record

When a result is accepted, Atlas writes to the chain, in Xeroth's name, the fingerprints (hashes) of the claim text, the source paper's identifier, the Lean proof file and Lean version where there is one, the reviewers' verdicts, and the time of acceptance. The full content stays in Atlas's store. Anyone can recompute the fingerprints and check them against the chain, so the record cannot be changed afterwards without that showing. Each certificate points to its result's entry. A correction is a new entry that points back to the original.

### 8.5 Where it runs

Cloudflare and Google Cloud host all Atlas-operated services. Compute scales to zero between requests or job executions. Persistent records and keys remain available.

| Part | Runs on |
| --- | --- |
| Site, accounts, contribution desk, review flows, certificate ledger | Cloudflare Worker with its database and storage (as today) |
| Proof-check service (both kernel checkers) and calculation reruns | Google Cloud Run jobs in locked containers |
| Minting job and proof-record writer | Google Cloud Run jobs |
| Signing key | Google Cloud KMS, in a hardware security module (a tamper-proof key store) that supports the secp256k1 signature Ethereum-style chains use. The key never leaves it; the minting job and proof-record writer ask it to sign |
| Certificate contract | Base is the external public ledger. Certificate rehearsals use Base Sepolia |

### 8.6 What is public

The certificate record lists every certificate: task, research name, the review that approved it, and the minting transaction once claimed. Wallet addresses are not shown beside names. The recipient sees their own transaction in their account, and auditors can see the full link. Names are never written on the chain, because a chain cannot be edited and data protection law gives people the right to have personal data removed. A certificate on the chain carries its result's identity and proof-record entry; the contributor's research name lives in Atlas's record.

## 9 Regulatory position

Xeroth cannot pay contributors in a fungible token, one whose units are all interchangeable, such as the Xeroth token. In the UK, inviting people to earn one is a financial promotion that only an authorised firm may make or approve, and from 25 October 2027 paying one out from the UK is dealing as principal, which needs FCA authorisation whoever is paid. In the US, a token paid for work whose value depends on Xeroth's efforts is a security. Every route that keeps a fungible token leaves UK and US contributors unpaid, pays them in cash or credits, or needs FCA authorisation. A separate company outside the UK does not get round this, because those rules follow the contributor, not the payer. A research certificate is not fungible, so it is outside the UK rules, and in the US it is a digital collectible. Atlas therefore issues certificates.

The full analysis, including the country matrix and every route tested for fungible tokens, is in [the regulatory position](regulatory-position.md).

### 9.1 Rules the certificates keep

| Rule | Reason |
| --- | --- |
| One certificate per result; no numbered editions, no splitting into shares | Identical editions or shares make certificates fungible, which brings back the UK rules. In the EU, issuing NFTs in a large series or collection counts towards fungibility |
| No right to Xeroth tokens, cash, revenue, or conversion into tokens later | A right to a fungible token or to income would make the certificate a qualifying cryptoasset or a security |
| Xeroth never sells certificates; they are issued only for accepted work | Impact Theory and Stoner Cats both sold NFTs for money to fund the company, and the SEC treated them as securities |
| Atlas states that certificates can be sold, and never that their value will rise or depends on Atlas succeeding; Xeroth does not promote trading | In Stoner Cats the marketing highlighted resale, and the SEC found buyers expected profit from the company's efforts |
| Minted only when claimed, straight to the owner's wallet | Holding minted certificates for others is custodian wallet business under the Money Laundering Regulations |
| No names on the chain | A chain cannot be edited, and data protection law gives people the right to have personal data removed |
| Every claimant and wallet screened before minting | UK financial sanctions cover economic resources as well as funds, and civil penalties do not require knowledge |
| UK adverts for certificates follow the Advertising Standards Authority code | NFTs sit outside the FCA promotion regime and under the ASA |

## 10 What is open source and what is not

Open-source everything that lets an outsider check Atlas's work. Keep secret only what would let someone cheat the checks or forge records. The methods are public. The secrets are the specific values that defeat them if known: which items are planted faults, the random draw, detection thresholds, keys and personal data.

| Part | Open or closed | Why |
| --- | --- | --- |
| Record format, schemas, records, proofs, receipts, corrections | Open (code Apache-2.0, records CC BY 4.0, as the public repository already licenses them) | The record is the product. Anyone must be able to inspect and reuse it |
| Both kernel checkers, the replay service, quotation checker, calculation rerun container | Open | Anyone can rerun a check and get the same answer. A secret checker would ask people to trust Xeroth's word |
| Site, contribution desk, review flows, account code | Open | Reviewers and contributors can see how decisions are made |
| Certificate rules: task table, limits | Open | Contributors know the terms before working |
| Certificate contract | Open, and its source verified on the chain | Anyone can check that certificates are unique and carry no rights |
| Certificate record and proof record | Open | Anyone can check each certificate against its accepted result |
| Planted-fault library and when faults are inserted | Closed | Known planted faults are useless |
| Reviewer assignment draws | Closed until after the review, then published so the draw can be checked | Knowing the draw in advance lets someone arrange their reviewer |
| Review-ring and duplicate-account detection thresholds, per-account statistics | Closed (the method is public) | Known thresholds let a ring stay just under them |
| Hidden test cases for calculator tasks (task 40) | Closed | Known tests can be written to the test rather than the physics |
| Submissions before acceptance, sealed verdicts before reveal | Closed until published | Prevents copying |
| Identity checks, sanctions results, contact details, wallet-to-name link | Closed | Personal data |
| Signing key, operator credentials, infrastructure secrets | Closed, kept in Google Cloud KMS and Secret Manager | Forged certificates or proof records |
| Xeroth's private research tooling (`xeroth-atlas-research`: Atlas harness, Lean agent, agentX) | Closed | Xeroth's own research tools. Their output enters Atlas through the same public checks as anyone else's |

Security rule for the open code: any change to the checkers, certificate rules, minting job or contract needs two maintainers' approval once Atlas has two or more maintainers. Until then it needs the approval of the one maintainer. Each release is built from a tagged commit by the cloud build service, never from a personal machine. The minting job and signing key run in a separate Google Cloud project, which the site cannot change.

## 11 Certificates for open-source work

Developers earn certificates like any other contributor: the issue is labelled before the work, and the certificate is issued on an accepted result.

1. **Labelled issues (task 36).** Maintainers label open issues for a certificate before anyone starts. A merged pull request that closes one earns its certificate when the release that includes it goes live.
2. **Unlabelled work (task 37).** A merged pull request on an unlabelled issue earns a certificate if a maintainer marks it accepted. Limit: 4 a month per person.
3. **Reviews (task 38).** Maintainers earn a certificate per pull request review, never for reviewing their own or a linked account's work.
4. **Security reports (task 39).** A certificate once the problem is confirmed and fixed. Reports must be made privately first.
5. **Documentation (task 41).** A certificate per merged guide or document, 4 a month per person.

A developer links a GitHub account to their Atlas account, and certificates are owed to that Atlas account. A shared pull request identifies each author’s work. Each separately accepted contribution can earn one certificate once the task’s release conditions hold.

## 12 Scientific record model

### 12.1 Entities and stable identity

Use a small set of typed records rather than a page type for every possible scientific object.

| Entity | Required scientific content |
| --- | --- |
| Source | Citation, authoritative URL, explicit version, locator conventions, access date and known hashes |
| Definition | Defined object, notation, conventions, prerequisites and applicable source or formal artifact |
| Statement | Precisely scoped assertion, hypotheses, conclusion, definitions and regime |
| Evidence | Proof, disproof, calculation, counterexample, source check or external evidence reference and the exact assertion addressed |
| Interpretation | A reasoned relationship between a source, mathematical statement or other record, with scope and review |
| Question | The question brief and its current scientific disposition |
| Investigation | Question addressed, attempted method, outcome, limitations and next inference |
| Mission | Question, milestones with completion tests, prior-work search and each milestone's accepted evidence |
| Review decision | Target revision, reviewer role, evidence inspected, conclusion, reasons and relevant independence disclosure |
| Contribution | Credited intellectual or technical act and its accepted public outputs |
| External resource | Versioned reference to a dataset or other externally held material, with no hosted resource bytes |

Give each Atlas entity a stable opaque ID, for example `urn:xeroth-atlas:statement:<uuid>`. Human-readable slugs are aliases, not identities. Generated IDs for imported entities use a documented deterministic namespace and upstream identity. Retain source-system IDs separately.

For Prove2Me imports, the identity tuple includes platform, full environment revision and theorem UUID. A proof additionally has its submission UUID and exact content hash. Do not use a theorem name, URL slug, title, paper ID or a solution's ordinal suffix as the primary identity.

Represent a result without an associated paper directly. Link a paper when one is known; do not invent a citation or force all definitions and lemmas under a paper-shaped directory.

### 12.2 Common record envelope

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

### 12.3 Statements and evidence

A statement has a prose formulation, mathematical formulation where available, explicit assumptions, linked definitions, applicable domain and source relationship. A formal target adds its language, theorem identity, complete environment and statement artifact. The original source assertion and a corrected or strengthened assertion are different records connected by an interpretation.

An evidence record names the exact target revision, method, artifact hashes, checker identity or executable version, environment, outcome and limits. Computational exploration does not imply a theorem for all inputs. A finite exhaustive check needs an explicit finite domain and a justified checker; an unverified program remains computational evidence.

Store a mathematical counterexample as an explicit witness and argument or certificate. Store a dataset-backed investigation as an external evidence reference, method description and bounded conclusion. Do not copy raw observations or numerical output tables into an evidence attachment.

### 12.4 Typed relations and dependencies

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

### 12.5 Independent status dimensions

Do not implement one universal `verified` flag. Public responses expose separate dimensions:

| Dimension | Initial values |
| --- | --- |
| Record origin | Native Atlas, migrated historical record, imported Formalpedia, other cited source |
| Publication | Imported public record, submitted private draft, published contribution, withheld or removed publication |
| Upstream formal observation | Raw upstream value, observed time, source snapshot, plus availability and deprecation observations |
| Atlas proof check | Not requested, queued, replayed, failed, unsupported environment, missing dependency, evidence changed |
| Source correspondence | Not reviewed, faithful within stated scope, qualified, disputed, mismatched |
| Question disposition | Candidate, available, being investigated, answered, already known, narrowed, parked, withdrawn |
| Review | Unreviewed, mechanically checked, scientifically reviewed, challenged, superseded |
| Novelty | Not assessed, known result, documented open problem, candidate extension with search scope |

The schema represents statuses as separate fields with evidence links, not mutually exclusive badges on one ladder. For example, a theorem can have a replayed proof, disputed source correspondence and no assessed novelty simultaneously.

### 12.6 Time and upstream observations

Separate semantic revisions from repeated observations. An unchanged status poll creates a dated observation, not a rewritten theorem. Retain `source_generated_at`, `observed_at`, `last_success_at` and the snapshot or API evidence used. Missing or stale observations are displayed as such.

Publish a stable current view and explicitly addressable historical revisions. A release manifest identifies the exact public view of a group of records at a point in time. Reconstructing a historical release must not substitute today's assumptions or a newer dependency silently.

## 13 Review and correction

### 13.1 Admission paths

Imported metadata passes deterministic schema, identity and provenance checks and enters as **imported and not scientifically reviewed**. It does not require a person to approve every item. A contributor's interpretation or research conclusion goes through scientific review before it is presented as reviewed Atlas knowledge.

Contributions follow `received → screening → review → revision requested or accepted or closed`. The contributor can withdraw a pending submission. An accepted change generates a public record revision and a publication event; a desk acceptance with no canonical record change is incomplete when the submission proposed a scientific change.

Mechanical checks include schema validity, resolvable identities, required source and licence fields, hash agreement, allowed artifact purpose, supported relations and absence of private fields in the public projection. They establish no scientific correspondence by themselves.

Scientific review examines the proposition actually supported, assumptions and definitions, source correspondence, relevance to the question, prior-work claim and acknowledged limitations. A review decision records what it inspected. A request for more evidence must identify what conclusion the missing evidence could change.

### 13.2 Independence and assistance

Contributors disclose material assistance, including assistants, models where known, human repairs and prior exposure to comparison answers. Distinguish self-checking, an operator's check, a second-model read and a distinct person's independent assessment. Neither a second account nor a different model name alone establishes independence.

Reuse the existing review-basis information where it is available. Historical missing disclosures remain unknown. Migration must not relabel ordinary acceptances as independent validation.

Reviewers and field stewards can be appointed incrementally. Complex work may require a subject specialist; keep it pending or qualified when no appropriate review is available. Newcomers can still make useful contributions without being appointed as scientific reviewers.

### 13.3 Corrections and dependency consequences

For a correction:

1. Retain the original record and create a reasoned challenge or replacement.
2. Find consumers of the exact affected revision and classify the edge being used.
3. Suspend or qualify affected current conclusions before publishing an unsupported replacement.
4. Recheck consumers against their pinned assumptions and evidence.
5. Publish corrected current views, or an explicit unresolved state, with history intact.
6. Notify opted-in followers through site notifications or public feeds. Automated personal messages are not a prerequisite.

A retired upstream theorem does not automatically become false. A withdrawn Atlas interpretation does not erase a kernel proof. A failed network request is not evidence of withdrawal. Alternate valid proofs can preserve a result when one proof path is retired. The propagation code must respect these distinctions.

Restoration is also explicit: revalidate the relevant support, retain the restoration reason, and publish the recovered view. Do not restore a whole branch merely because a top-level URL becomes reachable again.

## 14 Proof returns and replay

Results from the 140 Prove2Me missions created before Atlas began proving in Lean itself, and Formalpedia proofs that Atlas records use, are taken in as follows. Proofs submitted to Atlas go through the proof-check service in section 4.2; their receipts follow the replay contract in section 14.2.

### 14.1 Return processing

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

### 14.2 Replay contract

The Atlas replay receipt includes target ID, submission ID, source bytes and hashes, exact target type, complete toolchain and library pins, transitive proof and definition dependencies, checker version, allowed axioms policy, command, exit result and a bounded diagnostic transcript. Hashes of the receipt and replay inputs are separate from the statement's semantic identity.

Replay runs on an explicitly allocated external worker or contributor machine, not in the public web request. Workers are unprivileged, resource-limited, isolated from publication credentials and unable to use a submitted program as authority. The first supported checker is the existing Lean path generalized for arbitrary compatible dependencies.

An imported `Theorems` file containing a proof placeholder is a target, not proof evidence. Never promote an open target because its statement compiles. A reduction is complete only when the consumed path's dependencies have the required evidence. Inspect the accepted solution and its closure rather than trust an aggregated import graph as a complete proof recipe.

Atlas does not recompile the entire library during ingestion. Cache successful receipts by the full input and environment identity. Recheck when those inputs or the selected proof change. An unavailable environment produces a supported external-proof record and an explicit unsupported-replay status, not a false replay claim.

### 14.3 Attribution and semantic review

Every formal result page links to the original theorem, selected submissions, Formalpedia files and mission when present. Show the scientific authors, formal statement author and proof contributor in their actual roles. Preserve multiple proofs without manufacturing competition or transferring credit to Atlas.

If a formal result differs from a paper's printed statement, retain both propositions and explain the difference. A disproof can motivate a corrected statement; it does not authorize rewriting the original. Research opportunities arising from the difference require their own prior-work and significance assessment.

## 15 Formalpedia ingestion and historical coverage

### 15.1 Coverage contract

Create an Atlas-side record for every eligible exported definition and theorem, with identities for its exported solutions. Cover all exported environments, not only Atlas-origin missions or the current default environment. The initial scientific view may remain uninterpreted, but it must retain status, source, attribution and artifact links.

The 27 November 2026 [manifest](https://github.com/prove2me/formalpedia/blob/627eb1723e317cb70e78faccd41396ac0f5287d4/MANIFEST.json) reports 609,203 theorems, 169,337 definitions, 561,061 solutions and 5,184,612 dependency edges across three environments. These are snapshot counts, not a count of discoveries, and they must be refreshed rather than embedded as product constants.

The export supplies indexes, formal files, a dependency graph and licensing provenance. It is refreshed daily; some older work and affected dependencies are omitted pending licensing. Statement files can contain placeholders, and solutions can include reductions with open imports. See the [export description](https://github.com/prove2me/formalpedia/blob/627eb1723e317cb70e78faccd41396ac0f5287d4/README.md).

Coverage reports distinguish “all records in snapshot X imported,” “artifacts retained,” “scientific context contributed” and “Atlas replay completed.” They must not report snapshot coverage as coverage of all historical Prove2Me material or all mathematics.

### 15.2 Backfill algorithm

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

### 15.3 Updating the library

Poll for a new manifest or commit once daily initially. Skip unchanged snapshots. Reuse unchanged shards, then compare row identities and content hashes in changed shards. The export's alphabetical splitting means inserting names may shift many files; file-level change detection is an optimization, not a guarantee of cheap daily updates.

Retain the last completed generation until the new one passes checks. A partial run never removes records from current discovery. When an item is absent from a successfully completed snapshot, record that absence and reconcile its cause where possible. Do not infer mathematical falsity, source deletion or licence withdrawal from absence alone.

Preserve new observations for changed proof status, attribution metadata, descriptions or retirement. Published formal target identity remains distinct from mutable explanatory text. An upstream description change does not silently replace an Atlas-reviewed interpretation.

The historical goal is to backfill currently exportable material, then include earlier material as it becomes eligible. Do not scrape private or unlicensed items to make the numbers appear complete.

### 15.4 Import graph limits

The export graph aggregates import relationships. It is useful for browsing but does not identify every edge with a particular solution. For selected proofs, obtain per-submission dependencies through supported reads or inspect the exact formal artifacts. One completed alternative proof may suffice; unrelated open paths must not keep a proved result artificially unresolved.

Keep three levels distinct: raw imported edges, proof-specific consumed edges and reviewed scientific relationships. A theorem's many syntactic dependencies do not imply many independent scientific contributions.

### 15.5 Enrichment and interpretation

Imported records show their original title and source links immediately. They can be grouped by source project, formal namespace and environment for navigation without asserting mathematical equivalence. Contributor-written explanations attach to stable records and go through the same review path as native Atlas content.

Provide “explain this result,” “connect its source,” “check its assumptions,” “work an example” and “investigate a follow-up” tasks. Each task supplies only relevant context and dependencies, avoiding a requirement to send an entire field to a model. Reuse accepted interpretations and make new questions point to them.

## 16 R2 storage specification

### 16.1 Role and boundaries

R2 is the primary hosted object store for the public scientific record and its permitted artifacts. R2 is not the search database, review authority, dataset host or mandatory provider for every independent deployment. Support a local filesystem for development and basic S3-compatible operations for portability.

Use one public archive bucket and a separate private staging bucket or equivalent isolated bindings. Private staging holds eligible draft record and proof text only; it is not a temporary dataset store. Keep contact information, authentication secrets and receipt capabilities out of the public bucket.

Initial logical names are `xeroth-atlas-public` and `xeroth-atlas-staging`; actual account resource IDs belong in environment configuration. Do not create a bucket per contributor, theorem, field or environment.

### 16.2 Objects and manifests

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

### 16.3 Publication protocol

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

### 16.4 Cache and corrections

Use long-lived immutable caching for content-hash URLs. Current-status pages, release-channel pointers and withdrawal views use short freshness or explicit revalidation. Maintain current eligibility in the API and catalogue, not by changing historical proof bytes.

Cloudflare documents strong consistency for direct object operations, but cached custom-domain responses can retain older bytes or missing-object responses. The implementation must handle that difference when publishing and correcting records. See [R2 consistency](https://developers.cloudflare.com/r2/reference/consistency/).

Use a production custom domain such as `archive.atlas.xeroth.ai` for public archive downloads. Configure caching for the intended JSON and proof file types explicitly. `r2.dev` is a development endpoint and is not the public archive address. See [public bucket access](https://developers.cloudflare.com/r2/buckets/public-buckets/).

Historical scientific supersession preserves bytes. Removal for privacy, rights or malicious content can require actual takedown and cache purge; leave a permissible tombstone and record the reason without redistributing removed material.

### 16.5 Eligible content and provisional limits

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

### 16.6 Cost and preservation

At the checked public tariff, R2 Standard storage is $0.015 per GB-month, Class A operations $4.50 per million and Class B $0.36 per million. Internet egress is free; connected services can charge independently. These prices are dated assumptions, not permanent project guarantees. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/).

Budget storage, writes, reads, indexing, replay, backups and operations separately. Deduplication reduces repeated artifact bytes; chunked releases reduce request overhead. Avoid endless tiny-object reads for bulk analysis and repeated full-corpus rewrites.

Use Standard storage initially for the public record. Infrequent Access is not the default for a commons intended to be downloaded. Measure usage before introducing storage-class lifecycle complexity.

Retain accepted public record revisions and unique proof evidence. Expire abandoned eligible staging drafts after a documented period, abort incomplete multipart uploads and clean batch scratch. Do not delete unique accepted evidence merely because an operational worker has finished.

The minimum preservation plan is a documented, tested export and restore procedure plus an independently held copy of selected complete public releases. R2 as the live origin alone is not an independent archive. Additional mirrors can consume the same manifests without obtaining private service credentials.

## 17 Application architecture and database growth

### 17.1 Initial stack

Reuse the existing Cloudflare Worker and server-rendered site modules, current MCP SDK and D1 contribution workflow. Keep mathematical ingestion, conversion and replay tooling in Python where Atlas already uses Python. Pin dependencies and supported runtime versions in the public repository. Do not rewrite the interface into a new framework simply to change the name.

```mermaid
flowchart LR
  FP[Formalpedia export] --> Import[Deterministic importer]
  Import --> Pub[Publication and manifests]
  Person[Contributor and own assistant] --> Packs[Task packs from the assistant connection]
  Packs --> Person
  Person --> Intake[Contribution desk and two-reviewer acceptance]
  Intake --> Check[Proof-check service and calculation reruns]
  Check --> Intake
  Intake --> Pub
  Pub --> R2[R2 public archive]
  Pub --> Index[Catalogue and dependency indexes]
  Index --> Site[atlas.xeroth.ai and public API]
  R2 --> Site
  Intake --> Ledger[Certificate ledger]
  Ledger --> Mint[Minting job and proof-record writer]
  Mint --> Chain[Certificate contract and public proof record]
```

The public request path reads prepared records and bounded indexes. It does not run Lean, download a corpus, invoke a paid model or traverse an unbounded graph. Scheduled import and publication jobs run separately from request handling.

### 17.2 Logical tables

Start with migrations for these logical tables, adapting existing desk tables where safe:

- `records` and `record_revisions`: identities, immutable public content pointers, hashes and current heads.
- `relations`: typed source and target revision links with supporting interpretation.
- `upstream_identities` and `upstream_observations`: exact source IDs, environments and dated observations.
- `artifacts`: content hashes, eligible purposes, sizes, licensing and storage state.
- `questions` and `question_dispositions`: discoverable opportunities and reasoned scientific outcomes.
- `contributions`, `assessments` and `decisions`: private intake plus explicit public projections.
- `missions`, `milestones` and `tasks`: published missions, their completion tests and open tasks.
- `certificates` and `claims`: certificates owed on acceptance, claims, screening results and minting transactions.
- `import_runs` and `import_shards`: source snapshots, completeness checks and resumption cursors.
- `publications`, `publication_events` and `outbox`: accepted public changes and recoverable archive delivery.
- `legacy_aliases`: exact historical identifiers and URL mappings.
- `accounts` and role grants: private authentication and public attribution links kept distinct.

Index lookup by stable ID, upstream identity, hash, selected public status, field tags and inbound/outbound relation endpoint. Use bounded full-text search over titles, explanations and source metadata. Do not copy full proof bodies into every search row.

Keep private workflow tables separate from the public record projection. Every export starts from an explicit allowlist; it must never serialize an entire account or contribution database and then try to redact it afterward.

### 17.3 D1 boundaries and growth path

D1 is a useful initial store because the initial implementation uses it. It is not a commitment to fit all mathematical science in one database. The checked paid-plan limit is 10 GB per D1 database; this is distinct from aggregate account capacity. See [D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

Run a representative catalogue and dependency import before full backfill. Measure index size, query latency, import duration, update contention and operating cost. The first migration review is triggered at 60 percent of the applicable database capacity, sustained query-objective failure, or a measured inability to apply updates within their freshness target. These are provisional engineering triggers, not claims that the initial corpus needs that capacity.

Keep SQL and public object schemas portable. If one catalogue database becomes unsuitable, move the public catalogue and dependency index to PostgreSQL or another measured suitable store while retaining the public API and R2 format. Private desk storage can remain on D1. Prefer this understandable split to inventing a cross-field shard federation before there is evidence it is needed.

The ability to rebuild public indexes from an archive release is a launch requirement. A one-off migration script that only the founder can run against a private bucket is insufficient.

### 17.4 Search and graph navigation

Initial search supports text, subject, source, entity type, opportunity class, environment, evidence state and review state. Show why a result matched. Search pages distinguish an imported lemma from a reviewed research opportunity.

Dependency endpoints are bounded and paginated. Return the actual traversal depth, omitted-edge counts or continuation cursors. A partial graph must never be labelled complete. Use dedicated relation queries for large neighbourhoods instead of rendering an entire field as one browser graph.

Begin with text and structured retrieval. Embeddings or learned rankings require a measured missed-retrieval problem and a budgeted evaluation; neither is a prerequisite for ingestion or ordinary search.

## 18 The atlas.xeroth.ai site

### 18.1 Information architecture

The site explains the mathematical purpose immediately: explore established foundations, find questions worth investigating and contribute with an assistant. It does not promise undiscovered science on demand.

| Route | Required content or operation |
| --- | --- |
| `/` | Purpose, a working mathematical example, field entry points and current contribution routes |
| `/papers` | Search by paper ID, title, author and field. `/explore` redirects here. |
| `/findings` | Search concerns and discoveries. Field pages redirect to papers. |
| `/records/<id>` | Stable current record page and its separate evidence and review dimensions |
| `/records/<id>/revisions/<revision>` | Exact historical content, citations and consumed dependencies |
| `/questions` and `/questions/<id>` | Research opportunity directory and full question brief |
| `/investigations/<id>` | Attempts, conclusions, limits and resulting questions |
| `/proof-returns` | Historical formal checks. `/proofs` redirects to papers. |
| `/missions/propose` | Mission proposal with milestones, completion tests and a prior-work search |
| `/missions/<id>` | Mission, milestones, open tasks and accepted evidence |
| `/account` | The researcher's submissions with the automatic check, the referees' outcome and the certificate |
| `/my-certificates` | Certificates owed and claimed, and the claim flow |
| `/contribute` | Eligible contribution types, preview and submission |
| `/review-desk` | Authenticated pending submissions, scoped assessments and decisions |
| `/contributors/<id>` | Voluntary public attribution and role-specific contribution history |
| `/changes` | Public additions, corrections, supersession and release checkpoints |
| `/downloads` | Public releases, subset manifests, checksums and restore instructions |
| `/assistants`, `/llms.txt`, `/mcp` | Assistant instructions and public machine access |
| `/about`, `/governance`, `/licensing` | Scope, stewardship, reuse terms and evidence standards |

Legacy pages map to the appropriate new route. Dataset references may appear inside sources or external-resource records, but there is no dataset hosting directory, upload page or download service.

### 18.2 Record and question presentation

A record page first explains the mathematical claim in readable language. It then exposes assumptions, definitions, source context, evidence, limits, dependencies, current questions, contributor roles and history. Lean code remains inspectable without becoming the only explanation.

Separate badges or labels show upstream proof observation, Atlas replay, correspondence and review. Include observation dates and links to what was checked. Imported entries display an unreviewed-context notice; avoid a green layout that visually implies scientific endorsement.

A question page states what is unknown, why it matters, what is already known, a reasonable starting action and what would count as a contribution. Give prerequisites and expected resources before asking the user to begin. A “bring to my assistant” action supplies a versioned Markdown brief with sources, dependency links, return schema and permitted artifact rules.

### 18.3 Contribution and review experience

Browsing, reading and public downloads require no account. Attribution and publication submissions use an account or the explicitly supported receipt workflow. Retain the current distinction between public credit and private contact details.

Allow a participant to preview a submission before committing it. Preview validates structure and shows exactly what would be public; it does not create a scientific decision or publish files. Do not require GitHub membership for browser contributions.

The review desk gives a reviewer the source and mathematical record under review, the exact proposed change and the evidence. Present unrelated prior assessments only after any intended blind assessment is retained. Preserve ordinary self-review as such rather than manufacture a claim of independence.

On acceptance, link the public record revision and credited contribution. On revision request, explain the specific mathematical or evidence issue. On rejection or closure, preserve the useful private feedback and any separately approved public reason without disclosing private submissions.

### 18.4 Accessibility and assistants

Render scientific pages server-side with accessible headings, readable equations, keyboard navigation, text alternatives and stable links. A graph is an optional navigation aid alongside lists; it must not be the sole way to find a dependency.

Provide Markdown and JSON representations for every substantive public record and question. Public read clients should not need browser automation, an institution login or a paid model connection. Rate limits and error responses are documented and distinguish a temporary limit from a missing record.

## 19 Public API and assistant contract

### 19.1 Read APIs

The following are target Atlas interfaces to implement, not existing production endpoints:

| Method and route | Contract |
| --- | --- |
| `GET /api/v1/records` | Filtered public search; bounded results, snapshot and cursor |
| `GET /api/v1/records/<id>` | Current public view with revision and archive checkpoint |
| `GET /api/v1/records/<id>/revisions/<revision>` | Immutable exact public revision |
| `GET /api/v1/records/<id>/relations` | Typed, paginated dependencies or dependants |
| `GET /api/v1/questions` | Opportunities filtered by subject, class, prerequisites and resources |
| `GET /api/v1/questions/<id>/brief` | Standalone JSON or Markdown research brief |
| `GET /api/v1/missions/<id>` | Mission, milestones, open tasks and accepted evidence |
| `GET /api/v1/changes` | Cursor-based public changes through a named publication checkpoint |
| `GET /api/v1/releases` | Complete releases and their manifests |
| `GET /api/v1/imports/formalpedia` | Latest completed snapshot, counts, backlog and explicit exceptions |

Use versioned schemas, clear UTC timestamps and stable identifiers. Pagination cursors bind to a snapshot or document their live consistency. Do not return an unstable offset while claiming a complete fixed-snapshot traversal.

URL-encode stable record IDs where used in path segments, and retain human-readable aliases separately. Publish an OpenAPI description and JSON Schemas with the implementation; examples do not replace machine validation. Every response that joins mutable status includes both the immutable record revision and its current-view publication checkpoint.

Return `400` for invalid input, `404` for absent or inaccessible public resources, `409` for revision conflicts, `413` for oversized input, `422` for scientifically required structure that is missing, `429` with retry guidance for limits and `503` for unavailable dependencies. An API error does not change scientific status.

### 19.2 Write and preparation APIs

Authenticated writes are narrowly scoped:

- Prepare or preview an eligible record contribution.
- Submit a reviewed preview with an idempotency key and expected base revisions.
- Claim owed certificates into a verified wallet.
- Attach a public upstream target after identity validation.
- Submit an assessment or decision where the account has the relevant role.
- Follow a public question or record using explicit notification preferences.

The public read MCP must not silently gain write capabilities. The initial MCP exposes `search_atlas`, `get_record`, `find_questions`, `get_question_brief`, `get_dependencies` and `get_changes`, retaining aliases for earlier read tools during migration. Writes initially use a human-confirmed browser submission or a separately authenticated documented API. An assistant cannot grant itself publication or reviewer authority.

### 19.3 Assistant return format

An assistant return declares the task and record revisions used, contributor's proposed credit, exact proposed conclusion, assumptions, source locators, evidence references, assistance disclosure, known limitations and proposed next step. It identifies any external datasets by reference only.

Atlas validates the return and lets the contributor inspect it before submission. The return is evidence to review, not executable authority. Do not execute arbitrary scripts on intake. Proof checking and approved mathematical replay occur through the separate bounded worker path.

Support existing `/api/work`, `/work/<id>/brief.md`, `/api/catalogue` and return-schema URLs through compatibility handlers where a valid mapping exists. Document sunset only after clients have a working replacement.

## 20 Licensing and community contribution

### 20.1 Licence defaults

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

### 20.2 Community contribution practices

Publish practical instructions for improving an explanation, connecting a source, raising a question, checking a proof, proposing a correction and modifying software. Provide mathematical examples for each path. Label issues by actual work and prerequisites rather than advertising all unsolved mathematics as beginner work.

Maintain one canonical implementation of extracted components. After a component's public cutover, improvements occur in the public repository and legacy services consume that version. A permanent private fork with essential scientific logic would undermine the commons and double maintenance work.

A release includes the software commit, supported schema versions, example manifest, migration notes and public record checkpoint. Scientific record releases and software releases can occur independently, with compatibility stated explicitly.

## 21 Operations and cost control

### 21.1 Deterministic hosted services

Run an export importer, watched-target poller, publication outbox worker, catalogue updater and periodic restore check. Start with scheduled jobs and resumable state in the owning database. Add a queue only when measured concurrency or delivery failures justify it.

The services do not require a paid language model. They preserve cursors, retries, timestamps and bounded logs. Use exponential backoff with jitter for transient upstream limits and cap retry bursts. Unchanged failed work is not a reason to relaunch paid reasoning or repeatedly download artifacts.

Contributor assistants perform interpretation and exploratory research under the contributor's own resource decisions. Sponsored research has a named allocation and disclosed assistance. Public questions must not secretly dispatch expensive jobs when someone merely opens a page.

### 21.2 Operational observations

Track completed source snapshot, backlog by environment and shard, last successful target observation, publication outbox age, archive checkpoint, broken artifact references, index rebuild status and cost by service. These explain whether records are fresh and usable; they are not scientific achievement scores.

Initial operational objectives are: daily export checking, an overdue indication for watched targets after two hours, and a completed or explicitly pending archive state for every accepted publication. During outages, preserve dated evidence and allow read access to the last valid release.

Do not add a public “science confidence” metric or interpret import throughput as researcher productivity. Useful outcome observations concern corrections, reused explanations, investigations that changed direction and independent downstream uses.

### 21.3 Operating costs and hosted inference

Estimate monthly operating cost from retained mathematical bytes, write and read operations, database/search service, hosted requests, deterministic batch jobs, allocated replay and independent preservation. Report any paid model work separately. Neither no-egress R2 nor volunteer compute makes moderation and review costless.

Design for the entry-level Workers Paid plan. Measure the whole account against its included requests, CPU, Durable Object and R2 allowances. Cache immutable public assets. Run finite GCP jobs on changes, batch small items, persist the provider job handle and release the worker while inference is queued. Count builds, retained versions, reads, restores and Base transaction fees separately. Report GCP list cost, credits applied and cash due separately. Refresh the forecast with a production-shaped rehearsal before public launch.

Atlas-funded processing defaults to Gemini 4 on the credit-bearing Vertex project. Use Hydrogen for bounded screening and evidence extraction. Send independent requests by Batch and latency-tolerant interactions through the discounted global Deferred tier. Use Argon only on work for which a held-out comparison establishes a worthwhile improvement. A provider error leaves the work pending. Never silently switch to standard pricing or a researcher's personal assistant. Researchers choose their own development and research tools.

For each task, bind the source revision, task and prompt versions, model and generation settings to the request. Send only the evidence needed, set an output limit, allow abstention and validate returned fields and quoted spans against the source. Keep failed and incomplete responses. Retry transient failures with a limit, and reconcile ambiguous submissions before paying again. Record the returned model and tier where available, input, cache, output and thinking tokens, elapsed time and validation result. Defer optional work when the queue grows and publish the age of pending material. An unchanged source or an empty queue requires no inference.

Qualify each role separately on recall, incorrect claims, abstentions, cost and latency. If a review requires an independent person, leave it open for an eligible researcher. A second Gemini call may help diagnose an issue and earns no independent review credit. See [Vertex pricing](https://cloud.google.com/model-garden/pricing), [Deferred availability and billing](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/deferred-tier) and [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).

### 21.4 Portability and recovery

A self-hosting mode uses local files, a local SQL database and the small mathematical example. Public archives are readable without private Cloudflare credentials.

Publish the process for restoring public records, identities, aliases, relations and review decisions into a fresh index. Check at least one restore before launch and after material schema changes. Source code and the public record must remain useful if the primary website ceases operating.

## 22 Governance and scientific stewardship

Graham begins as founding maintainer, with maintainers responsible for publication, code and operating resources. Field stewards assess mathematical relevance and opportunity selection within areas they can competently review. Reviewer appointment and removal have recorded reasons and can expand beyond the founder.

Publish a straightforward challenge process. A contributor can challenge an interpretation, evidence link, novelty claim or review conclusion without needing to edit the underlying theorem. Preserve the disagreement and reasons while avoiding unnecessary publication of private submissions or personal information.

Allow independent mirrors and forks under the relevant licences. The project's name, domain and operational credentials are distinct from the public scientific content. A change in operator must not remove the community's ability to inspect and reuse accepted work.

No institutional credential is required to submit work. Subject expertise is required where the scientific assessment needs it. Explain that distinction through concrete review feedback and accessible contribution tasks.

Prioritize a functioning contribution loop and reliable record over a formal governance bureaucracy. Additional structures should address observed conflicts, review load or maintenance succession.

## 23 What has to change in the current build

### Operating on 4 December 2026

| Area | Deployed and exercised | Work before unrestricted launch |
| --- | --- | --- |
| Hosting and recovery | Cloudflare serves the public record and private desk. GCP runs the finite jobs, ordered case refresh and independent restores. Atlas has no running Xen1 workload. The historical register serves 1,415 targets from 140 missions and retains the original submission files. | Continue restore exercises after changes to the record and private desk. [Operations](operations.md) |
| Source reading | A contributor can record a claim with its exact version, quotation, units and assumptions, or report a reading gap. The checker verifies inclusion against registered source files. A field-qualified pair seals its comparisons. | Extend source coverage and test whether reviewers distinguish a valid quotation from a misinterpreted claim across fields. |
| Proofs | A mission fixes its formal target and environment. Atlas checks submitted proofs with Lean and Nanoda. The desk binds automation, worked examples, prior-work searches and blind read-back to a fixed statement. An accepted arithmetic disproof links the exact input, two kernel checks, a fresh source comparison and historical attribution to the original statement. | Qualify each offered proof task on changed assumptions, misleading statements and new fields. Current kernel receipts cover particular statements. [Kernel receipts](https://atlas.xeroth.ai/checks/lean) |
| Calculation | A GCP rerun binds the program, exit status and output to the submitted revision. A printed-number claim also fixes the units, conditions and printed precision. Two reviewers inspect the code before acceptance. | Computational experiments lodge the program, forecast, units and precision transactionally before two isolated runs. Reviewers can accept a reproducible contrary result. Measured-data and field experiments still require qualification. [Reported-test calculator](https://atlas.xeroth.ai/checks/reported-test) |
| Review | Field appointments, random draws, sealed verdicts, split decisions, planted controls, suspension and requalification have run using disposable identities. Independent-method declarations survive recovery. | Private draw history now records the actual eligible set. Unusually reciprocal selections with repeated approvals can bar the pair and open their certificates for editorial audit. Qualify thresholds on larger cohorts, each field and its controls, review-specific awards and challenges. The maintainer tests the service before involving other participants. |
| Contributor access and certificates | The preview installation supports verified email and passkeys, revocable assistant credentials, a distinct entitlement for an accepted contribution and two hardware-backed Base Sepolia signing roles. The retired payment desk has zero open historical obligations. | Complete director verification for live Stripe, live screening and mainnet custody after owner acceptance. Check a real inbox, authenticator and claimed certificate through their normal participant interfaces. [Certificate guide](certificates.md) |
| Task coverage | Private installations have exercised 32 of the 41 contribution types through their acceptance or refusal paths. They are 1–7, 9–27, 30, 32–35 and 40. A separate private Cloudflare installation approved a fixed proof plan and awarded its lemma author, target solver and planner individually. Lean and Nanoda checked both proofs on GCP. Two archive restores recovered the three contributions. Test referees use separate accounts controlled by the owner. The measurement comparison records an external dataset release, a reported interval, assumptions about independence and the relationship to a fixed prediction. The experiment route binds a prior prediction to a rerun. Confirmed error reports and accepted corrected statements have separate records and entitlements. For an explanation, each paragraph cites an exact passage of the source revision and both reviewers assess its interpretation and limits. An upheld challenge preserved the original acceptance and flagged the disputed conclusion. The author and original referees were excluded from the new panel. Two distinct refuted objections ended a private account’s eligibility to challenge. A correspondent earned an entitlement by recording an exchange with the Atlas author of a confirmed printed error. The private reply to a separate question stayed out of the public record. Three randomly assigned audits were restored independently, including a recheck of an earlier audit. The auditor could inspect the verified scientific grounds for the selected judgement. An independent-replication exercise compared two separately generated samples of 16,384 ordered octet pairs. The original and replication accounts were distinct. Two separately implemented checks agreed on the second sample’s count and interval. The owner installation refused the wrong data fingerprint and a duplicate. A different contributor ported an accepted standard Lean proof from 4.35.0 to 4.36.0. Both kernels checked the original statement on the new version. The port earned one entitlement. A proof hole and a duplicate earned zero. A submitted pooled-count calculator matched all 48 hidden known answers. A constant implementation matched 20 and was refused. Submitting the accepted program with a changed comment earned no additional credit. Two fresh restores recovered the program, its trial and its beneficiary. Reviewed changes to metadata link to the pinned original. The owner test preserved the author and refused a competing change to an obsolete value. | Complete the individual task, eligibility, separate contribution and recovery paths in the section 6 table, including review and code credits. |
| Scientific qualification | Published calculators have known-answer comparisons, including rounded counts, Fisher exact tests and the printed precision of reported t, F and correlation statistics. Gemini findings retain their inputs and outcomes as private advice. On a balanced 24-claim retrieval exercise the reader identified eight of twelve contradictions and cleared nine of twelve supported claims. In a separate three-claim SciFact-Open test it cleared the supported claim and abstained on both contradictions. Requiring both the correct verdict and a complete quotation of one annotated rationale gave 13/24 on the balanced exercise and 0/3 on SciFact-Open. On four further studies, explicit sentence selection and reversing the order of retrieved abstracts each produced the same three correct decisions and the same missed contradiction. | Establish accuracy by task and field against independent reference cases. Keep incorrect decisions and abstentions in the denominator. |

The [adoption baseline](https://github.com/OpenXeroth/xeroth-atlas/blob/fb4afdb/docs/specification.md) records the earlier implementation. [Migration history](migration-status.md) preserves the public checkpoint and scientific provenance.

## 24 Sources

- [Atlas North Star](https://github.com/OpenXeroth/xeroth-atlas-research/blob/main/NORTH_STAR.md)
- [Atlas regulatory position](regulatory-position.md), which lists the legal sources behind section 9
- [OpenXeroth/xeroth-atlas](https://github.com/OpenXeroth/xeroth-atlas): `docs/certificates.md`, `contracts/AtlasCertificates.sol`, `site/certificate-ledger.mjs`, `site/missions.mjs`, `atlas/kernel.py`, `NOTICE`
- [Bittensor commit-reveal](https://guides.learnbittensor.org/concepts/commit-reveal)
- [arXiv bulk data access](https://info.arxiv.org/help/bulk_data.html) and [arXiv bulk data on Amazon S3](https://info.arxiv.org/help/bulk_data_s3.html)
- [OpenAlex snapshot](https://help.openalex.org/access/snapshot/)
- [Papers with Code shutdown record](https://www.codesota.com/papers-with-code/shutdown)
- [Formalpedia export](https://github.com/prove2me/formalpedia)
