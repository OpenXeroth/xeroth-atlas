# Xeroth Atlas

Xeroth Atlas publishes scientific claims, their evidence, corrections and unresolved questions. Researchers can investigate an existing record or start from a new source. Each accepted finding carries its authorship and the exact revisions it uses. [Research collections](https://atlas.xeroth.ai/collections) · [Investigations](https://atlas.xeroth.ai/investigations) · [Historical theorem results](https://atlas.xeroth.ai/proof-returns)

The [specification](docs/specification.md) rewards accepted work with research certificates: one unique token per accepted result, pointing to its public proof record. Xeroth will not pay contributors in a fungible token; [the regulatory position](docs/regulatory-position.md) explains why. [Paying researchers in Xeroth](docs/payments.md) documents the fungible token test deployment on Base Sepolia that runs today, which the certificates replace.

## Run the record locally

Install Python 3.11 or newer and uv. Node 22 or newer runs the optional Worker. From a fresh checkout:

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

## Two worked examples

For each output pixel, the observed mean transmission amplitude equals the true column mean amplitude multiplied by the reference amplitude. Recovery by normalization also needs a constant positive gain across output pixels. Two identical input rows `(1, 0)` have the same mean intensity but column gains of one and zero. Atlas preserves the paper claim, the formal hypothesis and the counterexample separately. The accepted Lean proof is credited to terra-mathbot. Matthias Hofer and Sophie Brasselet wrote the paper. [Paper](https://arxiv.org/abs/1904.10695v1) · [Prove2Me submission](https://prove2.me/submissions/8539b3ea-28d0-44a3-8d57-8f5af2240843)

The independent algebra example credits @wamlart for its statement and solution. Its exported statement contains a proof placeholder. The solution has its own identity and checksum. [Original theorem](https://prove2.me/theorems/8684af4e-46ad-44de-929e-2e7646efff8f)

[Contribute](CONTRIBUTING.md) · [Record format](docs/record-format.md) · [Operation and recovery](docs/operations.md) · [Migration audit](docs/migration-status.md) · [Specification](docs/specification.md) · [Regulatory position](docs/regulatory-position.md) · [Origin and rights](NOTICE)

## Public service

[Browse Atlas](https://atlas.xeroth.ai/explore) · [Missions](https://atlas.xeroth.ai/missions) · [Integer-count checker](https://atlas.xeroth.ai/checks/pooled-counts) · [Kernel replay receipts](https://atlas.xeroth.ai/checks/lean) · [Public archives](https://atlas.xeroth.ai/downloads) · [Formalpedia coverage](https://atlas.xeroth.ai/api/v1/imports/formalpedia)

The acoustic example preserves Aether’s correspondence note on Larose, Lobkis and Weaver’s Gaussian expansion next to the public formal statement by @Xeroth and the accepted submission by @fl-39. Its proof status and its correspondence to the printed equation are recorded separately. [Original theorem](https://prove2.me/theorems/1f8cd0be-fd9d-4305-a0b5-6600edac5944)

Atlas references the pinned Formalpedia export for ordinary records and proofs. Its hosted indexes support search and dependency navigation. Atlas preserves the exact evidence used by its own publications.

The [Aether inventory](examples/aether-inventory.json) counts the historical paper record files at the migration commit. The [optics migration](examples/migration-result.json) and [acoustics migration](examples/gaussian-migration-result.json) identify individual conversions and exclusions.
