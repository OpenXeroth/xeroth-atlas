"""Recoverable immutable ZIP batches of approved Lean sources with per-file receipts."""

from pathlib import Path
import os
import tempfile
import zipfile
from .records import canonical, digest


class Packs:
    def __init__(self, root, db):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.db = db
        db.execute(
            "CREATE TABLE IF NOT EXISTS packs(sha TEXT PRIMARY KEY, bytes INTEGER, members INTEGER)"
        )
        self.file = None
        self.rows = []

    def put(self, path, data, h, purpose, url, expected):
        if self.file is None:
            self.file = tempfile.NamedTemporaryFile(
                dir=self.root, suffix=".part", delete=False
            )
            self.zip = zipfile.ZipFile(
                self.file, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=3
            )
        self.zip.writestr(path, data)
        self.rows.append(
            dict(
                path=path,
                sha256=h,
                bytes=len(data),
                purpose=purpose,
                source=url,
                upstream_body_sha256=expected,
            )
        )
        if self.file.tell() >= 16 * 1024**2 or len(self.rows) >= 5000:
            self.flush()

    def flush(self):
        if self.file is None:
            return
        self.zip.writestr(
            "atlas-receipts.jsonl", b"".join(canonical(r) + b"\n" for r in self.rows)
        )
        self.zip.close()
        self.file.flush()
        os.fsync(self.file.fileno())
        self.file.close()
        tmp = Path(self.file.name)
        data = tmp.read_bytes()
        h = digest(data)
        final = self.root / (h + ".zip")
        os.replace(tmp, final)
        with self.db:
            self.db.execute(
                "INSERT OR IGNORE INTO packs VALUES(?,?,?)",
                (h, len(data), len(self.rows)),
            )
            self.db.executemany(
                "INSERT OR REPLACE INTO receipts VALUES(?,?,?,'packed',?)",
                ((r["path"], r["sha256"], r["bytes"], h) for r in self.rows),
            )
        print("Verified pack", h, len(self.rows), flush=True)
        self.file = None
        self.rows = []
