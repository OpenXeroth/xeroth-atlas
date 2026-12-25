import argparse
from datetime import UTC, datetime
from http.client import IncompleteRead
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from . import archive, formalpedia, missions
from .examples import generate
from .records import bundle, canonical, parse


class PublicArchive:
    def __init__(self, url):
        self.url = url.rstrip("/")

    def get(self, key):
        # A full restore makes thousands of requests. One dropped connection must not end it.
        for attempt in range(4):
            try:
                with formalpedia.fetch(self.url + "/" + key) as f:
                    return f.read()
            except (ConnectionError, IncompleteRead, TimeoutError):
                if attempt == 3:
                    raise
                time.sleep(2**attempt)


def main():
    p = argparse.ArgumentParser(prog="python -m atlas")
    subs = p.add_subparsers(dest="action", required=True)
    validate = subs.add_parser("validate")
    validate.add_argument("directory", type=Path)
    migrate = subs.add_parser("migrate-aether")
    migrate.add_argument("--source", type=Path, required=True)
    migrate.add_argument(
        "--manifest", type=Path, default=Path("examples/migration.json")
    )
    migrate.add_argument("--output", type=Path, default=Path(".atlas/migration"))
    migrate.add_argument("--dry-run", action="store_true")
    formalpedia.options(subs.add_parser("import-formalpedia"))
    publish = subs.add_parser("publish")
    publish.add_argument("--manifest", type=Path, required=True)
    publish.add_argument("--target", help="Explicit hosted writer origin")
    publish.add_argument("--credential-file", type=Path)
    restore = subs.add_parser("restore")
    restore.add_argument(
        "--release", help="Publication digest. Defaults to the stable channel."
    )
    restore.add_argument(
        "--library", help="Restore this full Formalpedia metadata snapshot"
    )
    flush = subs.add_parser("flush")
    for cmd in [publish, restore, flush]:
        cmd.add_argument(
            "--store",
            default="local",
            help="local, a local directory, r2, or a public HTTPS archive for restore",
        )
    mission = subs.add_parser("mission-package")
    mission.add_argument("--question", required=True)
    mission.add_argument("--revision", required=True)
    mission.add_argument(
        "--captain", required=True, choices=["contributor", "steward", "existing"]
    )
    watch = subs.add_parser("watch-prove2me")
    watch.add_argument("--registry", type=Path, required=True)
    watch.add_argument("--imports", default=".atlas/imports")
    watch.add_argument("--once", action="store_true", required=True)
    watch.add_argument("--output", type=Path)
    for cmd in [publish, restore, flush, mission]:
        cmd.add_argument(
            "--database", default=".atlas/atlas.sqlite", required=cmd == restore
        )
    replay = subs.add_parser("replay")
    replay.add_argument("--evidence", required=True)
    replay.add_argument("--environment", required=True)
    replay.add_argument("--bundle", default="examples/optics")
    replay.add_argument("--imports", default=".atlas/imports")
    replay.add_argument("--output", default=".atlas/replay")
    replay.add_argument(
        "--select",
        help="JSON mapping of dependency theorem UUIDs to chosen submission UUIDs",
    )
    replay.add_argument(
        "--profile", help="Allocated isolated Linux checker configuration"
    )
    rerun = subs.add_parser("rerun", help="Repeat a proof, a calculation or a comparison of quotations from a copy of the public archive")
    rerun.add_argument("what", choices=["list", "calculation", "proof", "proofs", "quotations"])
    rerun.add_argument("which", nargs="?", help="a record's id, PAPER/RESULT for a proof recorded with a paper, or the arXiv number of a paper for its quotations")
    rerun.add_argument("--copy", required=True, help="the folder that scripts/verify_archive.py wrote")
    rerun.add_argument("--source", help="for quotations: the paper's source as you downloaded it from arXiv")
    rerun.add_argument("--part", default="1/1", help="for proofs: one part of them, such as 2/20")
    rerun.add_argument("--waiting", action="store_true", help="for proofs: only those that one checker alone has accepted so far")
    args = p.parse_args()
    if args.action == "rerun":
        from .rerun import main as run_again

        print(json.dumps(run_again(args), indent=2, ensure_ascii=False))
        return
    if args.action == "publish" and args.target:
        from .remote import publish as hosted_publish

        if not args.credential_file:
            p.error("--target needs --credential-file")
        print(
            json.dumps(
                hosted_publish(args.manifest.parent, args.target, args.credential_file)
            )
        )
        return
    if args.action == "replay":
        from .replay import main as replay_evidence

        print(json.dumps(replay_evidence(args), indent=2))
        return
    if args.action == "validate":
        body, changes = bundle(args.directory)
        print(
            f"{len(changes)} canonical records, {len(body['observations'])} dated observations"
        )
    elif args.action == "import-formalpedia":
        if args.artifacts:
            from .artifacts import retain

            print(json.dumps(retain(args), indent=2))
        else:
            formalpedia.ingest(args)
    elif args.action == "migrate-aether":
        from .selected import convert

        converter = (
            convert
            if json.loads(args.manifest.read_bytes()).get("selection")
            == "correspondence"
            else generate
        )
        with tempfile.TemporaryDirectory() as tmp:
            report = converter(
                args.source, args.manifest, Path(tmp) if args.dry_run else args.output
            )
        print(json.dumps(report, indent=2))
    elif args.action == "mission-package":
        print(
            json.dumps(
                missions.package(
                    archive.database(args.database),
                    args.question,
                    args.revision,
                    args.captain,
                ),
                indent=2,
            )
        )
    elif args.action == "watch-prove2me":
        obs = missions.watch(
            parse(args.registry.read_bytes()),
            args.imports,
            datetime.now(UTC).isoformat(),
        )
        data = canonical({"schema_version": "1.0", "changes": [], "observations": obs})
        if args.output:
            args.output.mkdir(parents=True, exist_ok=True)
            (args.output / "manifest.json").write_bytes(data)
        else:
            print(data.decode())
    else:
        if args.store == "r2":
            store = archive.R2(
                os.environ["ATLAS_R2_BUCKET"], os.environ["ATLAS_R2_ENDPOINT"]
            )
        elif args.action == "restore" and args.store.startswith("https://"):
            store = PublicArchive(args.store)
        else:
            store = archive.Local(
                ".atlas/archive" if args.store == "local" else args.store
            )
        if args.action == "restore":
            if args.library:
                from .library_archive import restore_library

                print(restore_library(store, args.database, args.library))
            else:
                print(archive.restore(store, args.database, args.release))
        else:
            db = archive.database(args.database)
            if args.action == "flush":
                archive.flush(db, store)
            else:
                git = subprocess.run(
                    ["git", "rev-parse", "HEAD"], capture_output=True, text=True
                )
                print(
                    archive.publish(
                        db,
                        store,
                        args.manifest.parent,
                        git.stdout.strip() or "uncommitted-development",
                    )
                )


if __name__ == "__main__":
    main()
