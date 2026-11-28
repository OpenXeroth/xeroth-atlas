"""Check the public source, publish a full portable generation and then advance discovery."""

import argparse
from datetime import datetime, timezone
import fcntl
import gzip
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from atlas import formalpedia, library_archive  # noqa: E402
from atlas.records import canonical, digest  # noqa: E402


def delta(old, new, out):
    """Compare only completed inputs. Include additions, changes and absence from this export."""
    db = sqlite3.connect(f"file:{new}?mode=ro", uri=True)
    db.execute("ATTACH DATABASE ? AS prior", (f"file:{old}?mode=ro",))
    counts = {}
    with open(out, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as f:
        for kind, query in [
            (
                "added",
                "SELECT n.atlas_id,NULL,n.body FROM main.items n LEFT JOIN prior.items o USING(atlas_id) WHERE o.n IS NULL",
            ),
            (
                "changed",
                "SELECT n.atlas_id,o.body,n.body FROM main.items n JOIN prior.items o USING(atlas_id) WHERE n.body<>o.body",
            ),
            (
                "absent_from_export",
                "SELECT o.atlas_id,o.body,NULL FROM prior.items o LEFT JOIN main.items n USING(atlas_id) WHERE n.n IS NULL",
            ),
        ]:
            count = 0
            import zlib

            for ident, before, after in db.execute(query + " ORDER BY 1"):

                def row_hash(blob):
                    return (
                        digest(canonical(json.loads(zlib.decompress(blob))))
                        if blob
                        else None
                    )

                past, present = row_hash(before), row_hash(after)
                if past == present:
                    continue
                f.write(
                    canonical(
                        dict(id=ident, change=kind, previous=past, current=present)
                    )
                    + b"\n"
                )
                count += 1
            counts[kind] = count
    db.close()
    return counts


def sync(config, store):
    config = Path(config).resolve()
    store = Path(store).resolve()
    store.mkdir(parents=True, exist_ok=True)
    command = [str(ROOT / "site/node_modules/.bin/wrangler"), "--config", str(config)]

    def wr(*args):
        r = subprocess.run(
            command + list(args), cwd=ROOT, check=True, capture_output=True, text=True
        )
        return r.stdout

    with (store / ".sync.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with formalpedia.fetch(formalpedia.REPO + "/commits/HEAD") as response:
            snap = json.load(response)["sha"]
        if not formalpedia.HEX.fullmatch(snap):
            raise ValueError("Invalid upstream commit")

        def select(statement):
            return json.loads(
                wr("d1", "execute", "DB", "--remote", "--command", statement, "--json")
            )[0]["results"]

        routes = select(
            "SELECT snapshot,slot FROM library_locations ORDER BY generated DESC LIMIT 1"
        )
        if not routes:
            routes = select("SELECT snapshot,'DB' AS slot FROM library_current")
        old = routes[0]["snapshot"] if routes else None
        old_slot = routes[0]["slot"] if routes else "DB"
        slot = "CATALOGUE_B" if old_slot == "CATALOGUE_A" else "CATALOGUE_A"
        if old == snap:
            return dict(state="current", snapshot=snap)
        args = argparse.Namespace(
            snapshot=snap,
            store=store,
            environment=None,
            one_shard=False,
            shard_cache=store / "shards",
        )
        formalpedia.ingest(args)
        archive = library_archive.export(store, snap, config)
        bucket = next(
            v["bucket_name"]
            for v in json.loads(config.read_bytes())["r2_buckets"]
            if v["binding"] == "ARCHIVE"
        )
        prefix = f"{bucket}/imports/formalpedia/{snap}/"
        if old:
            if not formalpedia.HEX.fullmatch(old):
                raise ValueError("Invalid predecessor")
            previous = store / (old + ".sqlite")
            if not previous.exists():
                from atlas.__main__ import PublicArchive

                library_archive.restore_library(
                    PublicArchive("https://archive.atlas.xeroth.ai"), previous, old
                )
            with tempfile.TemporaryDirectory(dir=store) as tmp:
                f = Path(tmp) / "delta.jsonl.gz"
                counts = delta(previous, store / (snap + ".sqlite"), f)
                import hashlib

                with f.open("rb") as data:
                    h = hashlib.file_digest(data, "sha256").hexdigest()
                name = "changes-" + old + "-" + h + ".jsonl.gz"
                wr(
                    "r2",
                    "object",
                    "put",
                    prefix + name,
                    "--file",
                    str(f),
                    "--content-type",
                    "application/gzip",
                    "--remote",
                )
                m = Path(tmp) / "changes.json"
                m.write_bytes(
                    canonical(
                        dict(
                            previous=old,
                            snapshot=snap,
                            path=name,
                            sha256=h,
                            counts=counts,
                        )
                    )
                )
                wr(
                    "r2",
                    "object",
                    "put",
                    prefix + "changes.json",
                    "--file",
                    str(m),
                    "--content-type",
                    "application/json",
                    "--remote",
                )
        subprocess.run(
            [
                sys.executable,
                str(ROOT / "scripts/install_library.py"),
                "--config",
                str(config),
                "--binding",
                slot,
                "--store",
                str(store),
                "--snapshot",
                snap,
                "--remote",
            ],
            check=True,
            cwd=ROOT,
        )
        generated = archive["source_manifest"]["generated_at"]
        datetime.fromisoformat(generated.replace("Z", "+00:00"))
        stmt = (
            "INSERT OR IGNORE INTO library_locations VALUES('"
            + snap
            + "','"
            + generated.replace("'", "''")
            + "','"
            + slot
            + "')"
        )
        from install_library import lit

        with tempfile.NamedTemporaryFile(mode="w", suffix=".sql") as f:
            f.write(
                "INSERT OR IGNORE INTO library_runs VALUES("
                + ",".join(
                    map(
                        lit,
                        [
                            snap,
                            generated,
                            json.dumps(archive["source_manifest"]),
                            "complete metadata",
                        ],
                    )
                )
                + ");\n"
                + stmt
                + ";"
            )
            f.flush()
            wr("d1", "execute", "DB", "--remote", "--file", f.name, "--yes")
        return dict(
            state="published",
            snapshot=snap,
            catalogue_sha256=archive["catalogue_sha256"],
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--config", required=True)
    p.add_argument("--store", default=".atlas/imports")
    args = p.parse_args()
    print(
        json.dumps(
            {
                **sync(args.config, args.store),
                "checked_at": datetime.now(timezone.utc).isoformat(),
            }
        ),
        flush=True,
    )
