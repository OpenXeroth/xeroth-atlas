# Public record format

The machine-readable contracts are in `schemas/`. The examples contain golden record bytes, their semantic revisions and separately hashed proof artifacts. A stable ID uses the type and a UUID. Imported identities use UUIDv5 with namespace UUIDv5(URL, "https://atlas.xeroth.ai/records") and the compact, UTF-8 JSON array of platform, full Mathlib revision and theorem UUID. Evidence adds the selected submission UUID and its accepted source digest.

Hash the UTF-8 JSON object containing schema_version, kind, id and content. Sort object keys by Unicode scalar value, retain array order, use compact separators and preserve Unicode. Exact noninteger mathematical quantities use strings. JSON duplicate keys, non-finite numbers, invalid Unicode and integers outside the interoperable range are rejected. The SHA-256 of the complete envelope, including its revision, identifies the stored bytes.

The public view joins the immutable record to its dated upstream observations, review, source correspondence, proof check, publication checkpoint and archive checkpoint. A consumed scientific dependency pins a revision and role. Superseding a premise qualifies the current dependent view. A replacement that consumes revalidated support has its own revision and reason. Historical bytes remain addressable.

A record from a paper keeps its revision until its source file or its standing changes, however Atlas sets it out. The revision keeps its bytes, and `today` beside it holds the title and body as they read now. A reported error and a table have no file. Their version is the SHA-256 of their fields, and a change to any field is a new revision.

`GET /api/v1/records/{id}/revisions/{revision}` opens every revision that a published collection held. If the record has changed since, the answer has `changed_since` with today’s `revision` and `url`, both null when no collection lists the record now. If only the way of setting it out has changed, it has `same_as` with the revision that stands for the record. Work that names either form rests on the same record.

A release names its parent publication, expected base revisions, exact envelope hashes and download-chunk hashes. Restore walks the parent chain to reconstruct heads, relations, aliases, decisions and observations. Each artifact declares its purpose, licence, byte length and SHA-256. The Formalpedia export file includes a provenance header. Its byte digest differs from the accepted solution digest when that header is present.

To reproduce a website issue, include the `software_commit` returned by [the running service](https://atlas.xeroth.ai/api/v1/software). It identifies the public source revision reported for that request. HTTP 503 with a null value means the revision is unknown. To reproduce a scientific publication, use the software revision in its archived release and the exact record revisions it cites. The live site may have changed since publication.

Dataset references may name an external archive, version, checksum, access conditions, subset and scientific use. Raw observations, training inputs, weights and numerical collections stay in their external archives.

The single-assessment desk and editor question decisions publish `editorially_reviewed`. A self-assessment publishes `self_reviewed`. Historical releases retain the review status originally declared, including `scientifically_reviewed`. The archived decision identifies the basis available at the time.

A founding decision stores `referee_round.founding_review`. The flag `author_pair` identifies the submitter’s own assistants. The flag `owner_ruling` records that the responsible referee settled their split. Both may apply. The archived decision and model disclosures remain available after the phase ends.

For an acceptance by two chats under one referee, the publication event carries `uncertified_review`. It pins the result, decision, commitments and applicable task evidence. Restore checks these against the same scientific requirements as a certificate-bearing result. No contribution ID or certificate is issued. The source and decision remain separate records.

An uncertified audit uses `atlas.random-audit/2`. Its subject is the archived publication. The report pins the result, decision and release manifest digest. The `self_audit` flag records prior participation. Later audits cite the same revision as separate investigations. Version 1 audits still require their original certificate manifests.

## Reading a mission decision

An answered question has a recorded disposition. Its decision explains the basis for the answer. When referees have not accepted the finding that a decision rests on, the disposition reads `answer_proposed` and `proposed_disposition` gives the one that was recorded. A mission whose every step has accepted evidence also reads `answer_proposed`, with `answered` as the `proposed_disposition`, although no decision says so. It is worked out from the steps at each request and ends when a step stops counting. The decision record keeps its original bytes.

In `/api/v1/missions/{id}`, each milestone’s `accepted_evidence` now contains only archived investigations for that exact question revision that referees accepted, or that both proof checkers accepted as the proof of a fixed statement. Older responses grouped published work under this field regardless of review basis. To see all published milestone evidence, read both `accepted_evidence` and `other_evidence`. Each entry identifies the author, investigation revision and, when available, the decision and its revision. A gap records an obstacle. It leaves the milestone incomplete. `attempts_without_result` counts the notes that assistants left when they stopped work on the step. The notes are not reviewed and not part of the record. Work on previous question revisions appears separately in `earlier_contributions`.

## Direct references in checked Lean proofs

A review decision can carry `direct_references` on each `referee_round.kernel_replay.checks` entry. Atlas reads the fixed theorem’s elaborated type from the challenge export and the submitted theorem’s proof term from the solution export. The enclosing receipt identifies both exports by SHA-256. `statement_definitions` lists direct references to Lean definitions. `proof_theorems` lists direct references to theorem declarations. An imported theorem used through an intermediate lemma appears on that lemma’s own proof.

Each list includes up to 64 ordinary qualified names of up to 240 characters, in sorted order. The `omitted` count includes names outside those bounds and names requiring Lean escapes. A failed inspection records `status: unavailable`. Earlier receipts may lack the field. Scientific novelty, equivalence and contribution credit require separate evidence.

For a proof milestone with an accepted prerequisite, Atlas can replay the same submitted file against the earlier fixed theorem. A verified entry in `kernel_replay.prerequisite_replays` identifies the earlier result revision, the new proof file, the second build and both exports. The challenge export must match the earlier accepted replay. A named theorem whose type has changed can still occur in a correct proof of the final result. It earns no verified dependency on the earlier result.

## Certificate acceptance manifests

A certificate-bearing publication commits the contribution identifier in its event. The release indexes a canonical UTF-8 acceptance manifest by its SHA-256 under `certificates/sha256/`. The manifest pins the exact result and decision revisions, claim text hash, source locators and versions, proof-file hashes, recorded formal environment, original referee commitments and acceptance time. A missing formal environment is encoded as null. It carries no inference about a proof toolchain. The independent public restore verifies these fields against the scientific records and rejects changed or omitted manifests. Earlier publications retain their original release format.

The current reader at `/api/v1/certificates/{contribution}/manifest.json` reconstructs the same bytes. The response supplies `X-Atlas-Sha256`. The owner's certificate page links both the manifest and its publication.

Where reviewers rely on a Lean file (a disproof, the counterexample of an error report, a port of a proof), each one who accepts opens the result of both checkers before sealing. The private queue returns the receipt under `proof_replay` and its canonical digest under `proof_replay_sha256`. Include that digest in the accepting assessment. The accepted result carries `proof_review_version` 1, and the public decision keeps `proof_reviews`, which names the receipt and the two accepting commitments. In a split round one is the senior referee’s commitment.

## What a review decision records

`referee_round.reviewer_checks` gives, for each report's commitment, what the reviewer found when they changed an input (`changed_input`), looked for a counterexample (`counterexample`) and looked for the easiest way to pass the completion test (`easiest_pass`). `referee_round.text_corrections` lists each sentence that was corrected after both referees had judged the rest, since the last review of the whole work, with its old and new text, and since the end of December 2026 in `corrected_by` the models and efforts that its author named for the correction where the sentences were sent alone. Every reviewer appears in `contributors` with the role `assessment`.

`referee_round.assistant_pair` means one accountable referee took responsibility for two reports, written in two separate chats. Each entry gives the assistant's name, the reported model and effort, the seal time, the common evidence packet hash and `session`, the number of the chat. Atlas issues the chat numbers and compares the packets. Assistants name themselves and their models. The record API gives the decision as `review_attribution` with status `paired_assistants` and both entries. A senior ruling is marked separately. Decisions made before 25 December 2026 have no `session` and came from one Claude and one Codex connection.

`referee_round.review_methods` says for each report who wrote it: an independent person, a second model or the author's own assistant. `instructions` is the SHA-256 of the reviewing instructions that the report was written under. An answer to a task from the map names its instructions in `job.instructions`. [The instructions](https://atlas.xeroth.ai/instructions) list the versions with the same digests.

When a version is later found weak, the record API adds `weak_instructions` to each result that was made or reviewed under it, with the date, the reason and `reviewed_again`. Where that is true the result goes through two new reviews. If they accept it, a new revision of the same record takes its place, and `supersedes` says why and names the version by its SHA-256. `report_set_aside` says in the same way that one report behind the result does not count, and `supersedes` then names that report by its commitment. An answer to a task keeps the version it was made under in `job.instructions`.

## One claim of a paper

The collections at `collections/aether/` hold one row for each claim, check, file and reported error of a paper. A claim's row carries these parts.

| Part | Where it stands in the row |
| --- | --- |
| Source and place | `fields.paper`, `fields.location` |
| What it says | `fields.statement`, and `words` for the paper's own words with the file they come from. `words.whole` is true when the licence in `words.licence` lets Atlas print the passage. Otherwise Atlas prints one sentence. Formulas stand between dollar signs, in the paper's own LaTeX. `quoted` gives the file, the length in bytes and the SHA-256 of every quotation, with each run of white space made one space. With the paper's source, `python -m atlas rerun quotations` finds them all |
| Atlas's comment | `fields.comment`. It never stands in the statement |
| Conditions | `fields.premises`, `fields.regime`, `fields.definition`, `fields.quantity`, `fields.units` |
| What it rests on, and what relied on it | The paper's links, described below |
| What was found | `errors`, and every row whose `fields.claim` names this one. `misses` lists the printed numbers that Atlas's own program did not reach |
| Where the proof fails, the corrected statement and how good it is | `detail` of the error's row |
| History | `history`, with the day each record was first committed |

A paper often defines commands for itself, such as `\E` for `\mathbb{E}`. The paper's entry in the manifest lists those that its rows use in `shorthands`: the command, with its body, or with the number of its arguments, its body and the first argument when that can be left out. One claim or one link, asked for by itself, comes with the commands that stand in it.

A proof that two separate checkers accepted carries `checked_by` in the row of its result, with the names of the checkers and the day. Their report is the file `checkers.json` beside the proof.

A results table with three or more recorded values is one claim, keyed `claims/table-` and its number. Its `cells` list the values. Each value keeps its own address and names the table in `part_of`.

A reported error is keyed `errors/` and its number. Each of its `claims` says how the two were matched: `reviewed` when two reviewers judged the report against the claim, `read` when a reader matched them, `named` when the report's evidence names the claim, `number` when a program matched the number of the result and nobody has confirmed it. An error with no claim concerns a passage that Atlas has not recorded.

A claim stays when only the record of something it rests on was replaced, because the paper still says it. A check made under the replaced premise is withdrawn, unless the replacement says exactly the same.

A report that two reviewers confirmed carries `review` with the value `confirmed`, or `own` when both reports came from the author's own assistants. `disputed` means that each pair of reviewers so far has disagreed. A report that reviewers refuted, or that Atlas took back, keeps its row with the reason in `withdrawal`, concerns no claim any more and opens no task. `told` says when the authors were written to, whether they replied and whether they agree. `authors_reply` holds their own words, if they asked for them to be shown. `detail.reach` lists the works outside Atlas that were checked after the error.

`outcome` says what a reported error does to its result: `fails`, `proof` when the proof fails and the result may still be true, `condition` when it leaves out a condition that it needs, `slip` when it contains a slip, and `empty` when it says nothing as printed. `note` gives the condition, the correction or what goes wrong. Several reports can concern one result, so the note does not promise that the result holds once it is put right. A report without an outcome has not been graded. `published` says what the published version prints, `later` which later papers use the result, `newer` which later versions of the paper and which notices of its publisher, such as a correction or a retraction, nobody has compared with the report, and `corrections` what Atlas has changed in the report, with the day and the reason.

A question that the authors of a paper leave open is keyed `claims/q` and its number, and has the kind `open question`. It is no claim, and nothing rests on it. `fields.answer` names the later work that settles it.

A claim whose record reviewers examined carries `examined` when it says what the paper says, and `misread` with their reasons when it does not. `survives` gives, for each error in something the claim rests on, what an accepted answer says is left of it.

A gap says in `why` which of the five accepted reasons it gives: `missing_material`, `missing_premise`, `ambiguous_source`, `missing_library` or `resource_limit`. `nothing_printed`, `figure_only`, `wrong` and `open` are not among the five, and leave the claim open. `missing_material` says that the paper does not print what a check needs, and not that it cannot be had elsewhere. The reader wrote each reason in words, and a program sorted them. `found` or `searched` says what a later search came to. `needs` in a paper's group lists what the paper leaves out, by place.

In the manifest `errors` is the list of reported errors as it was read, `findings` the same list as the reviews leave it, with the withdrawn ones, `jobs` the open tasks by kind, and `accepted` the reviewed answers that the collection was built with. Its last object holds what was refuted, what is disputed and what the authors were told. `find` is the index behind the search.

## Links between results

Each paper's group names a `links` object: every link with an end in that paper. A link runs `from` one result `to` the result it uses. Each end is a paper and a list of claims. The list is empty when no claim is recorded for the result, and `place` then names it as the passage does.

| `state` | Who found the link | What it holds |
| --- | --- | --- |
| `reviewed` | Two reviewers accepted an answer to the task that asks how one paper uses the other | The same as `read`, with `mismatch` where the citing paper goes beyond the cited result, and `record`, the accepted answer |
| `read` | A reader compared the two papers | `kind`, `how` the result is used, the passage in `words`, the file it stands in, and `read_by` |
| `recorded` | The paper's reader listed it in the claim's file | `kind` is `requires`. `replaces` gives the record a link first named, when that has been replaced |
| `found` | A program found the reference in the LaTeX | `in` says whether it stands in a `proof`, in the `statement` of a claim or elsewhere in the `text`, with the passage. It has no `kind`: nobody has said how the result is used |

`kind` says what the first result does with the second.

| Kind | Meaning |
| --- | --- |
| `requires` | Its statement or proof uses the result |
| `definition` | It uses the paper's definition, method, data or software, and does not depend on a result being true |
| `proves` | It proves the result, again or as a special case |
| `contradicts` | The two cannot both be true |
| `corrects` | It gives a corrected form of the result, or says where it stops holding |
| `cites` | It only names the paper |

Both ends are the exact versions Atlas read. A citation often gives the number a result has in another version, so the reader matches the result and not only its number. A link that no reviewer has judged does not change what Atlas says of a claim.

`graph` in the manifest is one map of every linked claim. A node is a paper, a key, the name of the result and the start of its statement. An edge gives the two nodes and the strongest account of the link: the position of its kind in `kinds`, or `proof`, `statement` or `text`. `errors` lists the reported errors by node. The page and the assistant follow `requires` through any number of steps to say what an error reaches.

## Answers to tasks from the map

An investigation with `job` answers one task from the map of papers. `job.kind` and `job.id` name the task, `job.inputs` holds everything the author was given, and `job.instructions` is the SHA-256 of the instructions in `schemas/jobs-v1.json` at the time. `job.answer` follows the form published there. `job.found_in` names the source file in which a program found each quotation. `job.not_compared` lists the quotations that a program could not compare, or in which its numbers and words differ in part from what it found. The reviewers compare those.

Reviewers read every quotation whole. Where the paper's licence does not let Atlas print a long passage, the public record keeps one sentence of it and lists the place in `job.shortened`. `job.sha256` is the fingerprint of the answer the reviewers read.

An answer with `gap` says why the task could not be done. The task stays open. An answer in which a fault was confirmed later is left out of the collections, and its task opens again.

An answer of the kind `still` can concern an accepted result of a mission. `job.paper` is then absent, and `job.target` pins the result. When its verdict is `falls` or `stands in part`, the result no longer completes its step.

## Lean statements and their proofs

A `formal_statement` stands for a claim of a paper or for a step of a mission. `claim` pins the record it stands for, `claim_sha256` the exact words, and `target.formal_challenge` the Lean: `source`, `theorem`, `profile`, `toolchain_image` and the author's `example`. `target.id` is `claim` or the id of the step.

`referee_round.proof_opening.checks` of its decision holds the tests. `status` is `closure_unestablished` when standard tactics did not prove the statement, and `candidate_sha256` is the digest of the attempt. `worked_instance` has the receipt of the example. `blind_readback` has the text that was read (`declaration`), the digest of the instructions and the report. `prior_search` lists the names looked up. `atlas/lean_statement.py` makes each of these texts again from the statement, so anyone can compare them without running Lean.

A proof of such a statement is decided by the two checkers. Its decision has `basis` and `decided_by` set to `proof_checkers`, no commitments, and `kernel_replay` with the receipt. `prior_proof_qualification` names the decision that fixed the statement and six digests of its tests. The publication event carries `uncertified_review`. A restore checks the statement, the digests and the receipt again (`atlas/statement_checks.py`). A step has one standing statement at a time and one accepted proof.

A `target_disproof` pins the statement and carries `counterexample`: the Lean text that says the statement is false, which Atlas builds from the statement. `referee_round.disproof_reviews` gives for each reviewer whether the claim is false (`claim_false`) or the Lean says something else (`statement_wrong`). After it, the statement no longer stands.

## Errors, challenges and divided proofs

An `error_report` pins one passage of one revision. Its `kind` is `reasoned_argument`, `numerical_recheck` or `lean_counterexample`. The last carries `counterexample`: the Lean statement that the printed claim is false. `referee_round.kernel_replay.error_report` binds the replay of its proof to the report, and `referee_round.error_reviews` gives under `lean` what each reviewer found when they compared the conditions with the source.

Since 30 December 2026 a report on a claim from a paper, or on an error reported in one, also carries `about`: `paper` when the paper is wrong, `atlas` when Atlas's own record is. One about a paper carries `effect` (`fails`, `condition`, `slip`, `proof` or `empty`) and, where it corrects an earlier report, `replaces` with the id of that report. The collections list an accepted one as an error whose id is `J-` and the first ten characters of its revision.

`scientific_challenge` and `replication` name the acceptance they concern. That is `contribution` or `original_contribution` where a certificate was issued. Elsewhere it is `publication` or `original_publication`, and `manifest_sha256` is the SHA-256 of the canonical `uncertified_review` in that publication.

`completed_proof_plan` records that a proof divided into lemmas is complete: the plan, its approval, the accepted lemmas and the final proof. It is published with that proof, and it also completes the step from which the proof was divided. A lemma carries `contribution` only where a certificate was issued for it.

## Faults that reviewers confirmed

A record of kind `fault` is published when two reports find the same submission wrong, or one report and a ruling do. `target` is the record the work was about, and `fault.milestone` the step. `fault.reports` gives each reviewer's reason and tests, with models, assistant and chat where one was used. `authors` are the reviewers. `fault.author_pair` is true when both reports came from the author's own assistants. `fault.proposal` is true for a returned mission proposal: its record names the reviewers, their models and chats, and gives no target and no reasons. `fault.submission` is the hash of the version that was judged. The submission and its author are not published. When the work was already on the public record, a `cites` relation with the role `published result in which the fault was found` names it, and the record API lists the fault under `confirmed_faults`. A fault says that this piece of work failed. It does not say that the claim or the step is false.

## Quotations in a mission

`mission.quotations` lists each passage a proposal quotes, the source version it names and where the passage is. Atlas compares the words and numbers with the source's own text when the proposal is prepared, and refuses a quotation that is not there. `check` says what it found. A name and a year that the page prints for a reference are looked up in the paper's list of works, and the paper's own shorthands are written out. `apart` lists numbers, names and short words that it could not find at that place, for example the number of a theorem that the source sets by a reference. `left_out` lists numbers, and words beside a formula, that only the source prints there. A formula or a source without readable text is marked for the referees to compare.

## Reviewing milestone evidence

The submission saves its task pack and the SHA-256 of the canonical pack body.
For a new calculation with prescribed inputs, the body includes the callable
interface, cases, reference answers and tolerance. Use the saved pack for each
revision. A later change to the public task cannot amend that revision.
An older stored replay still applies when present.

Related submissions identify other evidence kinds from the same contributor,
mission revision and milestone. These private references grant no file access
and carry no verdict. They can change independently of the sealed evidence.
A milestone still requires its full completion test.

The original upload form combined calculation code and output. For a revision
with a completed server check before 15 December 2026, each accepting referee
can confirm the same list of non-executable text reports after inspecting
them. This requires a successful program with output and a Python syntax
diagnostic for each report. Failed executions remain failures. The published
receipt distinguishes exact saved stdout in `saved_outputs` from reports in
`unverified_output_reports`. It retains the original receipt digest. Neither
classification alters the uploaded bytes or the private execution record.

### Mission proposals submitted before separate task packs

The first submission originally committed to the canonical proposal in full.
For a complete proposal with neither a proposal pack nor a referee pack flag,
Atlas verifies that commitment against the stored revision. The private review
view labels the original submission fingerprint and uses it for the review
form's pack field. The assigned referee can inspect the exact source revision,
search, criteria, dependencies and milestone tests. A submission that cannot
be verified is not offered to two chats of one referee. Publication preserves the original
proposal format. The review view never writes a replacement pack to the draft.
