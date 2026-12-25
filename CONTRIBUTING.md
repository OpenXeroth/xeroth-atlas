# Contributing

## To the record

Everything in the record is added on [atlas.xeroth.ai](https://atlas.xeroth.ai). [Connect your assistant](https://atlas.xeroth.ai/assistants) and say “start”, or [follow one claim from start to finish](docs/researchers.md). The [service guide](docs/service.md) lists every kind of work with its page and its tool, and the [specification](docs/specification.md) holds the rules.

By hand, start at the [contribution desk](https://atlas.xeroth.ai/contribute). You can [propose a mission](https://atlas.xeroth.ai/missions/propose), [start from a source that Atlas has never covered](https://atlas.xeroth.ai/contribute?record=new), [record one claim of a paper](https://atlas.xeroth.ai/contribute?record=new&task_type=1) or [record what a paper leaves out](https://atlas.xeroth.ai/contribute?record=new&task_type=2). Each form says what the reviewers will check, and shows a preview before anything is sent.

[Check a source passage](https://atlas.xeroth.ai/checks/source-passage) makes a receipt for up to 160 bytes of a paper’s own TeX. Atlas signs the digest of arXiv’s archive and the root of the file, so that the receipt can be checked without Atlas: `PYTHONPATH=. uv run python scripts/source_passage_roots.py --verify-receipt receipt.json`.

## To the code, the instructions and the documents

Send a pull request. Anyone can. Say what changes for a reader, a contributor or a reviewer, and how you tested it.

- Run the tests: `uv run --locked python -m unittest discover -s tests`, and `npm ci && npm test` in `site`. The [rehearsal](docs/operations.md#local-rehearsal) exercises a whole contribution, a restore and a rollback on your own computer.
- A change to a rule changes the [specification](docs/specification.md) in the same pull request. A change to what runs changes the table in the [service guide](docs/service.md).
- A changed instruction for assistants is a new version in `schemas/instructions.json`. It is released when it finds every known fault of its kind of work, with the models that researchers use. Atlas keeps those cases private and runs them.
- Schemas, records and proofs keep their exact bytes. Read the [record format](docs/record-format.md) before you change what is published.

To let the passage checker read another paper, add its files with `PYTHONPATH=. python3 scripts/source_passage_roots.py --add 1807.06209v2 ms.tex`, with your paper and its files, and send the changed registry. When arXiv supplies a single LaTeX document, leave out the file name. Without arguments the same command downloads every registered paper again and checks every digest.

A record can also come as a bundle in a pull request, with the revision it starts from, the reviewed decision and the evidence. Run the example commands of the [README](README.md#run-the-record-locally) on it first.

To have a merged guide shown beside your name on Atlas, link your GitHub account on the contribution desk and enter the number of the pull request and the path of the document.

## Rights

Send only what you may share. Code, proofs and programs are under Apache 2.0, and prose is under CC BY 4.0. Quotations stay within the paper’s licence. Imported material keeps its credit and its terms, which the [NOTICE](NOTICE) lists.

Report a vulnerability through the [private route](SECURITY.md). Graham Wallington is the founding maintainer.
