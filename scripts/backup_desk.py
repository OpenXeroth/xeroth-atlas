"""Backup the private writer to the staging bucket. Verify the selected SQL before upload."""

import argparse
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import os
import re
import zipfile
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.records import digest  # noqa: E402
from native_operator import call  # noqa: E402

TABLES = "publications revisions heads relations aliases observations desk_accounts drafts assessments followers mission_requests watch_attempts stewardship linked_targets draft_versions draft_handoffs".split()


def backup(config, destination=None):
    config = Path(config).resolve()
    bindings = json.loads(config.read_bytes())["r2_buckets"]
    private = next(x["bucket_name"] for x in bindings if x["binding"] == "STAGING")
    if private == next(x["bucket_name"] for x in bindings if x["binding"] == "ARCHIVE"):
        raise ValueError("The staging bucket must be private and separate")
    wr = str(ROOT / "site/node_modules/.bin/wrangler")
    with tempfile.TemporaryDirectory() as temp:
        sql = Path(temp) / "writer.sql"
        if (
            json.loads(config.read_bytes()).get("vars", {}).get("NATIVE_STATE")
            == "active"
        ):
            snap = call(config, "backup")
            native_tables = TABLES + [
                t
                for t in ("native_role_decisions", "mission_crew", "referee_identity", "referee_assignments", "referee_qualifications", "senior_reviews", "reviewer_fields", "contribution_certificates")
                if t in snap["data"]
            ]
            if set(snap["data"]) != set(native_tables):
                raise ValueError("Unexpected native writer tables")
            copy = sqlite3.connect(":memory:")
            for item in snap["schema"]:
                if item["type"] == "table":
                    copy.execute(item["sql"])
            for table in native_tables:
                for row in snap["data"][table]:
                    cols = list(row)
                    copy.execute(
                        "INSERT INTO "
                        + table
                        + " ("
                        + ",".join(cols)
                        + ") VALUES ("
                        + ",".join("?" for _ in cols)
                        + ")",
                        list(row.values()),
                    )
            for item in snap["schema"]:
                if item["type"] != "table":
                    copy.execute(item["sql"])
            sql.write_text("\n".join(copy.iterdump()))
            copy.close()
        else:
            subprocess.run(
                [
                    wr,
                    "d1",
                    "export",
                    "DB",
                    "--config",
                    str(config),
                    "--remote",
                    "--output",
                    str(sql),
                    "--table",
                    *TABLES,
                ],
                capture_output=True,
                check=True,
            )
        data = sql.read_bytes()
        check = sqlite3.connect(":memory:")
        check.executescript(data.decode())
        if (
            {
                r[0]
                for r in check.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                )
            }
            - set(TABLES)
            - {"sqlite_sequence", "native_role_decisions", "mission_crew", "referee_identity", "referee_assignments", "referee_qualifications", "senior_reviews", "reviewer_fields", "contribution_certificates"}
        ):
            raise ValueError("Unexpected table")
        if (
            list(check.execute("pragma foreign_key_check"))
            or check.execute("pragma integrity_check").fetchone()[0] != "ok"
        ):
            raise ValueError("Cannot reconstruct private writer")
        seq = check.execute("SELECT max(seq) FROM publications").fetchone()[0]
        if destination is not None:
            rows = check.execute(
                "SELECT owner,proposal FROM drafts UNION ALL SELECT d.owner,v.proposal FROM draft_versions v JOIN drafts d ON v.draft=d.id"
            )
            for owner, proposal in rows:
                for artifact in json.loads(proposal).get("artifacts", []):
                    h = artifact["sha256"]
                    if not re.fullmatch(r"[a-f0-9]{64}", h) or not re.fullmatch(
                        r"[A-Za-z0-9_-]+", owner
                    ):
                        raise ValueError("Invalid private evidence locator")
                    target = destination / "objects" / h
                    if target.exists():
                        continue
                    target.parent.mkdir(exist_ok=True)
                    subprocess.run(
                        [
                            wr,
                            "r2",
                            "object",
                            "get",
                            private + "/drafts/" + owner + "/" + h,
                            "--remote",
                            "--config",
                            str(config),
                            "--file",
                            str(target),
                        ],
                        capture_output=True,
                        check=True,
                    )
                    if digest(target.read_bytes()) != h:
                        raise ValueError("Private evidence digest differs")
        check.close()
        file = Path(temp) / "writer.sql.gz"
        file.write_bytes(gzip.compress(data, mtime=0))
        name = (
            datetime.now(timezone.utc).strftime("%Y-%m-%d")
            + "/"
            + digest(file.read_bytes())
            + ".sql.gz"
        )
        key = private + "/backups/writer/" + name
        subprocess.run(
            [
                wr,
                "r2",
                "object",
                "put",
                key,
                "--remote",
                "--config",
                str(config),
                "--file",
                str(file),
            ],
            capture_output=True,
            check=True,
        )
        verify = Path(temp) / "download.gz"
        subprocess.run(
            [
                wr,
                "r2",
                "object",
                "get",
                key,
                "--remote",
                "--config",
                str(config),
                "--file",
                str(verify),
            ],
            capture_output=True,
            check=True,
        )
        if gzip.decompress(verify.read_bytes()) != data:
            raise ValueError("Private backup read-back differs")
        if destination is not None:
            (destination / "writer.sql.gz").write_bytes(verify.read_bytes())
        return dict(through_publication=seq, backup=name)


def run(config, directory):
    settings = json.loads(config.read_bytes())
    with tempfile.TemporaryDirectory() as tmp:
        staging = Path(tmp) if directory else None
        result = backup(config, staging)
        case_vars = settings.get("vars", {})
        if case_vars.get("CASE_STATE") == "active" or case_vars.get("CASE_DB_NAME"):
            from backup_cases import backup_cases

            bucket = next(
                r["bucket_name"]
                for r in settings["r2_buckets"]
                if r["binding"] == "STAGING"
            )
            result["cases"] = backup_cases(
                config, case_vars.get("CASE_DB_NAME"), bucket, staging
            )
        if directory:
            directory.mkdir(parents=True, exist_ok=True, mode=0o700)
            if directory.stat().st_mode & 0o077:
                raise ValueError("Independent recovery directory must be private")
            with tempfile.NamedTemporaryFile(dir=directory) as out:
                with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as z:
                    for f in staging.rglob("*"):
                        if f.is_file():
                            z.write(f, f.relative_to(staging))
                out.flush()
                os.fsync(out.fileno())
                with zipfile.ZipFile(out) as z:
                    if z.testzip() is not None:
                        raise ValueError("Local recovery copy differs")
                # The temporary file owns its pathname until context exit. A link permits atomic replacement.
                ready = Path(out.name + ".verified")
                os.link(out.name, ready)
                try:
                    os.replace(ready, directory / "desk-recovery.zip")
                finally:
                    ready.unlink(missing_ok=True)
            result["independent_copy"] = str(directory / "desk-recovery.zip")
        return result


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--config", required=True)
    p.add_argument("--independent-directory", type=Path)
    args = p.parse_args()
    print(json.dumps(run(Path(args.config).resolve(), args.independent_directory)))
