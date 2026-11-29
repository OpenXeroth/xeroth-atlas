"""Backup the private writer to the staging bucket. Verify the selected SQL before upload."""

import argparse
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas.records import digest  # noqa: E402
from native_operator import call  # noqa: E402

TABLES = "publications revisions heads relations aliases observations desk_accounts drafts assessments followers mission_requests watch_attempts stewardship linked_targets draft_versions draft_handoffs".split()


def backup(config):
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
            native_tables = TABLES + (
                ["native_role_decisions"]
                if "native_role_decisions" in snap["data"]
                else []
            )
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
            - {"sqlite_sequence", "native_role_decisions"}
        ):
            raise ValueError("Unexpected table")
        if (
            list(check.execute("pragma foreign_key_check"))
            or check.execute("pragma integrity_check").fetchone()[0] != "ok"
        ):
            raise ValueError("Cannot reconstruct private writer")
        seq = check.execute("SELECT max(seq) FROM publications").fetchone()[0]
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
        return dict(through_publication=seq, backup=name)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--config", required=True)
    config = Path(p.parse_args().config).resolve()
    result = backup(config)
    settings = json.loads(config.read_bytes())
    if settings.get("vars", {}).get("CASE_DB_NAME"):
        from backup_cases import backup_cases

        bucket = next(
            r["bucket_name"]
            for r in settings["r2_buckets"]
            if r["binding"] == "STAGING"
        )
        result["cases"] = backup_cases(config, settings["vars"]["CASE_DB_NAME"], bucket)
    print(json.dumps(result))
