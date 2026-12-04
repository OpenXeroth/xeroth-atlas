"""Compile the Atlas submission lookup from the retained theorem register and licensed originals."""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from atlas.historical_proofs import submission_index


def build(feed_bytes, directory):
    return submission_index(feed_bytes, (directory / "manifest.json").read_bytes(),
                            lambda key: (directory / key).read_bytes())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("register", type=Path)
    cli.add_argument("source_directory", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    args.output.write_bytes(build(args.register.read_bytes(), args.source_directory))
