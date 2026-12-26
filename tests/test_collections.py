import gzip
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

from atlas import archive, collections


class CorpusRecovery(unittest.TestCase):
    def test_offline_restore_and_corrupt_update(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, mirror, offline = [
                archive.Local(Path(tmp) / n) for n in ("source", "mirror", "offline")
            ]
            objects = []

            def store(value):
                data = gzip.compress(json.dumps(value).encode(), mtime=0)
                h = archive.digest(data)
                source.put(collections.PREFIX + h + ".gz", data)
                objects.append(h)
                return h

            program = "print(0.5)"
            texts = store({"results/o001.py": program})
            part = store(
                [
                    {
                        "key": "results/o001.py",
                        "suffix": "00000001",
                        "fields": {},
                        "file": {
                            "object": texts,
                            "sha256": archive.digest(program.encode()),
                            "license": "Apache-2.0",
                        },
                    }
                ]
            )
            idx = store({})
            errors = store([{"id": "M-1"}])
            found = store([[0, "claims/c001", "claim", "", "A claim"]])
            find = store(dict(count=1, size=400, blocks=[found], shards={"ab": store({"claim": [0]})}))
            other = store([{"key": "x", "suffix": "00000002", "fields": {}}])
            earlier = store(dict(version=1, commit="0", exporter="0", index={}, groups=[dict(family="Other", count=1, parts=[["00000002", other, 1]])]))
            objects.remove(other)
            objects.remove(earlier)
            # A record that has changed since: the part that held it is named, and has to be there.
            notes = store({"00000001": [[part, "c" * 64]]})
            snapshot = store(
                dict(
                    version=1,
                    commit="a",
                    exporter="b",
                    previous=earlier,
                    coverage={"records": 1, "locator_only": 0},
                    index={"ab": idx},
                    errors=errors,
                    find=find,
                    groups=[
                        dict(family="Papers", count=1, parts=[["00000001", part, 1]], files=[texts], earlier=notes)
                    ],
                )
            )
            pointer = json.dumps(
                dict(snapshot=snapshot, objects=objects, commit="a", exporter="b")
            ).encode()
            source.put(collections.HEAD, pointer)
            source.put(
                collections.FEED,
                b'{"rows":[{"id":"abc","status":"Open"}],"checked_at":"2026-11-28"}',
            )
            with self.assertRaisesRegex(ValueError, "does not hold papers alone"):
                collections.restore(source, archive.Local(Path(tmp) / "refused"))
            # The way back ends with the first collection of papers.
            first = mock.patch.object(collections, "FIRST", snapshot)
            first.start()
            self.addCleanup(first.stop)
            found = collections.restore(source, mirror)
            self.assertEqual((found["records"], found["snapshots"]), (1, 1))
            self.assertFalse([h for h in (other, earlier) if mirror.path(collections.PREFIX + h + ".gz").exists()])
            self.assertEqual(collections.restore(mirror, offline)["snapshot"], snapshot)
            # The program behind a number comes back with the record that names it.
            self.assertEqual(
                json.loads(
                    gzip.decompress(offline.get(collections.PREFIX + texts + ".gz"))
                ),
                {"results/o001.py": program},
            )
            offline.path(collections.PREFIX + part + ".gz").write_bytes(b"damaged")
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                collections.restore(source, offline)
            self.assertEqual(offline.get(collections.HEAD), pointer)
            lost = store({"00000001": [[other, "c" * 64]]})
            objects.remove(notes)
            manifest = json.loads(gzip.decompress(source.get(collections.PREFIX + snapshot + ".gz")))
            manifest["former"] = [dict(identity="a", slug="b", family="Papers", earlier=lost)]
            del manifest["groups"][0]["earlier"]
            objects.remove(snapshot)
            changed = store(manifest)
            source.put(collections.HEAD, json.dumps(dict(snapshot=changed, objects=objects, commit="a", exporter="b")).encode(), pointer)
            mock.patch.object(collections, "FIRST", changed).start()
            with self.assertRaisesRegex(ValueError, "An earlier state of a record is missing"):
                collections.restore(source, archive.Local(Path(tmp) / "lost"))
