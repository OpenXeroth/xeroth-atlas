import hashlib
import io
import json
from pathlib import Path
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import cloud_private_recovery as recovery  # noqa: E402
import restore_writer  # noqa: E402


class RestoreWriter(unittest.TestCase):
    def setUp(self):
        evidence = b"print(1)\n"
        self.evidence = hashlib.sha256(evidence).hexdigest()
        proposal = json.dumps({"title": "“Two”\nlines", "artifacts": [{"sha256": self.evidence}]}, ensure_ascii=False)
        tables = {"publications": "CREATE TABLE publications(seq INTEGER PRIMARY KEY,id TEXT)", "drafts": "CREATE TABLE drafts(id TEXT,owner TEXT,proposal TEXT)",
                  "draft_versions": "CREATE TABLE draft_versions(draft TEXT,proposal TEXT)"}
        writer = {"schema": [{"type": "table", "name": k, "sql": v} for k, v in sorted(tables.items())],
                  "data": {"publications": [{"seq": 1, "id": "p"}], "drafts": [{"id": "d", "owner": "o", "proposal": proposal}], "draft_versions": []}}
        self.bundle = recovery.collect(lambda resource: json.dumps(writer).encode() if resource == "writer" else evidence)

    def restore(self, **options):
        sent = []

        def send(operation, body):
            sent.append((operation, body))
            if operation == "restore":
                return {"digest": body["digest"], "rows": {"draft_versions": 0, "drafts": 1, "publications": 1}}
            return {"digest": operation.rsplit("/", 1)[1]}
        done = restore_writer.restore(io.BytesIO(self.bundle), hashlib.sha256(self.bundle).hexdigest(), send, **options)
        return done, sent

    def test_the_copy_arrives_before_the_writer_takes_it_over(self):
        done, sent = self.restore()
        copy = sent[1][1]
        self.assertEqual([op for op, _ in sent], ["restore-file/o/" + self.evidence, "restore-copy/" + hashlib.sha256(copy).hexdigest(), "restore"])
        self.assertEqual(sent[2][1], {"digest": hashlib.sha256(copy).hexdigest()})
        rows = json.loads(copy)["data"]
        self.assertEqual(json.loads(rows["drafts"][0]["proposal"])["title"], "“Two”\nlines")
        self.assertEqual(copy.decode().split("\n")[1:4], ['"draft_versions":[', "", "],"], "one row on each line")
        self.assertEqual((done["attachments"], done["rows"]["drafts"]), (1, 1))

    def test_a_copy_too_large_for_one_request_is_placed_in_the_bucket(self):
        placed = []
        with mock.patch.object(restore_writer, "REQUEST", 10):
            _, sent = self.restore(place=lambda digest, copy: placed.append((digest, hashlib.sha256(copy).hexdigest())))
        self.assertEqual([op.split("/")[0] for op, _ in sent], ["restore-file", "restore"])
        self.assertEqual(placed, [(sent[1][1]["digest"],) * 2])


if __name__ == "__main__":
    unittest.main()
