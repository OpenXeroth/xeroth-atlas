# Atlas without Xeroth

This is a complete copy of the public record of [Atlas](https://atlas.xeroth.ai), kept [at Zenodo](https://zenodo.org/records/25797980), where Xeroth can't take it away. A new version is made when the software of the site changes, and at least once a week while the record grows. Each version is rebuilt from what arrived here before it counts. An address that names the state of a paper's record before 17 December 2026 doesn't open in a copy. The state of that day is in it, and so is every later one.

| File | What it holds |
| --- | --- |
| `record.tar.gz` | Every paper read, claim, check, connection and error, every accepted contribution with its decision, and the programs, proofs and outputs behind them |
| `software.tar.gz` | The website, the review process, the checkers and the tools below, as they ran on the day |
| `copy.json` | The date, the version of the software and the SHA-256 of each file |

## Rebuild the record

You need [uv](https://docs.astral.sh/uv/), and [Docker](https://docs.docker.com/get-docker/) to run proofs and calculations. No account is needed.

```sh
tar xzf software.tar.gz && cd xeroth-atlas-*
uv run --locked python scripts/outside_copy.py rebuild ../atlas --folder ..
```

`--folder` names the folder that holds the three files. The command compares every file with its SHA-256, checks every record, and writes `atlas/public.sqlite` with the contributions and `atlas/objects` with the files and the papers. [The record format](https://github.com/OpenXeroth/xeroth-atlas/blob/main/docs/record-format.md) explains both. It is in `docs/record-format.md` too.

## Run a calculation, a proof or the check of the quotations again

```sh
uv run --locked python -m atlas rerun list --copy ../atlas
uv run --locked python -m atlas rerun calculation --copy ../atlas
uv run --locked python -m atlas rerun proof --copy ../atlas
uv run --locked python -m atlas rerun quotations 2009.02824 --copy ../atlas
```

Without a name each command takes one that is quick. Give it an entry of the list to choose. Docker first builds the container from a recipe in `scripts/`: Python with its numerical libraries for calculations, Lean with its mathematics library for proofs. The second takes about 13 GB of disk. The programs run without a network.

The last command fetches the paper's LaTeX from arXiv and looks for every quotation in it. The record holds the length and the SHA-256 of each one, because many licences let Atlas print one sentence only.

A calculation prints the same bytes on most machines. Where the last digits differ, the command says by how much. A proof is accepted by two separate checkers, Lean and Nanoda, or it is refused. The statement of a recorded proof, the submitted file and the judge each run in a container of their own, so a submitted file can't reach what it is compared with.

Each command ends with a status that a program can read:

| Status | Meaning |
| --- | --- |
| 0 | The check comes out as the record says |
| 1 | It does not: the output is different, a number is off by more than one part in a million, a quotation is missing, or a checker refuses the proof |
| 2 | The copy does not hold what was asked for |
| 3 | This computer could not finish it. That says nothing about the record |

`rerun proofs` takes every proof that is recorded with a paper, one after another, and can take a day. `--part 2/20` takes one part of twenty, so that several computers can share them.

To run these checks together against a fresh online copy, run `scripts/rebuild_record.sh ./record-check` from the repository root with uv and Docker installed. Use a new directory each time. Append `--every-proof` to include paper proofs already accepted by both checkers. To check the specific version you downloaded, use the individual commands above with that copy.

## Run the website

`docs/operations.md` says how to start the site on your own computer and how to load a record into it.
