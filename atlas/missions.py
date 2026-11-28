"""A public target is identified by the theorem UUID and full library revision."""

import json
from pathlib import Path
import sqlite3
import zlib
from .formalpedia import check_uuid
from .records import canonical, digest, pin, parse


def closure(db, record):
    seen = {}

    def visit(r):
        key = (r["id"], r["revision"])
        if key in seen:
            return
        seen[key] = r
        for edge in r["content"]["relations"]:
            row = db.execute(
                "SELECT body FROM revisions WHERE id=? AND revision=?",
                (edge["id"], edge["revision"]),
            ).fetchone()
            if not row:
                raise ValueError("Missing research context")
            visit(parse(row[0]))

    visit(record)
    return sorted(seen.values(), key=lambda r: (r["id"], r["revision"]))


def package(db, id, revision, captain):
    row = db.execute(
        "SELECT body FROM revisions WHERE id=? AND revision=?", (id, revision)
    ).fetchone()
    if not row:
        raise ValueError("Unknown question revision")
    question = parse(row[0])
    if question["kind"] != "question":
        raise ValueError("Select a question")
    sources = closure(db, question)
    targets = [
        {"record": pin(r), **r["content"]["formal"]}
        for r in sources
        if r["kind"] == "statement" and "formal" in r["content"]
    ]
    body = dict(
        question=question,
        context=sources,
        related_public_targets=targets,
        captain=captain,
        visibility="private draft pending human review",
        state="steward requested" if captain == "steward" else "prepared",
        milestones=[
            question["content"]["opportunity"]["first_action"],
            question["content"]["opportunity"]["deliverable"],
        ],
        existing_target_scope="Compare the exact hypotheses and conclusion. A theorem that supplies a premise is not a proof of the extension.",
        read_backs=[],
        backlink="https://atlas.xeroth.ai/questions/" + id,
        handoff=[
            "Review the exact pinned question, sources and related targets.",
            "Search Prove2Me in the selected environment for the same proposition and definitions. Link any matching public target.",
            "For new work prepare the formal statement and its read-back with the chosen captain in their own workspace. Atlas stewardship requires an accepting named human.",
            "The human audits, confirms and submits on Prove2Me. Bring the public theorem UUID and environment back to Atlas.",
        ],
    )
    return {**body, "package_sha256": digest(canonical(body))}


def lookup(store, environment, theorem):
    check_uuid(theorem)
    root = Path(store)
    with sqlite3.connect(f"file:{root / 'catalogue.sqlite'}?mode=ro", uri=True) as cat:
        result = cat.execute(
            "SELECT snapshot FROM generations ORDER BY generated DESC LIMIT 1"
        ).fetchone()
    if not result:
        raise ValueError("No completed export")
    snap = result[0]
    with sqlite3.connect(f"file:{root / (snap + '.sqlite')}?mode=ro", uri=True) as db:
        manifest = json.loads(
            db.execute("SELECT value FROM info WHERE key='manifest'").fetchone()[0]
        )
        env = next(
            (e for e in manifest["environments"] if e["mathlib_rev"] == environment),
            None,
        )
        if not env:
            raise ValueError("Unsupported environment")
        item = db.execute(
            "SELECT body FROM items WHERE env=? AND uid=?", (env["dir"], theorem)
        ).fetchone()
        return (
            snap,
            manifest["generated_at"],
            json.loads(zlib.decompress(item[0])) if item else None,
        )


def watch(registry, imports, observed_at):
    observations = []
    for target in registry:
        snap, generated, row = lookup(
            imports, target["environment"], target["theorem_id"]
        )
        observations.append(
            dict(
                target=target["record"],
                observed_at=observed_at,
                source_generated_at=generated,
                last_success_at=observed_at,
                raw_status=row["status"] if row else "Absent from completed export",
                availability="observed" if row else "missing_from_export",
                source="https://github.com/prove2me/formalpedia/tree/" + snap,
                snapshot=snap,
            )
        )
    return observations
