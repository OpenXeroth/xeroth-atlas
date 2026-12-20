"""Install the two reviewed examples into a fresh Worker database and its archive binding."""

import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import json

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas import archive  # noqa: E402


def run(args):
    return subprocess.run(
        args, cwd=ROOT / "site", capture_output=True, text=True, check=True
    ).stdout


def literal(v):
    if v is None:
        return "NULL"
    if type(v) is int:
        return str(v)
    return "'" + v.replace("'", "''") + "'"


def insert(table, values):
    return f"INSERT INTO {table} VALUES(" + ",".join(literal(v) for v in values) + ");"


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--config", default=str(ROOT / "site/wrangler.json"))
    dest = p.add_mutually_exclusive_group()
    dest.add_argument("--remote", action="store_true")
    dest.add_argument("--persist-to", type=Path, help="Fresh local Wrangler state directory")
    p.add_argument("--software", default=None)
    p.add_argument("--wrangler", default=str(ROOT / "site/node_modules/.bin/wrangler"))
    args = p.parse_args()
    cfg = json.loads(Path(args.config).read_text())
    bucket = next(
        b["bucket_name"] for b in cfg["r2_buckets"] if b["binding"] == "ARCHIVE"
    )
    cmd = [args.wrangler, "--config", args.config]
    mode = "--remote" if args.remote else "--local"
    if args.persist_to:
        cmd += ["--persist-to", str(args.persist_to.resolve())]
    repo = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True
    )
    software = args.software or repo.stdout.strip() or "uncommitted-development"
    schemas = ["public", "desk", "library"]
    if cfg.get("vars", {}).get("FINANCE_NETWORK") == "base-sepolia":
        schemas.append("finance")
    for schema in schemas:
        run(
            cmd
            + [
                "d1",
                "execute",
                "DB",
                mode,
                "--file",
                str(ROOT / f"migrations/{schema}.sql"),
                "--yes",
            ]
        )
    result = json.loads(
        run(
            cmd
            + [
                "d1",
                "execute",
                "DB",
                mode,
                "--command",
                "SELECT COUNT(*) AS count FROM publications",
                "--json",
            ]
        )
    )
    if result[0]["results"][0]["count"]:
        sys.exit("Database already has public work; seed refused.")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        db = archive.database(work / "db")
        store = archive.Local(work / "archive")
        for directory in ["optics", "formalpedia"]:
            archive.publish(db, store, ROOT / "examples" / directory, software)
        # All staged bytes precede the committed heads. The Worker archives the events.
        for path in sorted(store.root.rglob("*")):
            if not path.is_file():
                continue
            key = path.relative_to(store.root).as_posix()
            if not key.startswith(("records/", "objects/")):
                continue
            run(
                cmd
                + [
                    "r2",
                    "object",
                    "put",
                    bucket + "/" + key,
                    mode,
                    "--file",
                    str(path),
                    "--content-type",
                    "application/json" if key.startswith("records/") else "text/plain",
                ]
            )
        statements = []
        for pub in db.execute("SELECT * FROM publications ORDER BY seq"):
            seq = pub["seq"]
            statements.append(
                insert("publications", [seq, pub["id"], pub["payload"], 0])
            )
            for r in db.execute("SELECT * FROM revisions WHERE seq=?", (seq,)):
                statements.append(insert("revisions", list(r)))
                statements.append(insert("heads", [r["id"], r["revision"]]))
            for r in db.execute(
                "SELECT e.* FROM relations e JOIN revisions r USING(id,revision) WHERE r.seq=?",
                (seq,),
            ):
                statements.append(insert("relations", list(r)))
            for row in db.execute("SELECT * FROM observations WHERE seq=?", (seq,)):
                statements.append(insert("observations", list(row)))
        for row in db.execute("SELECT * FROM aliases"):
            statements.append(insert("aliases", list(row)))
        file = work / "seed.sql"
        file.write_text("\n".join(statements))
        run(cmd + ["d1", "execute", "DB", mode, "--file", str(file), "--yes"])
    print(
        "Records installed; archive delivery is pending until the Worker flushes its outbox."
    )


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.stderr + "\n" + error.stdout)
