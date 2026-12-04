"""Import the public export by pinned Git trees. A shard commits together with its cursor."""

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import time
import uuid
from urllib.parse import quote
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import zlib

REPO = "https://api.github.com/repos/prove2me/formalpedia"
RAW = "https://raw.githubusercontent.com/prove2me/formalpedia"
HEX = re.compile("[0-9a-f]{40}")
SHARD = re.compile(r"(index|graph)-(\d{3,})\.jsonl")
NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "https://atlas.xeroth.ai/records")


def identity(kind, *parts):
    key = json.dumps(parts, ensure_ascii=False, separators=(",", ":"))
    return f"urn:xeroth-atlas:{kind}:{uuid.uuid5(NAMESPACE, key)}"


def fetch(url):
    for attempt in range(4):
        try:
            return urlopen(
                Request(url, headers={"User-Agent": "xeroth-atlas-import"}), timeout=60
            )
        except (HTTPError, URLError, TimeoutError) as e:
            if isinstance(e, HTTPError) and e.code not in (429, 500, 502, 503, 504):
                raise
            if attempt == 3:
                raise
            time.sleep(2**attempt + os.urandom(1)[0] / 256)


def tree(sha):
    with fetch(f"{REPO}/git/trees/{sha}") as response:
        obj = json.load(response)
    if obj["truncated"]:
        raise ValueError("Incomplete Git tree")
    return {row["path"]: row for row in obj["tree"]}


def stream_blob(snapshot, path, meta, cache=None):
    """Reuse an immutable verified shard and always authenticate its decoded bytes."""
    cached = Path(cache) / (meta["sha"] + ".gz") if cache else None
    hit = cached and cached.is_file()
    with tempfile.TemporaryFile() as f:
        h = hashlib.sha1(f"blob {meta['size']}\0".encode(), usedforsecurity=False)
        source = (
            gzip.open(cached, "rb") if hit else fetch(f"{RAW}/{snapshot}/{quote(path)}")
        )
        with source:
            while block := source.read(131072):
                h.update(block)
                f.write(block)
                if f.tell() > meta["size"]:
                    raise ValueError("Oversize upstream blob: " + path)
        if f.tell() != meta["size"] or h.hexdigest() != meta["sha"]:
            raise ValueError("Git blob digest mismatch: " + path)
        f.seek(0)
        if cached and not hit:
            import shutil

            cached.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=cached.parent) as temp:
                with gzip.GzipFile(
                    fileobj=temp, mode="wb", compresslevel=1, mtime=0
                ) as out:
                    shutil.copyfileobj(f, out)
                temp.flush()
                try:
                    os.link(temp.name, cached)
                except FileExistsError:
                    pass
            f.seek(0)
        yield f


DDL = """
CREATE TABLE IF NOT EXISTS items(n INTEGER PRIMARY KEY, env TEXT, uid TEXT, name TEXT,
 kind TEXT, atlas_id TEXT UNIQUE, title TEXT, body BLOB, UNIQUE(env,name), UNIQUE(env,uid));
CREATE TABLE IF NOT EXISTS solutions(sid TEXT, item INTEGER REFERENCES items, digest TEXT,
 atlas_id TEXT UNIQUE, PRIMARY KEY(item,sid));
CREATE TABLE IF NOT EXISTS edges(parent INTEGER, child INTEGER, via TEXT, PRIMARY KEY(parent,child));
CREATE INDEX IF NOT EXISTS reverse_edges ON edges(child,parent);
CREATE TABLE IF NOT EXISTS shards(env TEXT, path TEXT, sha TEXT, count INTEGER, PRIMARY KEY(env,path));
CREATE TABLE IF NOT EXISTS info(key TEXT PRIMARY KEY, value TEXT);
"""


def check_uuid(value):
    if str(uuid.UUID(value)) != value:
        raise ValueError("Noncanonical UUID")
    return value


def formal_path(path, env, group, uid):
    shard = f"hex_{uid[:2]}/hex_{uid[2:4]}/"
    if (
        not re.fullmatch(
            r"envs/" + re.escape(env) + "/" + group + "/(?:" + shard + r")?[^/\\\x00]+\.lean", path
        )
        or ".." in path
    ):
        raise ValueError("Invalid formal artifact path")
    return path


def add_item(db, row, env):
    tag, rev = env["dir"], env["mathlib_rev"]
    uid = check_uuid(row["id"])
    if row["env"] != tag or row["url"] != "https://prove2.me/theorems/" + uid:
        raise ValueError("Public target or environment mismatch")
    kind = "definition" if row["status"] == "Definition" else "statement"
    formal_path(
        row["statement_path"],
        tag,
        "Definitions" if kind == "definition" else "Theorems",
        uid,
    )
    allowed = (
        "id",
        "theorem_name",
        "title",
        "module",
        "status",
        "env",
        "author",
        "source",
        "created_at",
        "url",
        "statement_path",
        "lean_lines",
    )
    public = {key: row[key] for key in allowed}
    public["solutions"] = []
    for sol in row["solutions"]:
        check_uuid(sol["id"])
        formal_path(sol["path"], tag, "Solutions", uid)
        if (
            not re.fullmatch("[0-9a-f]{64}", sol["sha256"])
            or not re.fullmatch("[0-9a-f]{64}", sol.get("exported_sha256", sol["sha256"]))
            or sol["url"] != "https://prove2.me/submissions/" + sol["id"]
        ):
            raise ValueError("Invalid proof identity")
        public["solutions"].append(
            {
                k: sol[k]
                for k in (
                    "id",
                    "path",
                    "status",
                    "proof_type",
                    "author",
                    "created_at",
                    "url",
                    "sha256",
                )
            }
        )
        if "exported_sha256" in sol:
            public["solutions"][-1]["exported_sha256"] = sol["exported_sha256"]
    atlas_id = identity(kind, "prove2me", rev, uid)
    data = zlib.compress(
        json.dumps(public, ensure_ascii=False, separators=(",", ":")).encode(), 1
    )
    item = db.execute(
        "INSERT INTO items(env,uid,name,kind,atlas_id,title,body) VALUES(?,?,?,?,?,?,?)",
        (tag, uid, row["theorem_name"], kind, atlas_id, row["title"], data),
    ).lastrowid
    for sol in public["solutions"]:
        sid, digest = sol["id"], sol["sha256"]
        db.execute(
            "INSERT INTO solutions VALUES(?,?,?,?)",
            (
                sid,
                item,
                digest,
                identity("evidence", "prove2me", rev, uid, sid, digest),
            ),
        )


def add_edge(db, row, env):
    via = row["via"]
    if not via or set(via) - {"statement", "solution"}:
        raise ValueError("Unknown import role")
    result = db.execute(
        """INSERT INTO edges SELECT p.n,c.n,? FROM items p JOIN items c
      ON c.env=p.env WHERE p.env=? AND p.name=? AND c.name=?""",
        (",".join(sorted(via)), env["dir"], row["parent"], row["child"]),
    )
    if result.rowcount != 1:
        raise ValueError("Unresolved export edge " + str(row))


def ingest(args):
    snap = args.snapshot
    if not HEX.fullmatch(snap):
        raise ValueError("Pin a full Git commit")
    root = Path(args.store)
    root.mkdir(parents=True, exist_ok=True)
    catalogue = root / "catalogue.sqlite"
    db = sqlite3.connect(root / (snap + ".sqlite"), timeout=60)
    db.execute("pragma foreign_keys=on")
    db.execute("pragma cache_size=-65536")
    db.execute("pragma mmap_size=268435456")
    db.executescript(DDL)
    top = tree(snap)
    for f in stream_blob(snap, "MANIFEST.json", top["MANIFEST.json"]):
        manifest = json.load(f)
    if manifest["license"] != "Apache-2.0" or not manifest["licensing"]["apache_only"]:
        raise ValueError("Export requires a new licence review")
    env_tree = tree(top["envs"]["sha"])
    if set(env_tree) != {e["dir"] for e in manifest["environments"]}:
        raise ValueError("Environment list mismatch")
    db.execute(
        "INSERT OR IGNORE INTO info VALUES('manifest',?)", (json.dumps(manifest),)
    )
    db.commit()
    if args.environment and args.environment not in env_tree:
        raise ValueError("Unknown environment")
    for env in manifest["environments"]:
        tag = env["dir"]
        if args.environment and tag != args.environment:
            continue
        if not HEX.fullmatch(env["mathlib_rev"]) or not env["mathlib_rev"].startswith(
            tag
        ):
            raise ValueError("Environment revision mismatch")
        entries = tree(env_tree[tag]["sha"])
        for group, handler in (("index", add_item), ("graph", add_edge)):
            shards = sorted(
                (k, v) for k, v in entries.items() if k.startswith(group + "-")
            )
            for ordinal, (name, meta) in enumerate(shards):
                if name != f"{group}-{ordinal:03d}.jsonl":
                    raise ValueError("Shard sequence gap")
                done = db.execute(
                    "SELECT sha FROM shards WHERE env=? AND path=?", (tag, name)
                ).fetchone()
                if done and done[0] == meta["sha"]:
                    continue
                for f in stream_blob(
                    snap, f"envs/{tag}/{name}", meta, getattr(args, "shard_cache", None)
                ):
                    with db:
                        count = 0
                        for line in f:
                            if len(line) > 4 * 1024 * 1024:
                                raise ValueError("Oversize index row")
                            handler(db, json.loads(line), env)
                            count += 1
                        db.execute(
                            "INSERT INTO shards VALUES(?,?,?,?)",
                            (tag, name, meta["sha"], count),
                        )
                print(tag, name, count, flush=True)
                if args.one_shard:
                    return
        counts = {
            "theorems": db.execute(
                "SELECT count(*) FROM items NOT INDEXED WHERE env=? AND kind='statement'",
                (tag,),
            ).fetchone()[0],
            "definitions": db.execute(
                "SELECT count(*) FROM items NOT INDEXED WHERE env=? AND kind='definition'",
                (tag,),
            ).fetchone()[0],
            "solutions": db.execute(
                "SELECT count(*) FROM solutions s WHERE s.item IN (SELECT n FROM items NOT INDEXED WHERE env=?)",
                (tag,),
            ).fetchone()[0],
            "edges": db.execute(
                "SELECT count(*) FROM edges e WHERE e.parent IN (SELECT n FROM items NOT INDEXED WHERE env=?)",
                (tag,),
            ).fetchone()[0],
        }
        if any(env[k] != v for k, v in counts.items()):
            raise ValueError(f"{tag} count mismatch: {counts}")
        print(tag, counts, flush=True)
    if args.environment:
        return
    # Switch only to a fully reconciled generation, and never to an older snapshot on retry.
    with sqlite3.connect(catalogue) as cat:
        cat.execute(
            "CREATE TABLE IF NOT EXISTS generations(snapshot TEXT PRIMARY KEY, generated TEXT UNIQUE)"
        )
        cat.execute(
            "INSERT OR IGNORE INTO generations VALUES(?,?)",
            (snap, manifest["generated_at"]),
        )
    db.close()


def options(parser):
    parser.add_argument("--snapshot", required=True)
    parser.add_argument("--store", default=".atlas/imports")
    parser.add_argument(
        "--shard-cache", help="Reuse compressed Git blobs after digest verification"
    )
    parser.add_argument("--environment")
    parser.add_argument("--one-shard", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--metadata-only", action="store_true")
    mode.add_argument("--artifacts", action="store_true")
    parser.add_argument(
        "--limit",
        type=int,
        help="Fetch at most this many approved files per environment",
    )
    parser.add_argument(
        "--packs", help="Retain approved formal files in resumable ZIP batches"
    )
    parser.add_argument("--archive", default=".atlas/archive")
    parser.add_argument(
        "--resume", action="store_true", help="Completed shards are always reused."
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    options(p)
    ingest(p.parse_args())
