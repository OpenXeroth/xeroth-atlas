# Public record format

The machine-readable contracts are in `schemas/`. The examples contain golden record bytes, their semantic revisions and separately hashed proof artifacts. A stable ID uses the type and a UUID. Imported identities use UUIDv5 with namespace UUIDv5(URL, "https://atlas.xeroth.ai/records") and the compact, UTF-8 JSON array of platform, full Mathlib revision and theorem UUID. Evidence adds the selected submission UUID and its accepted source digest.

Hash the UTF-8 JSON object containing schema_version, kind, id and content. Sort object keys by Unicode scalar value, retain array order, use compact separators and preserve Unicode. Exact noninteger mathematical quantities use strings. JSON duplicate keys, non-finite numbers, invalid Unicode and integers outside the interoperable range are rejected. The SHA-256 of the complete envelope, including its revision, identifies the stored bytes.

The public view joins the immutable record to its dated upstream observations, review, source correspondence, proof check, publication checkpoint and archive checkpoint. A consumed scientific dependency pins a revision and role. Superseding a premise qualifies the current dependent view. A replacement that consumes revalidated support has its own revision and reason. Historical bytes remain addressable.

A release names its parent publication, expected base revisions, exact envelope hashes and download-chunk hashes. Restore walks the parent chain to reconstruct heads, relations, aliases, decisions and observations. Each artifact declares its purpose, licence, byte length and SHA-256. The Formalpedia export file includes a provenance header. Its byte digest differs from the accepted solution digest when that header is present.

To reproduce a website issue, include the `software_commit` returned by [the running service](https://atlas.xeroth.ai/api/v1/software). It identifies the public source revision reported for that request. HTTP 503 with a null value means the revision is unknown. To reproduce a scientific publication, use the software revision in its archived release and the exact record revisions it cites. The live site may have changed since publication.

Dataset references may name an external archive, version, checksum, access conditions, subset and scientific use. Raw observations, training inputs, weights and numerical collections stay in their external archives.

The single-assessment desk and editor question decisions publish `editorially_reviewed`. A self-assessment publishes `self_reviewed`. Historical releases retain the review status originally declared, including `scientifically_reviewed`. The archived decision identifies the basis available at the time.

A founding decision stores `referee_round.founding_review`. The flag `author_pair` identifies the submitter’s own assistants. The flag `owner_ruling` records that the responsible referee settled their split. Both may apply. The archived decision and model disclosures remain available after the phase ends.

For new paired acceptances, the publication event carries `uncertified_review`. It pins the result, decision, commitments and applicable task evidence. Restore checks these against the same scientific requirements as a certificate-bearing result. No contribution ID or certificate is issued. The source and decision remain separate records.

An uncertified audit uses `atlas.random-audit/2`. Its subject is the archived publication. The report pins the result, decision and release manifest digest. The `self_audit` flag records prior participation. Later audits cite the same revision as separate investigations. Version 1 audits still require their original certificate manifests.

## Reading a mission decision

An answered question has a recorded disposition. Its decision explains the basis for the answer. The author, a second model or an operator may have assessed the work. Check the decision before drawing conclusions about independent review.

In `/api/v1/missions/{id}`, each milestone’s `accepted_evidence` now contains only archived investigations accepted by referees for that exact question revision. Older responses grouped published work under this field regardless of review basis. To see all published milestone evidence, read both `accepted_evidence` and `other_evidence`. Each entry identifies the author, investigation revision and, when available, the decision and its revision. A gap records an obstacle. It leaves the milestone incomplete. Work on previous question revisions appears separately in `earlier_contributions`.

## Direct references in checked Lean proofs

A review decision can carry `direct_references` on each `referee_round.kernel_replay.checks` entry. Atlas reads the fixed theorem’s elaborated type from the challenge export and the submitted theorem’s proof term from the solution export. The enclosing receipt identifies both exports by SHA-256. `statement_definitions` lists direct references to Lean definitions. `proof_theorems` lists direct references to theorem declarations. An imported theorem used through an intermediate lemma appears on that lemma’s own proof.

Each list includes up to 64 ordinary qualified names of up to 240 characters, in sorted order. The `omitted` count includes names outside those bounds and names requiring Lean escapes. A failed inspection records `status: unavailable`. Earlier receipts may lack the field. Scientific novelty, equivalence and contribution credit require separate evidence.

For a proof milestone with an accepted prerequisite, Atlas can replay the same submitted file against the earlier fixed theorem. A verified entry in `kernel_replay.prerequisite_replays` identifies the earlier result revision, the new proof file, the second build and both exports. The challenge export must match the earlier accepted replay. A named theorem whose type has changed can still occur in a correct proof of the final result. It earns no verified dependency on the earlier result.

## Certificate acceptance manifests

A certificate-bearing publication commits the contribution identifier in its event. The release indexes a canonical UTF-8 acceptance manifest by its SHA-256 under `certificates/sha256/`. The manifest pins the exact result and decision revisions, claim text hash, source locators and versions, proof-file hashes, recorded formal environment, original referee commitments and acceptance time. A missing formal environment is encoded as null. It carries no inference about a proof toolchain. The independent public restore verifies these fields against the scientific records and rejects changed or omitted manifests. Earlier publications retain their original release format.

The current reader at `/api/v1/certificates/{contribution}/manifest.json` reconstructs the same bytes. The response supplies `X-Atlas-Sha256`. The owner's certificate page links both the manifest and its publication.

A new Lean proof milestone or port requires each accepting referee to open its two-kernel result before sealing. The private queue returns the receipt under `proof_replay` and its canonical digest under `proof_replay_sha256`. Include that digest in the accepting assessment. A referee can reject a submission while a replay is pending. The accepted result carries `proof_review_version` 1. The public decision and its entitlement manifest retain `proof_reviews`, identifying the receipt and the two accepting commitments. In a split round one is the senior referee’s commitment. Archived decisions made before this change retain their original fields.

## Paired assistant reviews

A review decision with `referee_round.assistant_pair` has two reports under one accountable referee. Each entry gives the assistant label, reported model and effort, server seal time and common evidence packet hash. Atlas verifies separate connection grants and the packet match. Model settings are declarations by the assistants. The two entries represent one person. The record API exposes their decision as `review_attribution` with status `paired_assistants`, a decision reference and both assistants. The result must match the exact target revision in the same publication. A senior ruling is marked separately. Historical status fields and record bytes stay intact.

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
be verified stays out of the paired queue. Publication preserves the original
proposal format. The review view never writes a replacement pack to the draft.
