"""Bind the checker receipt to the actual selected evidence and retain its exact inputs."""

import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.records import bundle, check, digest, pin, link, record, status, write_bundle  # noqa: E402
from atlas.examples import content, meta  # noqa: E402
from atlas.formalpedia import identity  # noqa: E402


def retain(src, run, receipt, out):
    raw = receipt.read_bytes()
    info = json.loads(raw)
    check("replay-receipt", info)
    plan = json.loads((run / "plan.json").read_bytes())
    for k in [
        "evidence",
        "theorem_id",
        "submission_id",
        "solution_sha256",
        "formal_target",
        "environment",
        "inputs",
        "consumed",
    ]:
        if info[k] != plan[k]:
            raise ValueError("Receipt and plan disagree: " + k)
    if info["state"] != "replayed" or set(info["axioms"]) - {
        "propext",
        "Classical.choice",
        "Quot.sound",
    }:
        raise ValueError("No eligible replay")
    rs = [r for _, r in bundle(src)[1]]
    proof = next(r for r in rs if pin(r) == info["evidence"])
    target = next(r for r in rs if pin(r) == proof["content"]["target"])
    if (
        proof["content"]["submission"]["id"] != info["submission_id"]
        or target["content"]["formal"]["theorem_id"] != info["theorem_id"]
    ):
        raise ValueError("Wrong selected proof or target")

    def archive_url(data):
        h = digest(data)
        return f"https://archive.atlas.xeroth.ai/objects/sha256/{h[:2]}/{h}"

    c = content(
        "native_atlas",
        digest(raw),
        "isolated Lean replay",
        "Atlas replay of " + info["formal_target"],
        "The kernel checked the selected solution against the target type in the recorded environment.",
        target["content"]["field"],
        "CC-BY-4.0",
    )
    c.update(
        created_at=info["observed_at"],
        formal=target["content"]["formal"],
        submission=proof["content"]["submission"],
        target=pin(target),
        method=info["checker"],
        outcome="replayed",
        limits="The checker establishes the formal consequence under the recorded hypotheses. Source correspondence and experimental validity require separate evidence.",
        contributors=proof["content"]["authors"] or proof["content"]["contributors"],
        sources=proof["content"]["sources"],
        relations=[
            link(target, "proves", "exact checked type"),
            link(proof, "requires", "selected proof and its dependency closure"),
        ],
    )
    files = [raw]
    c["artifacts"] = [meta(raw, "checker_receipt", archive_url(raw), "Apache-2.0")]
    for name, h in info["inputs"].items():
        data = (run / name).read_bytes()
        if digest(data) != h:
            raise ValueError("Changed replay unit: " + name)
        c["artifacts"].append(
            meta(data, "replay_input", archive_url(data), "Apache-2.0")
        )
        files.append(data)
    r = record(
        "evidence", identity("evidence", "atlas-replay", proof["id"], digest(raw)), c
    )
    write_bundle(
        out,
        [
            (
                r,
                status(
                    "native_atlas",
                    publication="published_contribution",
                    atlas_proof_check="replayed",
                    review="mechanically_checked",
                ),
            )
        ],
        files,
        [],
    )
    return pin(r)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ["source", "run", "receipt", "output"]:
        p.add_argument("--" + k, type=Path, required=True)
    a = p.parse_args()
    print(retain(a.source, a.run, a.receipt, a.output))
