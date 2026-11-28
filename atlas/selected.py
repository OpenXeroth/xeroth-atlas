"""Convert an explicitly selected Aether correspondence note and its exact public target."""

import json
from pathlib import Path
import subprocess
from .examples import citation, content, formal_records
from .formalpedia import identity
from .records import digest, link, pin, record, status, write_bundle


def convert(source, manifest, out):
    cfg = json.loads(Path(manifest).read_bytes())
    prefix = "aether2/records/" + cfg["paper_directory"] + "/"
    path = prefix + cfg["result_path"]
    raw = subprocess.check_output(
        ["git", "-C", str(source), "show", cfg["aether_commit"] + ":" + path]
    )
    if digest(raw) != cfg["result_sha256"]:
        raise ValueError("Historical result differs")
    fields = dict(
        line.split(": ", 1) for line in raw.decode().splitlines() if ": " in line
    )
    item = json.loads((Path(manifest).parent / cfg["export_row"]).read_bytes())
    if (
        fields["paper"] != cfg["paper_version"]
        or fields["theorem"] != item["theorem_name"]
        or item["id"] != cfg["theorem_id"]
        or item["env"] != cfg["environment"]["dir"]
    ):
        raise ValueError("Ambiguous theorem mapping")
    changes, files = formal_records(
        item, cfg["environment"], cfg["snapshot"], cfg["field"], True
    )
    statement = changes[0][0]
    selected = next(
        r
        for r, _ in changes[1:]
        if r["content"]["submission"]["id"] == cfg["submission_id"]
    )
    if selected["content"]["outcome"] != "ACCEPTED":
        raise ValueError("Unconfirmed selected proof")
    c = content(
        "migrated_aether",
        cfg["aether_commit"],
        path,
        fields["title"],
        fields["note"],
        cfg["field"],
        "CC-BY-4.0",
    )
    c.update(
        scope=fields["correspondence"],
        limits=cfg["limits"],
        sources=[
            citation(
                "https://arxiv.org/abs/" + fields["paper"],
                fields["paper"],
                fields["source"],
                fields["correspondence"],
            )
        ],
        relations=[
            link(statement, "interprets", "scope of the Aether correspondence note"),
            link(selected, "requires", "selected returned proof"),
        ],
        legacy_aliases=["/papers/" + fields["paper"] + "/results/" + fields["id"]],
    )
    interpretation = record(
        "interpretation", identity("interpretation", "aether", path), c
    )
    changes.append(
        (interpretation, status("migrated_aether", source_correspondence="qualified"))
    )
    observations = [
        dict(
            target=pin(statement),
            observed_at=cfg["observed_at"],
            last_success_at=cfg["observed_at"],
            source_generated_at=cfg["source_generated_at"],
            raw_status=item["status"],
            availability="observed",
            source=item["url"],
            snapshot=cfg["snapshot"],
        )
    ]
    write_bundle(out, changes, files, observations)
    return dict(
        input_commit=cfg["aether_commit"],
        inputs={path: digest(raw)},
        outputs=[pin(r) for r, _ in changes],
        unresolved=[
            "Original human review independence is unknown. Atlas has not replayed this proof."
        ],
        excluded=[
            "Owner-scoped proposal identifiers, measurements, paper text and unrelated claims."
        ],
    )
