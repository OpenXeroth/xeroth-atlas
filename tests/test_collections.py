import gzip
import json
from pathlib import Path
import tempfile
import unittest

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

            part = store(
                [
                    {
                        "suffix": "00000001",
                        "fields": {},
                        "check_output": "NO PRINTED NUMERICAL TARGET",
                    }
                ]
            )
            idx = store({})
            snapshot = store(
                dict(
                    version=1,
                    commit="a",
                    exporter="b",
                    coverage={"records": 1, "locator_only": 0},
                    index={"ab": idx},
                    groups=[dict(count=1, parts=[["00000001", part, 1]])],
                )
            )
            pointer = json.dumps(
                dict(snapshot=snapshot, objects=objects, commit="a", exporter="b")
            ).encode()
            source.put(collections.HEAD, pointer)
            cloud = b'{"groups":[{"objects":3,"bytes":28}]}'
            version = archive.digest(cloud)
            source.put("collections/cloud/" + version + ".json", cloud)
            source.put(
                "collections/cloud/current.json",
                json.dumps(
                    dict(snapshot=version, versions=[version], objects=3, bytes=28)
                ).encode(),
            )
            source.put(
                "migration/work-history.json", b'{"catalogue":[{}],"reviews":{}}'
            )
            source.put(
                collections.FEED,
                b'{"rows":[{"id":"abc","status":"Open"}],"checked_at":"2026-11-28"}',
            )
            self.assertEqual(collections.restore(source, mirror)["records"], 1)
            self.assertEqual(collections.restore(mirror, offline)["snapshot"], snapshot)
            offline.path(collections.PREFIX + part + ".gz").write_bytes(b"damaged")
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                collections.restore(source, offline)
            self.assertEqual(offline.get(collections.HEAD), pointer)
