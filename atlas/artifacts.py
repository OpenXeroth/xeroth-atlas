"""Retain formal source by its exact upstream path, purpose, target and digest."""

import json
from pathlib import Path
import sqlite3
import tarfile
import zlib
from .archive import Local, objectkey
from .formalpedia import RAW, HEX, fetch
from .records import digest, verify_artifact


def retain(args):
    snapshot = args.snapshot
    if not HEX.fullmatch(snapshot):
        raise ValueError("Pin a full commit")
    root = Path(args.store)
    with sqlite3.connect(f"file:{root / 'catalogue.sqlite'}?mode=ro", uri=True) as cat:
        if not cat.execute(
            "SELECT 1 FROM generations WHERE snapshot=?", (snapshot,)
        ).fetchone():
            raise ValueError("Artifact retention needs a complete metadata generation")
    src = sqlite3.connect(f"file:{root / (snapshot + '.sqlite')}?mode=ro", uri=True)
    dst = sqlite3.connect(root / (snapshot + "-artifacts.sqlite"))
    src.execute("pragma mmap_size=536870912")
    dst.execute("pragma cache_size=-65536")
    dst.executescript("""
    CREATE TABLE IF NOT EXISTS paths(path TEXT PRIMARY KEY,url TEXT,purpose TEXT,expected TEXT);
    CREATE TABLE IF NOT EXISTS receipts(path TEXT PRIMARY KEY,sha TEXT,bytes INTEGER,status TEXT,reason TEXT);
    CREATE TABLE IF NOT EXISTS inventory(env TEXT PRIMARY KEY);
    """)
    envs = (
        [args.environment]
        if args.environment
        else [r[0] for r in src.execute("SELECT DISTINCT env FROM items")]
    )
    for env in envs:
        if dst.execute("SELECT 1 FROM inventory WHERE env=?", (env,)).fetchone():
            continue
        with dst:
            for kind, body in src.execute(
                "SELECT kind,body FROM items NOT INDEXED WHERE env=? ORDER BY n", (env,)
            ):
                row = json.loads(zlib.decompress(body))
                dst.execute(
                    "INSERT OR IGNORE INTO paths VALUES(?,?,?,NULL)",
                    (
                        row["statement_path"],
                        row["url"],
                        "definition" if kind == "definition" else "formal_statement",
                    ),
                )
                for sol in row["solutions"]:
                    dst.execute(
                        "INSERT OR IGNORE INTO paths VALUES(?,?,?,?)",
                        (sol["path"], sol["url"], "proof", sol.get("exported_sha256",sol["sha256"])),
                    )
            dst.execute("INSERT INTO inventory VALUES(?)", (env,))
    from .formal_packs import Packs

    packs = Packs(args.packs, dst) if getattr(args, "packs", None) else None
    store = None if packs else Local(args.archive)

    def save(path, source, size):
        row = dst.execute(
            "SELECT url,purpose,expected FROM paths WHERE path=?", (path,)
        ).fetchone()
        if (
            not row
            or dst.execute(
                "SELECT 1 FROM receipts WHERE path=? AND status IN ('retained','external','packed','withheld')",
                (path,),
            ).fetchone()
        ):
            return
        url, purpose, expected = row
        if size > 2 * 1024**2:
            with dst:
                dst.execute(
                    "INSERT OR REPLACE INTO receipts VALUES(?,NULL,?,'external','Exceeds bounded formal file size')",
                    (path, size),
                )
            return
        data = source.read(2 * 1024**2 + 1)
        head, _, body = data.partition(b"\n\n")
        if url.encode() not in head:
            raise ValueError("Public identity mismatch: " + path)
        if expected and digest(body) != expected:
            raise ValueError("Verified solution differs: " + path)
        h = digest(data)
        verify_artifact({"bytes": len(data), "sha256": h, "purpose": purpose}, data)
        if packs:
            packs.put(path, data, h, purpose, url, expected)
            return
        store.put(objectkey(h), data)
        with dst:
            dst.execute(
                "INSERT OR REPLACE INTO receipts VALUES(?,?,?,'retained',?)",
                (
                    path,
                    h,
                    len(data),
                    "Verified upstream solution body"
                    if expected
                    else "Atlas digest of pinned file",
                ),
            )

    def process(path, source, size):
        try:
            save(path, source, size)
        except (ValueError, UnicodeError) as exc:
            with dst:
                dst.execute(
                    "INSERT OR REPLACE INTO receipts VALUES(?,NULL,?,'withheld',?)",
                    (path, size, str(exc)[:300]),
                )

    if args.limit:
        for env in envs:
            query = "SELECT p.path FROM paths p LEFT JOIN receipts r USING(path) WHERE r.path IS NULL AND p.path LIKE ? ORDER BY p.path LIMIT ?"
            for (path,) in dst.execute(
                query, ("envs/" + env + "/%", args.limit)
            ).fetchall():
                with fetch(RAW + "/" + snapshot + "/" + path) as source:
                    process(path, source, int(source.headers.get("Content-Length", 0)))
    else:
        with (
            fetch(
                "https://codeload.github.com/prove2me/formalpedia/tar.gz/" + snapshot
            ) as response,
            tarfile.open(fileobj=response, mode="r|gz") as tar,
        ):
            for f in tar:
                tar.members.clear()
                prefix = "formalpedia-" + snapshot + "/"
                if (
                    f.isfile()
                    and f.name.startswith(prefix)
                    and f.name.endswith(".lean")
                ):
                    # Never extract archive paths onto disk; only known eligible manifest paths can enter the store.
                    path = f.name[len(prefix) :]
                    if not args.environment or path.startswith(
                        "envs/" + args.environment + "/"
                    ):
                        process(path, tar.extractfile(f), f.size)
    if packs:
        packs.flush()
    result = dict(dst.execute("SELECT status,count(*) FROM receipts GROUP BY status"))
    total = dst.execute("SELECT count(*) FROM paths").fetchone()[0]
    result.update(eligible=total, pending=total - sum(result.values()))
    src.close()
    dst.close()
    return result
