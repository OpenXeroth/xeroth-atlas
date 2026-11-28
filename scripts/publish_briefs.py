"""Publish the migrated work briefs as citable targets for the Atlas review desk."""

import argparse
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.records import record, status, write_bundle
from atlas.remote import publish


def bundle(directory):
    data = json.loads((ROOT / "site/research-briefs.json").read_text())
    changes = []
    for task in data["tasks"]:
        content = dict(
            title=task["title"],
            body="\n\n".join(
                [
                    task["summary"],
                    task["question"],
                    *task["steps"],
                    task["deliverable"],
                    task["scope"],
                ]
            ),
            field={
                "reading": "Source verification",
                "proof": "Formal verification",
                "experiment": "Experimental research",
                "dataset": "Data analysis",
            }[task["kind"]],
            created_at=None,
            authors=[],
            contributors=[],
            relations=[],
            artifacts=[],
            supersedes=[],
            sources=[
                dict(
                    url=s["url"],
                    locator=s["title"],
                    version=s.get("sha256")
                    or ("Cited in task " + task["source_sha256"][:16]),
                    correspondence="Source listed in the migrated task",
                )
                for s in task["sources"]
            ],
            citation=task["url"],
            version=task["source_sha256"],
            licensing="CC BY 4.0",
            provenance=dict(
                origin="migrated_aether",
                snapshot=data["source_commit"],
                locator="site/community.mjs#" + task["id"],
                tool_version="xeroth-atlas/1",
                assistance="Codex migrated the existing task and its source references.",
            ),
        )
        changes.append(
            (record("source", task["atlas_id"], content), status("migrated_aether"))
        )
    write_bundle(directory, changes, [], [])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--target", required=True)
    parser.add_argument("--credential-file", type=Path, required=True)
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        directory = Path(tmp)
        bundle(directory)
        print(json.dumps(publish(directory, args.target, args.credential_file)))
