"""Preserve the case writer, including permissions, views and decision triggers."""

import gzip
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def backup_cases(config, database, bucket, destination=None):
    def run(*args):
        cmd = [
            str(ROOT / "site/node_modules/.bin/wrangler"),
            *args,
            "--config",
            str(config),
        ]
        return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout

    def schema():
        query = "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type,name"
        rows = json.loads(
            run("d1", "execute", database, "--remote", "--json", "--command", query)
        )[0]["results"]
        return [
            r
            for r in rows
            if r["tbl_name"] != "__miniflare_do_name"
            and not r["tbl_name"].startswith(("_cf_", "sqlite_", "catalogue_fts_"))
        ]

    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        settings = json.loads(Path(config).read_bytes()).get("vars", {})
        if settings.get("CASE_STATE") == "active":
            from native_operator import call
            from case_snapshot import write_sql

            snapshot = call(config, "cases-backup")
            objects = snapshot["schema"]
            packed = write_sql(snapshot)
            tables = [
                r
                for r in objects
                if r["type"] == "table" and r["name"] != "catalogue_fts"
            ]
            later = [r for r in objects if r["type"] != "table"]
        else:
            objects = schema()
            tables = [
                r
                for r in objects
                if r["type"] == "table" and r["name"] != "catalogue_fts"
            ]
            data = tmp / "rows.sql"
            run(
                "d1",
                "export",
                database,
                "--remote",
                "--no-schema",
                "-y",
                "--output",
                str(data),
                "--table",
                *[r["name"] for r in tables],
            )
            if schema() != objects:
                raise ValueError("Case schema changed during backup")
            later = [r for r in objects if r["type"] != "table"]
            statements = [r["sql"] + ";" for r in objects if r["type"] == "table"]
            statements += [
                data.read_text(),
                "INSERT INTO catalogue_fts(catalogue_fts) VALUES('rebuild');",
            ]
            statements += [r["sql"] + ";" for r in later]
            sql = "\n".join(statements).encode()
            packed = gzip.compress(sql, mtime=0)
        digest = hashlib.sha256(packed).hexdigest()
        key = bucket + "/backups/cases/" + digest + ".sql.gz"
        archive = tmp / "cases.sql.gz"
        archive.write_bytes(packed)

        def verify(data):
            db = sqlite3.connect(":memory:")
            try:
                db.executescript(gzip.decompress(data).decode())
                if (
                    db.execute("pragma integrity_check").fetchone() != ("ok",)
                    or db.execute("pragma foreign_key_check").fetchall()
                ):
                    raise ValueError("Case recovery integrity check failed")
                db.execute(
                    "INSERT INTO catalogue_fts(catalogue_fts,rank) VALUES('integrity-check',1)"
                )
                for r in later:
                    if r["type"] == "view":
                        db.execute(
                            'SELECT * FROM "' + r["name"] + '" LIMIT 1'
                        ).fetchall()
                return {
                    r["name"]: db.execute(
                        'SELECT count(*) FROM "' + r["name"] + '"'
                    ).fetchone()[0]
                    for r in tables
                }
            finally:
                db.close()

        counts = verify(packed)
        run("r2", "object", "put", key, "--remote", "--file", str(archive))
        run("r2", "object", "get", key, "--remote", "--file", str(archive))
        if archive.read_bytes() != packed or verify(archive.read_bytes()) != counts:
            raise ValueError("Restricted case backup read-back differs")
        if destination is not None:
            (destination / "cases.sql.gz").write_bytes(packed)
        return dict(
            backup=key,
            rows=counts,
            views=sum(r["type"] == "view" for r in later),
            triggers=sum(r["type"] == "trigger" for r in later),
        )
