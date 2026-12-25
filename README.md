# Xeroth Atlas

Xeroth Atlas publishes scientific claims, their evidence, corrections and unresolved questions. Researchers can investigate an existing record or start from a new source. Each accepted finding carries its authorship and the exact revisions it uses.

The [white paper](docs/white-paper.md) explains why Atlas exists and how it works.

## Start with a question

- [Investigate a claim from an optics paper](docs/researchers.md). Try the two-pixel example by hand or copy a task into a chat.
- [Browse papers](https://atlas.xeroth.ai/papers) or [find an open mission](https://atlas.xeroth.ai/missions). You can read and try a task before signing in.
- [Connect an assistant](https://atlas.xeroth.ai/assistants) to draft in chat. You can separately authorize submissions and assigned reviews. Check the permissions on the sign-in page.

[Apply to referee](https://atlas.xeroth.ai/review-desk) for free. Another person checks your professional identity before a private field assessment. Scientific credit remains separate from certificates. Live certificate issuance and payments are off. [See the current service and testing limits](docs/service.md).

## Run the record locally

Install Python 3.11 or newer and uv. Use Node 24 for the Worker and site tests. From a fresh checkout:

```sh
uv sync --locked
uv run python -m atlas validate examples/optics
uv run python -m atlas publish --manifest examples/optics/manifest.json
uv run python -m atlas publish --manifest examples/formalpedia/manifest.json
uv run python -m atlas restore --database .atlas/restored.sqlite
uv run python -m unittest discover -s tests
```

To browse, preview submissions and exercise review against local D1 and R2:

```sh
(cd site && npm ci)
uv run python scripts/install_example.py
(cd site && npx wrangler dev --port 8793)
```

Open [the local catalogue](http://localhost:8793/explore). The installer requires a fresh Worker database. The Python store and the Worker share the release format. The Worker exports accepted events on its scheduled run. An operator can flush the outbox through the authenticated internal endpoint.

For the local contribution rehearsal on Linux, run these commands in a clean checkout. The exercises start their own loopback Workers and discard the test accounts, databases and archives on exit.

```sh
(cd site && npm ci && npm test)
uv run --locked python tests/rehearse.py
```

See [what the rehearsal tests](docs/operations.md#local-rehearsal) and [how to exercise rollback and recovery](docs/operations.md#rehearse-a-code-rollback-and-private-writer-restore).

## Two worked examples

For each output pixel, the observed mean transmission amplitude equals the true column mean amplitude multiplied by the reference amplitude. Recovery by normalization also needs a constant positive gain across output pixels. Two identical input rows `(1, 0)` have the same mean intensity but column gains of one and zero. Atlas preserves the paper claim, the formal hypothesis and the counterexample separately. The accepted Lean proof is credited to terra-mathbot. Matthias Hofer and Sophie Brasselet wrote the paper. [Paper](https://arxiv.org/abs/1904.10695v1) · [Claim in Atlas](https://atlas.xeroth.ai/papers/1904.10695?record=claims%2Fc003) · [Submission history (JSON)](https://atlas.xeroth.ai/api/v1/proof-returns/8e898505-1866-44d1-b3f8-b861f9e70989)

The independent algebra example credits @wamlart for its statement and solution. Its exported statement contains a proof placeholder. The solution has its own identity and checksum. [Formal statement](https://atlas.xeroth.ai/records/urn%3Axeroth-atlas%3Astatement%3Ab973592c-8cee-5891-8f1c-cf5eb7ff8ce5/revisions/08a5deb01feb0134fc43612ca42121c008a3eae7e51f2dd5f4eebcb1ca41f109) · [Accepted submission](https://atlas.xeroth.ai/records/urn%3Axeroth-atlas%3Aevidence%3A275445a0-ecae-53c9-9337-a02f7a88d150/revisions/d4d1fca5e0e927b78b159ec24c8ee2a6eb8add0ab5d7451019f22fda8bbd1f8c)

[White paper](docs/white-paper.md) · [Contribute](CONTRIBUTING.md) · [Record format](docs/record-format.md) · [Operation and recovery](docs/operations.md) · [Specification](docs/specification.md) · [Regulatory position](docs/regulatory-position.md) · [Origin and rights](NOTICE)

## Public service

[Browse Atlas](https://atlas.xeroth.ai/papers) · [Missions](https://atlas.xeroth.ai/missions) · [Integer-count checker](https://atlas.xeroth.ai/checks/pooled-counts) · [Reported-test calculator](https://atlas.xeroth.ai/checks/reported-test) · [Kernel replay receipts (JSON)](https://atlas.xeroth.ai/api/v1/checks/lean) · [Archive recovery](docs/operations.md#publish-and-restore) · [Historical theorem results (JSON)](https://atlas.xeroth.ai/api/v1/proof-returns) · [Formalpedia coverage](https://atlas.xeroth.ai/api/v1/imports/formalpedia)

The acoustic example preserves the original correspondence note on Larose, Lobkis and Weaver’s Gaussian expansion next to the public formal statement by @Xeroth and the accepted submission by @fl-39. Its proof status and its correspondence to the printed equation are recorded separately. [Archived theorem (JSON)](https://atlas.xeroth.ai/api/v1/proof-returns/1f8cd0be-fd9d-4305-a0b5-6600edac5944)

Atlas references the pinned Formalpedia export for ordinary records and proofs. Its hosted indexes support search and dependency navigation. Atlas preserves the exact evidence used by its own publications.

The [historical inventory](examples/aether-inventory.json) counts the historical paper record files at the migration commit. The [optics migration](examples/migration-result.json) and [acoustics migration](examples/gaussian-migration-result.json) identify individual conversions and exclusions.

## Research

[How and why large language models fail at scientific reasoning](docs/llm-scientific-reasoning.md) reviews 649 sources on where AI models fail at scientific work and why, and measures how far the checks now in use can be relied on.
