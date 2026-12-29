# Operating Atlas

The public Worker reads the scientific record from SQLite and serves the R2 archive. The MCP is at `/mcp`. Every request needs a signed-in researcher: without a valid token `/mcp` returns 401 pointing to the protected-resource metadata, so assistants start sign-in when the connector is added. OAuth sign-in for assistants (discovery under `/.well-known/`, registration at `/oauth/register`, approval at `/authorize`, tokens at `/oauth/token`) is provided by `@cloudflare/workers-oauth-provider`, which stores its records in the KV namespace bound as `OAUTH_KV`. Without that binding the connector is off and `/mcp` returns 404. Approving a connector within five minutes of a personal sign-in enables task reading and chat drafts. Submission and referee access are separate, unchecked options. Revoking the assistant key stops the connector. Approving the same client again revokes the key its earlier grant issued. The `start` prompt follows the submission grant. Only review access enables the `review` prompt. Legacy tokens default to drafts until reapproval. New grants use a distinct key property so pre-permission code cannot use them. Before a rollback to older code, disable the connector or invalidate legacy grants to prevent old permissions returning. Freezing the writer suspends MCP POSTs too. Connector request logs retain time, account and a fixed tool category. Historical argument values require a separate retention review. When Stripe refuses a call during referee identity checks, Atlas logs the operation, HTTP status and Stripe's error type, code and message (never the key or the request). Public API routes use `/api/v1`. The site shows both the accepted publication and the latest archived checkpoint. Read and restore require no account.

The editorial browser at `/review-desk` shows up to 24 submissions per page. Its next link continues through the same account’s assignments. Authenticated readers of `/api/v1/desk/queue` follow the response’s `next` value as `after` until it is null. Each request accepts a `limit` of 1 to 50 and requires the original desk credential. The hosted scout, proposal advice and milestone jobs use this interface.

## Publisher passage signing

The contribution desk reads the Ed25519 signing identity from the Worker secret `PUBLISHER_SOURCE_KEY`. It contains a JSON object with `id` (SHA-256 of the SPKI public key) and `pkcs8` (base64 DER private key). Production key material is held in GCP Secret Manager under `atlas-publisher-source-signing-v1`. Recovery requires the matching public entry in `schemas/source-authorities.json`. Preserve older public keys when rotating so archived passages remain verifiable. The staging bucket holds the first accepted archive digest per version under `source-admission/versions/`.

## Import public mathematics

```sh
uv run python -m atlas import-formalpedia --snapshot 627eb1723e317cb70e78faccd41396ac0f5287d4 --metadata-only --resume
```

Add `--environment 777aaa6 --one-shard` for a bounded pilot. The importer reads nonrecursive Git trees, checks each shard's Git blob digest, and commits its cursor in the same transaction as its records. Each environment must reconcile theorems, definitions, solutions and unique graph edges before a full generation becomes current. The import edge points from the importing parent to the imported child. In environment 777aaa6 the source of Def_CTensorCyclicBalancedGradingCertificate imports Def_CTensorOneHOneCertificate. A graph edge can come from several alternative solutions. Its presence alone does not establish a completed proof.

Regenerate the selected historical migration from the source commit named in examples/migration.json:

```sh
uv run python -m atlas migrate-aether --source /path/to/aether --manifest examples/migration.json --dry-run
```

The migration result lists exact inputs and output revisions, exclusions and correspondence limits. Historic citations retain their source identifiers. The private Atlas research repository owns the harness and its branches. Atlas records have their own publication history.

## Publish and restore

The local publisher defaults to `.atlas/archive`. For S3-compatible R2, install the locked r2 extra and configure ATLAS_R2_ENDPOINT, ATLAS_R2_BUCKET and the AWS SDK credential provider. Use a bucket-specific publisher identity. Never put credentials in a record or archive. Re-run an interrupted publication with the identical manifest. A conflicting reviewed base requires a new review. Run `python -m atlas flush` to retry committed local outbox events.

The public archive is served through archive.atlas.xeroth.ai. Use a fresh destination:

```sh
uv run python -m atlas restore --store https://archive.atlas.xeroth.ai --database restored.sqlite
```

For a fixed release add `--release PUBLICATION_DIGEST`. Keep an independent copy of the manifest chain, chunks and mathematical objects. On failure, retain accepted heads, submissions and pending outbox entries. Remove the failing writer from service before switching writers. Restore a compatible reader or serve the last reconstructible archive checkpoint while reconciling later events. A public restore contains no private account keys or submissions.

## Cloudflare

The tracked Wrangler configuration is local. Supply environment-specific bindings and a pinned SOFTWARE_COMMIT for hosted use. Production uses the Xeroth account, a SQLite-backed Durable Object for the publication writer, a release-pinned upstream catalogue reference and R2 for public archives and lookup indexes. The restricted preview uses separate storage, its own `OAUTH_KV` namespace and a PREVIEW_KEY secret. Its pages are open to visitors and its connector to signed-in researchers, but marked `X-Robots-Tag: noindex`, and registering an account still needs an invitation. Atlas's own jobs may still send the preview key. PUBLISHER_KEY authorizes outbox delivery. Keep private workflow backups under the account operator’s access controls. The archive custom domain serves public objects only.

Apply migrations/public.sql, migrations/desk.sql and migrations/library.sql before deploying the reader. scripts/install_example.py installs the examples into an empty database. Never seed over accepted work. Use the local rehearsal below to exercise review and restore.

Graham Wallington owns the production account and cutover decisions. Service costs include R2 retained bytes and operations, Durable Object storage and operations, Worker requests and any separately allocated proof replay. At an account limit, defer optional mirroring and replay, retain published evidence and expose the dated checkpoint.

## Local rehearsal

From a clean Linux checkout without `site/.dev.vars` or `site/.env`, run `(cd site && npm ci && npm test)` and then `uv run --locked python tests/rehearse.py`. No cloud credentials are needed. The installer’s `--persist-to` option selects local state and is mutually exclusive with `--remote`.

The harness seeds the bundled examples once and copies them into separate temporary directories. It registers local accounts and sets up an editor, test identities and field appointments in local D1. A Wrangler upgrade that changes Miniflare’s SQLite layout will require updating this fixture. The Worker selects the two referees and enforces its ordinary review rules over HTTP.

The first exercise checks preview consent, refusal of editor-only acceptance, corrections, mission links, attribution, archive privacy and restore into a fresh database. The second checks the mission proposal, sealed reviews, stale and unassigned reports, duplicate requests, the assistant handoff and automatic publication of written milestone evidence. These runs simulate reviewers. They do not verify anyone’s identity, establish scientific correctness, replay a Lean proof or test deployed infrastructure.

### Rehearse a code rollback and private writer restore

Use separate clean checkouts for the candidate and a reviewed previous revision. Install locked site dependencies with `npm ci` in the `site/` folder of each. With Node 24 and uv on Linux, run this from the candidate root.

```sh
uv run --locked python tests/rehearse.py --previous /path/to/previous-checkout
```

The additional test builds both Workers with Wrangler in dry-run mode. It records the Git revisions and fingerprints of the local bundles, assets and build metadata. Miniflare runs them against disposable storage with no hosted mail transport. A deliberately mismatched assistant script must trigger rollback to the original code and assets on the same SQLite Durable Object. The test then reapplies the same candidate. A copy that arrives altered, one that was never sent and one without the suppression table must be refused. Finally the private ZIP is reconstructed into a separate local writer and its mail rows are tested with a sink.

This covers synthetic state, a code-only rollback and an offline archive round trip. It does not qualify a destructive migration, cloud resource bindings, the raw inbound mail object store, an external inbox or production traffic switching. Never promote the rehearsal containers or test records.

### Letters to authors

The Worker refuses every first letter unless its variable `AUTHOR_LETTERS` is `on`. Only the owner turns it on, and it is not set in production. The job then writes about errors that two reviewers confirmed or a machine check established, and about passages that two reviewers found to have two readings, up to `AUTHOR_MAIL_DAILY` first letters a day. Replies are received and answered whether or not first letters are on. The public record says that the authors were written to, when they replied and whether they agree. It shows their words only when the reply has the single word publish on a line of its own.

### Protect opt-outs during recovery

The native snapshot includes author threads, recipients, messages and suppressions together once present. They contain personal correspondence and unsubscribe tokens. Keep snapshots in restricted private storage. The recovery ZIP includes draft attachments. Raw inbound mail referenced by `raw_key` needs separate protection and retention controls. Account sign-in mail now logs only a generic delivery result and sender. Treat historical logs and their backups as sensitive.

Pause outbound author jobs and arrange to retain and replay inbound mail before freezing a writer. While frozen, stop links and author jobs return a retryable response. Do not rely on email clients retrying automatically. Preserve the active source until every late opt-out has been reconciled. A legacy backup with all four tables absent cannot demonstrate that nobody opted out. The legacy D1-only export also omits them. After rollback, an older Worker can still omit these tables from new backups. Keep outreach off until a verified complete checkpoint and all later suppressions have been applied, a fresh backup has been checked and an attempted send to a suppressed address is refused by a sink.

## Check a formal submission

The optical example includes the historical replay inputs and a separately retained Atlas kernel receipt. The receipt records the exact target type, submission, input hashes, environment, kernel diagnostics and axioms. Select an evidence ID and its full Mathlib revision with `python -m atlas replay --evidence ID --environment REVISION`. An allocated Linux checker needs an installed Lean toolchain and Mathlib at the stated revision. The profile JSON supplies the absolute mathlib and lean directories, additional compiled libraries, an immutable Docker image digest and a non-root uid. Run `python atlas/kernel.py PLAN_DIRECTORY PROFILE.json` on that host. The kernel runs without network access. Preserve the generated receipt with the original plan and source files.

Apply the two examples before publishing examples/optics-replay/manifest.json. To publish a reviewed local bundle to the hosted writer, use `python -m atlas publish --manifest MANIFEST --target https://atlas.xeroth.ai --credential-file PRIVATE_FILE`. The credential file contains the publisher token. The bundle is validated locally and again at publication.

The download page links to the archive pointer, restore guide, proof register, kernel receipts and Formalpedia index status. The optional local import command builds an offline catalogue from that commit in the caller’s own storage.

## Catalogue operations and legacy routes

The production writer owns private accounts, reviewed revisions and observations. Atlas keeps search, identity and forward/reverse dependency indexes required for catalogue navigation. A lookup identifies a byte range in a pinned upstream shard and verifies its SHA-256. Formalpedia serves the underlying catalogue record and formal files. Atlas archives the specific proof inputs, receipts and revisions used by its own publications.

The versioned reference in examples/formalpedia-reference.json pins the upstream commit and both index manifests. The watcher reads the current public targets every thirty minutes. When a new export precedes the navigation index, it checks the theorem and its numbered solution files directly at that commit. It records the original author, submission URL and digest of the Lean payload. An operator can prepare navigation for a new commit with `python scripts/sync_library.py --snapshot COMMIT --config CONFIG --output REFERENCE.json`. The build uses temporary storage, uploads only lookup indexes and produces the source pin for review. Deploy the reviewed pin, check representative reads, then remove superseded indexes after checking the published references.

The legacy route map records the original bytes, their hashes and the destinations that passed parity. It retains the original claim-review exercise and historical URLs for items beyond the migrated slice. [Versioned map](../examples/legacy-routes.json)

An account holder can obtain their Atlas ID from `/api/v1/account` while signed in. The storage operator can appoint or remove an editor or reviewer using `python scripts/desk_role.py --account UUID --role ROLE --reason REASON --config CONFIG --remote`. The production writer records the reason and role in the same transaction. Private credentials stay with their owner.

The prefix index searches formal names and display titles. Public archive restoration reconstructs Atlas publications independently of Formalpedia.

Run `python scripts/backup_desk.py --config CONFIG` to back up the private writer. The tool reconstructs the selected tables in a fresh database, checks their foreign keys, writes a compressed backup to the separate private staging bucket and reads it back. Staged attachments remain under their owner-scoped keys in that bucket. Restore private backups only into a new private writer. Confirm account roles, pending submissions, attachment hashes and the accepted archive checkpoint before assigning the replacement writer.

The mission linker resolves native mission permalinks in the Atlas writer and retains the exact question revision. Historical links resolve through the archived public mission register. The published association uses its Atlas permalink and observed date. A separate theorem association requires both a public theorem UUID and the full environment revision. A mission link alone supplies research context.

The launch measurement covered 24 public API and HTML reads at concurrency two from London, using the deployed cache in its existing state. The initial measured 95th percentile was 0.402 seconds across record reads, searches and catalogue listings. After isolating the contribution writer, a repeat measured 1.019 seconds. The catalogue held 609,203 theorems, 169,337 definitions, 561,061 submissions and 5,184,612 directed dependency edges. The measurement covers this pilot workload and region.

## Transfer the contribution writer

The initial catalogue import recorded 21,130,197 D1 rows written over 24 hours and exhausted the shared 100,000-row daily allowance. It interrupted registrations across the account. The hosted contribution writer uses a SQLite-backed Durable Object with its own storage allowance. Local development continues to use D1 through Wrangler. Public release objects and their hashes use the same format on both backends.

For a first transfer, bind the `AtlasWriter` class as `NATIVE_WRITER` with a `new_sqlite_classes` migration. Set `NATIVE_STATE=frozen`, the HTTPS `NATIVE_ORIGIN` and a separate `STORE_ADMIN_KEY`. Keep the operator key locally alongside the private Wrangler configuration with the suffix `.store-key` and owner-only access. The frozen Worker serves reads and suspends writes and its scheduled publisher. After deployment has propagated, send an authenticated POST to `/internal/native/migrate`. It copies the application tables, indexes, views and triggers in a transaction, then compares the entire result with the source. Repeating the migration checks the existing copy. After parity, deploy with `NATIVE_STATE=active`. Keep the original source database as a historical checkpoint.

For recovery, keep the current writer and its pending work intact, and restore the private backup into a new writer as described [below](#recover-the-research-collections). Check the latest public release before assigning traffic. A previous application version can use the current writer binding for rollback.

The historical register at `/proof-returns` preserves the last direct Prove2Me observation on 4 December 2026. Its 1,415 targets cover 140 public missions. The JSON target endpoint also checks the UUID, Lean name and full Mathlib revision against the indexed Formalpedia export when available. A missing target in the frozen licensed export has `source_files_status` set to `absent from licensed export`. A temporary failure to check the source index reports `archive unavailable` instead. Two historical targets were absent from the 4 December export and retain their original dated outcomes.

The upstream proof collector and its schedule have been retired. To verify all 1,415 archived rows, run `python3 scripts/sync_proof_returns.py`. A previously downloaded file can be checked offline with `--file`. Cloud Scheduler invokes the [Formalpedia name index job](../scripts/cloud_formal_index.py) directly. It runs without a Prove2Me credential. Original provenance URLs remain in the archived records.

## Research collections

The corpus publisher reads the published claim and result registers of every paper Atlas has read through the research dependency resolver, with the proof work on each paper and its bibliographic title, authors, date and arXiv category from the arXiv API. It includes withdrawn records and unresolved gaps. Atlas's own research notes, documents and the historical archive stay in the private research repository and are not published. The collections of papers begin on 17 December 2026, and the tools that copy the record start there. A receipt carries its recorded verdict and contributor. An imported record carries no Atlas proof or review endorsement.

Cloud Scheduler runs `atlas-corpus` at minutes 02 and 32 UTC in `aether-xeroth/europe-west1`. Its service account can read the private Git deploy key. The Worker verifies its signed Google identity against `CORPUS_GOOGLE_SUB`. Without `--publish` the job reconstructs the exact public snapshot, checks every compressed object hash, and compares the carried-forward desk catalogue and reviews. With `--publish` it refreshes both collections, using the current snapshot as a precondition for advancing the research pointer. Historical snapshots remain addressable.

Read `/api/v1/collections`, then `/api/v1/collections/{slug}` and `?record={key}`. Both levels accept a snapshot, search terms and a pagination cursor. The collection accepts record type and withdrawal filters. Each item has a stable Atlas source identity. A contributor can submit an investigation or correction at that source revision. Acceptance includes the cited source in the portable scientific release. Executable attachments, experimental arrays and third-party proofs stay with their owning sources. The collection inventory records their paths and Git blob identities. A program or log is published without the folder names of the machine that ran it. Its `file.original_sha256` is then the digest of the file as it ran, and `file.sha256` is the digest of the published copy. Lean files are published byte for byte.

The public corpus reports when the collection publisher last checked the source head. An unchanged check updates one observation. A research account and its links can be read at a pinned snapshot. The historical proof panel shows its original observation time. Changes to a cited Atlas source appear on investigations that consumed the older revision.

The source archive for Formalpedia snapshot `56ae7c9cef469beee29d6cfc67eb46dde2f185e6` contains 1,413 published statements and 1,285 attributed solutions under Apache 2.0. Each target links to its original submitted Lean bytes, the exported file with its attribution header, and the licence. The public R2 prefix is `imports/historical-proof-sources/`. Verify the manifest SHA-256 `604016fcb92f1fdbec3961bdbefa57ace628a6c4a868231048f61c6376d3d426` and each compressed block before consumption. The restricted GCP preservation copy contains the full historical register and both targets outside the export. The dated public history retains its status-change chain.

Each run also reads the accepted answers to tasks from `/internal/aether/accepted`, places them beside the results they concern, and lists the work that is open. A paper that was read in parts appears when every part is accepted.

It reads the reported errors from `/internal/aether/errors` and looks up the licence and newest version of papers that arXiv was last asked about a week ago or never. It publishes when the research revision, the exporter, the errors, the accepted answers or one of those details has changed. If the errors cannot be read it keeps the published list. If the answers cannot be read the run stops and the published collections stay as they are. A run spends at most four minutes on arXiv and leaves the rest to the next run.

An exact link to a record keeps opening after the record has changed. Each paper’s `earlier` names an object that lists, for every record that a later collection changed or dropped, the parts of earlier collections that hold it as it was, the newest first, each with its collection. The manifest’s `former` holds the same for papers that are no longer listed. Each run compares its collection with the one before and adds what differs. The first run without notes behind it goes through the earlier collections back to the first collection of papers. The rebuild from the archive fails when a part that the notes name is missing.

A change to the exporter can set thousands of records out differently. Where the file and the standing of a record stay the same, its note says `true`, and the site keeps the revision that the record had first. A reported error or a table has no file, so every change to it counts. Published work that rests on it is then not marked as resting on a changed source, and work under review keeps its target.

When the format gains a part, release the site first, then the recovery job, then the exporter. The older site and the older recovery job refuse a collection with objects they do not know.

## The copy outside Xeroth’s accounts

`scripts/outside_copy.py` packs everything that a rebuild of the public record reads, the software and [their guide](outside-copy.md), and publishes them as a new version of one record at [Zenodo](https://zenodo.org), an archive run by CERN. Zenodo keeps every version, and nobody can take a published one away.

The recovery job does this after its own refresh when it runs with `--outside NUMBER`, the number that Zenodo gives to the record as a whole. A new version is due when the site runs other software, and once a week when the record has changed. The job then downloads what it published, compares every SHA-256 and rebuilds the record from it. If that fails, the run fails, and `/api/v1/health` names the job.

To begin, put a token of the owner’s Zenodo account with the scopes `deposit:write` and `deposit:actions` into Secret Manager, mount it as `ZENODO_TOKEN`, and run the job once with `--outside new`. Its result gives the number for the schedule. Give the job memory for the archive twice over. Try a change to this script with `ZENODO=https://sandbox.zenodo.org` first.

## Rebuild the record without Xeroth

From the repository root, run [`scripts/rebuild_record.sh`](../scripts/rebuild_record.sh) with a new output directory. It uses uv, Docker and public downloads. No GitHub account or Atlas credentials are required.

```sh
scripts/rebuild_record.sh ./record-check
```

The command restores a fresh archive, checks quotations from arXiv paper 2009.02824, repeats a calculation and runs a proof through Lean and Nanoda. It also sends every paper proof waiting for its second checker to both checkers. Append `--every-proof` to include paper proofs already checked by both. Allow about 13 GB for the Lean image. A full pass can take a day.

A failed restore stops all replays. A failed replay leaves the others running and the command returns a nonzero status. The output directory contains the restored copy and each check’s output. Review stderr for failures. An empty `proofs.jsonl` on a successful run means the selection had no paper proofs.

In the research repository, `python3 aether/second_checker.py /path/to/record-check/proofs.jsonl` compares each line with the recorded statement, file and definitions, and writes what the checkers said beside the receipt. Send that as a pull request. A proof that was refused is printed with the reason and needs somebody to look at it.

## Recover the research collections

Run `python scripts/verify_archive.py --directory /path/to/recovery` from a checkout with the project dependencies. The command reconstructs published revisions in SQLite and checks the compressed research manifests, record chunks, search indexes and current theorem observations. It follows the linked snapshot history back to 17 December 2026 and advances the local collection pointer after verification. The same recovery reads the licensed historical proof partitions, their licence and the submission lookup. It reconstructs the lookup from the frozen theorem register and each original submission, and verifies it byte for byte. A pre-cutover recovery bundle without these objects needs one online refresh before this full offline check can pass. Files with unchanged content share the same hash across snapshots. To exercise recovery with the network disconnected, pass `--archive /path/to/recovery/objects` and a fresh destination directory.

The independent public recovery job is `atlas-public-recovery` in `aether-xeroth/europe-west1`. Scheduler starts it daily at 05:40 UTC. The versioned GCS object `gs://aether-xeroth-atlas-public-recovery/public-archive.tar.gz` contains the public archive tree needed for reconstruction. A refresh restores the release, checks its collections and feed history, reconstructs again in a separate directory using the saved objects, and replaces the GCS object conditionally against its original generation. A failed run leaves the previous generation available. The new copy holds what the reconstruction has read, and the papers of earlier collections that accepted records name, so that every saved address of a paper opens after a restore. `saved_papers` in the result counts them. For an independent recovery exercise, execute the job with arguments `--bucket=aether-xeroth-atlas-public-recovery,--offline`; this mode only reads the GCS copy. The private editorial backup has a separate procedure and identity.

`GET /api/v1/health` lists each scheduled job whose latest runs failed or that has not finished when its schedule says it should, and counts of publications, settled reviews, automatic checks and offered results that are stuck. It names no submission. The admin page shows the same list with links. The private repository checks it on a schedule and keeps one issue open there until it is empty.

The research repository owns the paper harness and scientific registers. New mission proposals enter the Atlas desk. Historical associations resolve through the retained mission register. References to Captain workspaces identify their original source. New proof submissions go to the native mission milestone.

The restricted preview reads the published research corpus through its `PUBLISHED_ARCHIVE` binding. Native preview publications and private workflow exercises use separate storage. Proof synchronisation retains changed observations in a hash-linked history. The latest observation reports its check time even when nothing changed. Independent recovery follows the retained change history.

The private Cloud Run backup reads the native writer snapshot under the dedicated `PRIVATE_RECOVERY_GOOGLE_SUB` identity with audience `https://atlas.xeroth.ai/internal/recovery`. The writer puts the copy into private R2 itself, a few rows at a time, because a message between two parts of the Worker holds 32 MiB at most. Everything else waits until the copy is complete. The runtime restarts a writer that lets others wait for 30 seconds, so a copy that takes more than 20 seconds is given up with the answer 503, and the job fails. The job verifies every referenced draft attachment before writing a content-addressed recovery ZIP to private GCS. The archive contains `writer.sql.gz` and the referenced objects. The GCP restore job uses a different service account with bucket read access, reads the archive at the recorded generation, checks SHA-256, restores the database and validates the attachment set. Run `atlas-private-backup` to capture a checkpoint or `atlas-private-restore` to test recovery without contacting Atlas. The local `backup_desk.py --independent-directory` command remains available for a manual private copy.

To recover the scientific writer, deploy an isolated replacement namespace and private staging bucket, set `NATIVE_STATE=frozen` and `NATIVE_IMPORT=enabled`, and run `python scripts/restore_writer.py --config CONFIG --recovery CHECKPOINT.zip --sha256 VERIFIED_DIGEST` with the generation and checksum from the independent checkpoint. It puts each private attachment back under its original owner and the copy of the writer into the new private bucket. The writer then takes the copy over, all of it or nothing, and compares every table and row with it. A writer that holds anything else is refused. One request to Cloudflare holds 100 MB at most, so the program places a larger copy with Wrangler, which takes up to 300 MB. Remove the import flag and set the restored namespace active on its restricted route. Check an account, its private draft and an accepted publication before switching traffic.

## Hosted inference

Atlas’s own jobs use Gemini on the Google Cloud project that holds the credits: Batch for independent requests, and the Deferred tier for the rest. A provider’s error leaves the work pending. A job never changes to a dearer tier or to a researcher’s assistant by itself. An unchanged source or an empty queue calls no model.

Each request names the source revision, the version of the prompt, the model and its settings, sends only the evidence that is needed, and has a limit on its output. The fields and the quotations that come back are checked against the source. Failed and incomplete answers are kept, and the tokens and the time are recorded. The advice of a model is no review and earns no credit.

Check the billed SKU alongside the returned service tier when qualifying a new model route. On 3 December 2026 the global Vertex endpoint completed a Hydrogen Deferred interaction and rejected Hydrogen on synchronous Flex. Google's Deferred guide and the footnote on its pricing table differed on Hydrogen availability at the time.

The historical mission register pairs 140 proposal IDs with their published mission IDs. Atlas serves the retained mapping and proof outcomes from Cloudflare with a separate GCP recovery copy. The archived collector definition, execution history and original mission register document the historical import.

The private mission checker reads only open mission proposals, milestone evidence and their draft files. Set `MISSION_READER_ACCOUNT` to its desk account ID and give the underlying account the contributor role. The Worker restricts that identity to read requests. The API and HTML review queues omit account attribution and other reviewers’ assessments for reviewers. Free text and evidence files may still identify their authors.

## Replay a native mathematical target

On a Linux host with Docker, run `scripts/lean-replay/check.sh IMAGE@sha256:DIGEST THEOREM Challenge.lean Solution.lean` from a directory shared with the Docker daemon. An Atlas maintainer supplies and pins the challenge independently of the contributor. The standard profile accepts self-contained sources using Lean’s standard library. The Mathlib profile and its one supported module are described below.

Each source is elaborated in its own non-root, offline container with a read-only filesystem, resource limits and a temporary working directory. A third container receives only the two exported environments and a fixed list of allowed axioms. It runs Lake's statement comparison, the Lean kernel and Nanoda. Lake's inner bubblewrap sandbox is disabled inside this judge. The outer Docker sandbox enforces isolation for all three processes. On a standard Cloud Build worker the nested bubblewrap invocation failed because it could not create a user namespace. A successful run writes the input hashes, export hashes, image digest, theorem and checkers to standard output. The exit status says whether Lean could not read the statement or the solution, whether the checkers refused it, or whether it took more than its share of time, memory or space. Any other status means that the run itself failed. `scripts/lean-replay/environments.json` lists the pinned images.

The [Benford replay receipt](../examples/benford-replay/receipt.json) records a port of the retained `Aether.Benford.incompatible_pooled_three` proof from Lean 4.33.1 to 4.35.0. Both kernels accepted its fixed statement about the five component counts and the pooled count in Table I of arXiv:1311.4787v1. A weaker theorem and an unresolved proof were each rejected. Source correspondence, field review and any certificate are separate. [Lean's comparator reference](https://lean-lang.org/doc/reference/latest/Build-Tools-and-Distribution/Lake/)

The [worked proof](../examples/benford-replay/CountBounds.lean) computes each group's minimum integer count. They sum to 1,414, while the pooled row allows at most 1,411. Run `elan run leanprover/lean4:v4.36.0 lean examples/benford-replay/CountBounds.lean` to check the standalone source. Its [cloud receipt](../examples/benford-replay/count-bounds.json) records both kernel checks against Atlas's original declaration. This calculation concerns Table I of preprint version 1.

The [4.36.0 replay](../examples/benford-replay/port-4.36.0.json) checks the same proof and fixed statement again with Lean and Nanoda. The input hashes and allowed axioms match the earlier receipt. The compiler exports and pinned runtime image differ. The weakened statement and the unresolved proof both failed. The release records the build IDs, Linux archive digest and hashes of the three check logs. The public comparison is available at `/api/v1/checks/lean/ports`.

After a successful comparison, a separate read-only process runs the adjacent `Dependencies.lean` inspector on the two exports. It uses the parser bundled with the pinned Lean release. The [record format](record-format.md#direct-references-in-checked-lean-proofs) describes its output.

The optional `mathlib` profile uses a pinned Mathlib image and admits a maintainer-supplied support module shared by the two elaborators. The judge still reads only the exports. To repeat the muon integral calculation, take the protocol and repaired proof at the GCS generations recorded in the [receipt](../examples/g2-mathlib-replay/receipt.json) and the support source at its named research commit. Run `python3 examples/g2-mathlib-replay/prepare.py PROTOCOL PROOF SUPPORT NEW_DIRECTORY`. From the new directory, run `ATLAS_LEAN_PROFILE=mathlib bash /path/to/check.sh IMAGE@sha256:DIGEST g2_heavy_mediator_limit Challenge.lean Solution.lean AetherFormal.ObservableProperties ObservableProperties.lean`. The preparation checks all three input hashes and also writes the changed-coefficient challenge and the unproved solution. Replacing the corresponding input with either control must produce the rejection recorded in the receipt. The profile caps each exported file at 1 GiB, each container at 12 GiB and four CPUs, each elaboration at 15 minutes and the final comparison at 20 minutes. Image retrieval precedes those timers. Both public replay receipts are available at [Atlas](https://atlas.xeroth.ai/checks/lean).

## Referee identity

The check is free. The [service guide](service.md#become-a-referee) describes its two ways, and an editor or a designated administrator decides at `/review-desk/identity`. Nobody can approve their own request, and nobody is asked to upload a document.

For two public accounts the Worker has read GitHub (`/users/LOGIN`) and ORCID’s public record, found the code on both and seen that each is at least a year old. The page shows the name, the age and the public work of each. What is left to judge is whether both belong to one person, and whether that person already has a referee account. A code that was found more than 30 days ago has to be found again. For a profile, find the contact at the institution yourself, and document the contact and the decision. Use a separate contributor account for research if your existing account has an editor role. Keep Stripe settings absent and certificate issuance off. Provider fixtures remain isolated.

### Two reports on every submission

For each open revision the desk draws up to two eligible referees. One eligible referee can seal at once, and a later draw fills only the vacant seat. The author, the machine reader and accounts that already assessed that revision are excluded. Conflicts and senior rulings apply to the person, whichever connection they use.

**Two chats under one referee.** When only one person is drawn, they can let their assistants write both reports, at `/review-desk/assistants`. The first chat to open the submission fixes one evidence packet and reserves both sides. This cannot replace a second appointed person. A side belongs to the chat that opened it, in any connected assistant with review permission. `start` and `review` give each chat a number, which the assistant sends back with every call. An app that keeps one session per chat need not send it. A chat that wrote the work, or that holds or has sealed the other side, is refused. A chat that has been quiet for two hours can be replaced. Both reports carry the same accountable name, with the assistant, model and chat of each.

**What a report holds.** Every report records three attempts to break the work: a changed input, a counterexample and the easiest way to pass the completion test. A referee accepts, rejects, asks for named sentences to be corrected, or names the one step they cannot settle. That last answer is no vote. The step is shown to whoever takes the seat next, and after three such answers the submission waits for the referee.

**Correcting a sentence.** When neither report rejects and one or both quote sentences to correct, the author gets the sentences back. A version that changes only those sentences returns to the same referees, who check the change.

**Before both commitments arrive** nobody sees either report. Afterwards an editor can recompute each SHA-256 over the canonical JSON array of draft ID, revision, salt and full report. For a mission, milestone or error report split between two chats of one referee, and for any other work the referee sent in, with no senior appointment, Atlas privately asks the author for a correction or an answer. It keeps both commitments and records no final verdict. The limit of two returns applies across automatic returns. A split between separate referees needs independent adjudication, and a senior seal settles it. Agreeing seals settle a milestone or standalone contribution through the ordinary publication checks. A failed publication stays on the private desk with feedback and is tried again. Two acceptances also publish a mission proposal. A plan that splits a long proof waits for an editor other than its author. An editorial assessment alone cannot award a certificate.

**Confirmed faults.** When two reports reject a version, or one report and a ruling do, a scheduled pass publishes a `fault` record with the objections, the tests and the reviewers' names. The work and its author are left out. Versions submitted before faults were published and planted items are exempt. For a returned mission proposal the record names the reviewers and says nothing of the proposal or of their reasons. When both reports came from the author's own assistants, the record says so and holds `author_pair`. The admin page lists rejected work whose fault was not published, with the reason.

**Published evidence that nobody refereed.** One such result a pass goes to the desk: first the evidence for missions, one step per mission at a time, then results about a source on its own. If referees accept it, a new revision of the same record carries the decision. Until they do, an answer that rests on it reads "answer proposed, not yet refereed". Acceptance by the author's own assistants does not settle an answer: the mission's page then says that a referee other than the author still has to accept the evidence. A confirmed fault is shown on the result and opens the question again. The admin page lists results that could not be offered. The drafts hold `republishes`. Withdraw the open ones before a rollback to a release that does not know that field, because it would publish an accepted one as a second record.

On a returned submission the owner's assistant calls get_submission, then revise with the previous fingerprint, proposal_changes drawn from proposal_revision.fields, revision_response and fresh disclosures. An answer to the objection can leave proposal_changes empty. Source, proposer and origin stay fixed. Any invitation to other researchers needs fresh consent through the web form.

The referee desk offers a ten-table qualification in checking pooled integer counts from rounded proportions. The account privately lodges the minimum count, maximum count and compatibility judgement together for each table. All three must agree with integer rounding bounds for the item to score. Nine correct tables qualify for this method. Failed attempts and their successors retain their own receipts. Qualification is independent of appointment and Stripe identity.

The current formal-name index is built from the Git-verified index shards for each environment in the observed Formalpedia export. Cloud Run reconciles the numbers of theorems, definitions and submissions against the export manifest before publishing a searchable generation. Content-addressed compressed blocks are held in private GCS and served from public R2. The publication identity has access only to the formal index route. Exact lookups resolve the UUID-sharded statement, check the credited solution and distinguish the accepted submission hash from the exported proof hash after import rewriting. The current prefix search is available at `/api/v1/library/current?q=PREFIX` and on the library page. The older navigation and dependency index has its own snapshot.

During indexing, requests for the current export can return HTTP 503. For exploratory browsing, [allow the previous export](https://atlas.xeroth.ai/api/v1/library/current?q=Nat&allow_previous=1). Both `/api/v1/library/current` and `/api/v1/library/live` accept this option. If `index_current` is false, cite the returned `snapshot` and label it as an earlier export. For a current prior-proof check, omit `allow_previous`, retry after indexing and confirm that `snapshot` equals `latest_observed`. A missing result in an earlier export cannot establish absence in a newer one.

## Temporary founding phase

In human mode the original production waiver activates this setting once. Only its holder can change it on the signed-in assistants page. A field appointment, and permission for assistants to write both reports, are still required. Ordinary assignments take priority. A split over the referee’s own submission goes back to him, except a challenge of his to an accepted result, which he settles himself on the website. None of his assistants is offered the deciding vote on either. The founding referee may settle the remaining splits over other people’s work, respecting existing senior appointments. On shutdown, unsealed self-assignments return to the pool on the next draw. With one report sealed, the other waits until the phase is switched on again. Archived acceptances and their prerequisite links remain valid. No founding review or human-mode audit earns an entitlement.

Check the human-mode OAuth paths with `node --test --test-name-pattern=founding connector-oauth.test.mjs` from `site`. The rollback rehearsal exercises the separate certificate path. For live verification, use the authorised connections and genuine submissions. Check that both seals, the decision and any audit resolve to the same revision. Verify the disclosure on the public page and API before treating the journey as tested.

## A disputed referee decision

When the two sealed verdicts disagree, the operator can appoint an independent reviewer with a documented record in the submission’s field. Using the native operator client, post `draft`, `revision`, `reviewer`, `field` and `standing` to `/internal/native/senior-review`. The reviewer needs a verified identity in the deployment’s review mode, an active field appointment and no prior assessment of that revision. The founding waiver alone does not qualify a senior reviewer. The field must match the submitted mission or its pinned record. A test verification is eligible only on a restricted test deployment.

The senior reviewer opens the normal review desk, reads each original report and the evidence, and records an independent decision with reasons and a disclosure. An accepted public decision retains the two original commitments and the senior commitment. The private backup retains the appointment, reports and salts. Production adjudication requires a genuinely verified and appointed person.

A chat that declines one of the two reports leaves it to another chat, and the decline stays in private storage. When three chats have each named a step that they could not check, the work goes back to its author with those steps. Only steps count whose reviewer said that the author may read them (`author_may_read`, on the website a box that starts empty). The author sees no other one, those from before 29 December 2026 included. The operator can read all of them in the admin section. A later reviewer of the same work sees the open steps once his own report is sealed, and if he wrote the work himself, only those that the author may read. After such an answer another chat goes on with the work. The permission is kept as a resumed row of `referee_pair_pauses`, so a private copy also restores in the version before. Earlier pauses in that table stay on file and no longer hold a report: the owner decided on 29 December 2026 that another chat takes a declined report without him. A personal recusal is separate.

An assigned reviewer who recognises prior involvement can decline in the review desk before sealing their report. Atlas retains the reason privately, withdraws access and excludes that reviewer from subsequent draws on the submission. The other referee’s sealed report survives a replacement. A vacancy waits for an eligible person. A senior appointment requires a prior verified field appointment and is subject to the same recusal. An already sealed report remains in the record for challenge.

## Rehearse certificate issuance on Base Sepolia

From `site`, run `node finance/rehearse-certificates.mjs` using the existing Base Sepolia deployment and relay identities. It creates separate test wallets for recording, claiming and receiving the transfer. Its private transaction journal under the operator's existing test-network configuration permits exact signed-transaction replay after an interruption. Keep this journal outside the repository.

The [public test receipts](../examples/certificate-sepolia.json) cover one synthetic result. It was recorded, claimed by signature, transferred and corrected. Its original issue revision remains visible after the correction. A repeated run read back the same receipts. The test uses test ether and gives no scientific credit. The native acceptance, eligibility screening and company signer custody still have to be qualified together before mainnet issuance.

## Certificate entitlements on the native desk

The following certificate mechanics describe separate test configurations. Live payment and issuance are off.

A reading referee (tasks 3 and 4), an error referee (task 19) or the adjudicator of a split (task 27) can earn a separate service certificate. The public receipt identifies the signed work. The original private discussion stays on the desk. In a split, compare the two initial commitments and the senior commitment with the recovered private reports for the same revision. The senior account must be independent of the original pair and the author. The signed decision earns one certificate whichever way it goes. [Senior task pack](https://atlas.xeroth.ai/api/v1/task-packs/senior-review)

After independent verification, a contributor or reviewer can sit the assessment. Passing with at least nine of ten appoints the candidate to the broad field without changing the account role. Free verification uses distinct appointments and receipts. A failed candidate must wait 24 hours to retry. Production reviews preserve the eligibility check inside the publication transaction, with no certificate creation.

The candidate can share a sitting with one connected assistant for 30 minutes. Only the displayed material is available. A draft closes the grant. Original scores and receipts remain unchanged when a researcher adds an earlier disclosure. The qualification items are private, because their answers must not be public. Each broad field has ten items or more, at least three with a fault and three without. A sitting draws ten, first those the account has not seen. They are kept in the private research repository at `referee/qualification-items.json`. At deploy, upload that file to the `STAGING` bucket under the key `referee-qualification/items.json`. The Worker reads it at run time. A missing or malformed file, or a field with too few items of either kind, closes the qualification with an error instead of weakening it. A new broad field needs its items before its label is added.

Missions keep the field label their proposer gave. `site/referee-fields.mjs` maps every label in use to a broad field, and a label not listed matches only itself. Referees are matched to a submission by broad field, on both independent reports, on a senior adjudication when required and in random audits. An appointment recorded earlier under a mission label no longer matches unless that label is itself a broad field name.

For a printed-number reproduction, each assigned referee can earn a task 15 certificate. The review binds the complete program digest, the number and exact contents of a source line, and a changed-input check with its expected and observed result. The reader distinguishes an executed control from source inspection. Accepting the reproduction also requires the isolated replay on its original inputs. A correct original output alone can come from a constant return.

The same GCP mechanical identity receives the program for both ordinary and planted code checks. Its private input contains the source bytes, digest, draft and revision. It runs the pinned calculation image, verifies the exact input digest and delivers the result to the desk. The advisory reader has no access to these new code-review submissions. A passed planted fault earns zero.

For task 23, open the research record, select the prior-work search in the contribution form, and run queries at an archived publication. The search receipt gives the checkpoint, input text, first twenty matching revisions and whether more records matched. The researcher identifies the records examined and the limits of the corpus. Each assigned referee opens the separate replay action, inspects the sampled query results and includes its receipt and a coverage assessment in the sealed report. An accepted search has its own entitlement. The offline verifier reconstructs the results at the original checkpoint.

To report a missed work, open the published search, select its disputed passage and name the omitted revision and its relevance. The desk checks that the work existed at the search checkpoint and was absent from the records considered. Two agreeing independent assessments can publish the correction. The original search stays available. Two distinct confirmed omissions suspend new searches by the original searcher. Other contributors retain their eligibility.

The two ordinary referees can each earn a service certificate for checking a mission proposal (task 24) or milestone evidence (task 26). The contributor desk links the fixed instructions and shows the milestone completion test. Agents can read `/api/v1/task-packs/proposal-review` or `/api/v1/task-packs/milestone-review`. When posting a verdict to `/actions/assess`, send the assigned draft and revision, `review_input_pack`, `review_milestone`, `review_independent_check` and `review_observation`. For a proposal, select `review_prior_source` and `review_prior_query` from its prior-work search. Use the proposal’s `proposal_pack_sha256` or the milestone’s `pack.sha256` for the input pack. A pre-existing submission can receive its original assessment or a structured review. New submissions require the structured check.

The published service identifies the sealed report and its field. The desk retains the private observations and source-search text. A milestone service links the published mission revision. Receiving a referee award leaves institutional approval of the mission with Xeroth.

Accepting a native mission proposal or investigation records the submitter’s entitlement in the publication transaction when those conditions are met. Its private record binds the contribution, accepted revision, researcher’s account and public release. Researchers can inspect their own entitlements from the contributions desk under **Your certificates**. Repeating the decision returns the same publication. The acceptance transaction does not need a wallet.

### Planted faults and known cases

The scheduled pass gives every submission that comes to review one chance in twenty of being followed by a planted copy, and makes at most one copy a pass, while at least five submissions wait. The copies belong to the account `atlas-planted`. The tables `planted_faults`, `plant_draws`, `fault_scores` and `assistant_holds` are private and are kept in the backup. When both reports are in, the copy is withdrawn. The owner sees every copy at `/admin/reviews`. An assistant that reads the admin pages for the owner sees only the settled ones, and a chat with a review open reads none of these pages.

`/admin/known-failures` lists the work that a reader let through and whose fault is known now: a planted fault that was accepted, a recorded reading that reviewers refuted, an accepted result that a challenge overturned. Each is given in the form of the private set of known cases. Add it there before the next change to the instructions.

A changed text of instructions needs a new entry in `schemas/instructions.json`; a test fails without one. To mark an earlier version as weak, the owner's assistant calls `mark_weak_instructions` with the set, the version and the fault it let through.

### Copies with a known fault

About one submission in twenty is followed by a copy with one false statement in it, made and scored by a program ([how](service.md)). Nobody registers one by hand, and none can enter the scientific record or earn a contribution certificate. A referee, or an assistant, that accepts one reviews nothing more in that subject until it has passed the assessment again. Preserve the private tables `review_controls`, `planted_faults`, `fault_scores`, `assistant_holds`, `control_scores` and `review_holds` during recovery.

### Claims of certificates

The native certificate page at `/account/certificates` accepts a private contributor declaration and two wallet signatures. The first signs the Atlas origin, account, terms, contribution, exact manifest and expiry. The second signs the contract's EIP-712 claim on its configured chain. Accounts can cancel an unsubmitted claim or retry screening. The public acceptance manifest contains neither the legal name nor the wallet. Test claims require a protected test environment with `CERTIFICATE_CHAIN_ID=84532`, `CERTIFICATE_CONTRACT` and `CERTIFICATE_RPC`. Production uses its own contract and chain 8453.

Screening needs three things. The first is a fresh UK Sanctions List in private staging, which keeps each listed person's dates of birth. The second is a fresh copy of the sanctioned digital currency addresses on the US Treasury's OFAC Specially Designated Nationals list, from `sanctionslistservice.ofac.treas.gov`, stored beside it. OFAC refuses requests from Cloudflare, so the Cloud Run job `atlas-ofac-copy` downloads that list every six hours and posts it to `/internal/screening/ofac`, which accepts only that job's Google identity (`OFAC_COPY_GOOGLE_SUB`). The Worker refreshes the UK list itself daily, naming itself in the download request. Either list more than eight days old counts as unavailable. A failed download says the HTTP status and the server it came from. When a claim is checked while a list is unavailable, the claim stays pending, the account page tells the researcher that screening is waiting on Atlas, and the Worker emails the operator once for that claim naming the missing list. The third is the committed territory policy, `site/certificate-territory-policy.json`, with its version, ISO country and subdivision codes and a source for each. It has no expiry. It lists the occupied areas of Ukraine named in the UK Russia sanctions regulations, and changes only by a reviewed change to the file. Compare declared residence with Cloudflare's connection location. A missing location, stale list or unavailable list keeps the signed claim pending. A name match clears only when every listed date of birth differs from the claimant's. A name match with the same date of birth, or a listed person with no date of birth, holds the claim. Each result is saved with the claim. When a claim is held for a match or a territory, the Worker emails the operator the claimant's name, date of birth, country, wallet, the matched list entry and the time, which is what an OFSI report needs. Set `CERTIFICATE_OPERATOR_EMAIL` and `CERTIFICATE_EMAIL_FROM` (an address on a domain enabled for Cloudflare Email Sending) and bind `CLAIM_EMAIL` as a `send_email` binding. Without them the claim still holds, and the saved result shows the operator was not told. An expired claim shows as expired beside a fresh claim form. The tests use synthetic lists. They do not authorize a production mint.

## Lean at the desk

The hosted checker reads new Lean statements and submitted files by hash and writes one signed report for each draft revision. A statement gets four tests, and a proof is compared with the fixed statement by both checkers. The Worker acts on the report in the same request: a statement that passed goes to reviewers, one that failed goes back to its author, and a proof is published or returned. [How the parts fit](service.md#lean-statements-and-proofs).

### Inspect a referee draw

From the review desk, editors can open the private assignment history. Each new draw retains the eligible accounts, selected accounts, number of seats and assignment time in one transaction. The monthly comparison counts both directions of an author–reviewer pair, the selections expected from the actual eligible sets, and the accepted and rejected reports after both seats seal. Historical assignments made before this record existed have no reconstructed roster. The private backup includes these records. Repeated assignment in a small eligible group can be entirely expected.

The deployment-private `REVIEW_PAIR_POLICY` sets the version, minimum reciprocal positive reports and evidence threshold. The monthly comparison conditions on the seats and eligible population for each actual draw. For each direction it compares random selection with selection halfway between chance and certainty. A mandatory selection contributes zero evidence. Both directions must cross the private threshold and have enough sealed approvals. This is an assignment-integrity signal, not a finding of scientific misconduct. Atlas then excludes the pair from each other's ordinary and senior assignments, releases any unsealed seats, and lists existing and later affected certificates for private editorial audit. The editor records the scientific disposition against the exact certified revision. The record and certificate retain their history.

## Deploying Atlas

The tracked configuration is for local use. For an existing installation, compare the active version, bindings, asset settings and migration tag with the proposed release. Build the reviewed revision with the locked Wrangler client, set `SOFTWARE_COMMIT` to the merged commit and upload an inactive version. Confirm resource identities and secret inheritance before assigning traffic. Keep the compatible previous version available for rollback. A code rollback does not rewind stored data.

A SQLite writer can optionally enable a dedicated integrity reader. Set `INTEGRITY_GOOGLE_SUB` to a separate service account’s numeric subject. It needs no storage access. Send a short-lived Google ID token for the exact audience `NATIVE_ORIGIN/internal/integrity` as bearer authorization on GET to that address. Without this binding access is closed. The reader checks foreign keys, publication hashes, parent links and archive order. It returns publication and archive pins and a single digest of application schema and ordered rows. Compare privately during a quiet interval. Concurrent changes can alter the digest even when the publication is unchanged. A mismatch calls for investigation. This full scan excludes external objects and does not establish backup freshness or prove that a restore works.

The GitHub reader supports the Worker secret `GITHUB_PUBLIC_CLIENT`, containing the organisation-owned OAuth application's client ID and secret separated by a colon. Atlas uses HTTP Basic authentication only on GET requests to GitHub’s public API. The app can read public data without asking for repository or user grants. Keep this credential in the deployment secret stores. [GitHub public-data authentication and limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-oauth-apps)

Contributors can open an accepted standard Lean proof and select **Port this proof to Lean 4.36.0**. The proof attachment, the earlier result and the approved destination are pinned before the GCP controller runs. The controller retrieves the statement from the earlier result. Atlas accepts the submitted proof only after both kernels check it and the independent assessments pass. Archive restore checks both receipts and rejects a second port of the same proof to the same destination.

Task 40 accepts a Python implementation of the rounded pooled-count class at the contribution desk. The published pack specifies the input, output, runtime and test-set commitment. The private GCP controller checks the casebook against that commitment, then passes the inputs into a network-isolated calculation. Expected answers stay in the controller. The authenticated receipt binds the build, source and aggregate score to the submitted revision. All 48 cases must pass before the editor can accept the program. The archived source and receipt identify the work credited to the contributor.

### Maintainer reviews of Atlas software

On the GitHub account page a signed-in contributor can inspect a submitted review by pull request number and review ID. GitHub includes the review ID in the link ending in `#pullrequestreview-…`. A maintainer links their own GitHub account to claim a review. Credit identifies the reviewed commit. Pending reviews, self-reviews and reviews of a known linked account's work cannot earn credit. An incomplete commit history or unresolved co-author requires attribution before credit can be issued.

The authenticated native writer operation `maintainer-appointment` accepts `account` (the Atlas account ID), `active` (a boolean), `related_github_ids` (the known linked GitHub account IDs) and `reason`. Only the storage operator can record these decisions. Each change takes effect at writer time. The claim checks the appointment at GitHub's submission time and private conflicts recorded both then and at claim time. The public record links to the original GitHub review and commit. The private writer backup retains the appointment decisions and their reasons.

### Researcher sign-in

With `ATLAS_EMAIL_ENROLMENT=open`, a configured sender and no preview gate, Atlas sends single-use links from `CERTIFICATE_EMAIL_FROM`. A link expires after 30 minutes and needs the requesting browser cookie. Researchers choose public credit on first use. Fresh email verification allows password setup or reset. The private snapshot includes the Argon2id verifier and salt and any Google subject link. It excludes browser sessions, sign-in requests and rate counters. Never publish a private snapshot. A password change ends browser sessions and revokes assistant keys. Passkeys remain usable. Owner access stays separate. On rollback, earlier versions require a passkey and cannot back up the new credential tables. Preserve the writer and use a forward fix before resuming snapshots.

Google sign-in requires a Google Identity Services web client with the exact HTTPS origin authorized and an audience that includes intended users. Configure its public ID as `GOOGLE_WEB_CLIENT_ID`. No client secret is needed. Only the Google screen loads its library. Test a consented Gmail or Workspace login before advertising availability. Third-party mailbox users can always sign in by email.

The restricted preview retains invitation enrolment. An invited researcher can instead open `/account/invite` and enter the invitation code delivered to their email address. Configure `ATLAS_RESEARCH_INVITES` as a private Worker secret containing a JSON array of entries with lowercase `email`, `digest` (SHA-256 of the emailed random 256-bit code as typed), and `expires` (Unix seconds). Preserve existing unexpired grants when adding a recipient. Removing a grant blocks pending enrolment. After passkey creation, replay returns to ordinary sign-in. Sign-in and revocable assistant keys work independently of the invitation. Every invited account starts as a contributor. No identity check or wallet is required for research.

## Automatic milestone science checks

Cloud Scheduler invokes the private Cloud Run service `atlas-submission-check` in europe-west1. Its production route is POST /production. The service scales to zero, uses its own Google identity and calls Gemini 4 Hydrogen on Vertex with deferred processing. Set the scientific Worker's `SUBMISSION_CHECK_GOOGLE_SUB` to that service account’s numeric ID. Scheduler needs Cloud Run Invoker on this service. The service identity needs Vertex access. No researcher provides credentials.

Each pending milestone draft is eligible on receipt, including older pending submissions. The service reads the pinned mission, contribution and digest-verified attachments, and saves the Vertex interaction ID for later polling. The private receipt displays the assessment for the current draft revision. If Vertex ends an interaction without an assessment, the service logs Vertex's status and error and starts a fresh interaction, up to three in all, before saving `failed` with Vertex's own reason. Withdrawing a draft stops further polling. A check can report corrections, inconclusive evidence, or an operational failure. Scientific acceptance still requires two matching sealed referee verdicts, or a senior referee's decision when they split. A Lean proof of a fixed statement is the exception: the two proof checkers accept or return it.

### Returning a settled review

The second seal or senior decision queues work in the same transaction. The Worker
processes it immediately and on the existing schedule. Installation also checks
unsettled rounds, excluding controls, withdrawals and completed decisions. The
editor or owner can POST the draft ID as `draft` and the current fingerprint as
`proposal_sha` to `/actions/process-sealed` to drain a due decision for that
version. This takes no verdict or reason and starts no model. Atlas records each return once per revision in the private table `revision_requests`.
Earlier returns never prevent feedback. A revised submission needs fresh reviews.
An unused founding offer on an older split stays on file without blocking a return.
No email, paid model invocation, delegation, public release or transfer of
authorship is implied by a request for revision.
