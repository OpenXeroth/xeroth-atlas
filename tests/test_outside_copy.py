import gzip
import io
import json
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import shutil
import sqlite3
import sys
import tarfile
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import outside_copy  # noqa: E402
from atlas import archive  # noqa: E402

TOKEN = "a-token"


class Zenodo(BaseHTTPRequestHandler):
    """The part of Zenodo's interface that the program uses. Published versions stay as they are."""

    versions, drafts, damage = [], {}, False

    def reply(self, value, status=200):
        data = value if isinstance(value, bytes) else json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def draft(self, number, files):
        self.drafts[number] = dict(id=number, files=[dict(id=k, filename=k) for k in files], held=dict(files), links={"bucket": f"{self.base()}/api/files/{number}"})
        return self.drafts[number]

    def base(self):
        return f"http://127.0.0.1:{self.server.server_port}"

    def listed(self, version):
        import hashlib
        return dict(id=version["id"], conceptrecid="1", files=[dict(key=k, checksum="md5:" + hashlib.md5(v).hexdigest(), links={"self": f"{self.base()}/content/{version['id']}/{k}"})
                                                               for k, v in version["held"].items()])

    def allowed(self):
        if self.headers.get("Authorization") == "Bearer " + TOKEN:
            return True
        self.reply({"message": "no"}, 401)

    def do_GET(self):
        parts = self.path.strip("/").split("/")
        if parts[0] == "software":
            return self.reply(b"the software")
        if parts[0] == "content":
            return self.reply(next(v for v in self.versions if v["id"] == int(parts[1]))["held"][parts[2]])
        if parts[1] == "records":
            return self.reply(self.listed(self.versions[-1]))
        if self.allowed():
            self.reply({k: v for k, v in self.drafts[int(parts[3])].items() if k != "held"})

    def do_POST(self):
        self.body()
        if not self.allowed():
            return
        parts = self.path.strip("/").split("/")
        if len(parts) == 3:
            return self.reply({k: v for k, v in self.draft(2, {}).items() if k != "held"}, 201)
        number, action = int(parts[3]), parts[5]
        if action == "newversion":
            assert number == self.versions[-1]["id"], "only the newest version can be followed"
            self.draft(number + 1, self.versions[-1]["held"])
            return self.reply({"links": {"latest_draft": f"{self.base()}/api/deposit/depositions/{number + 1}"}}, 201)
        self.versions.append(self.drafts.pop(number))
        self.reply(dict(id=number, conceptrecid="1"), 202)

    def do_PUT(self):
        import hashlib
        data = self.body()
        if not self.allowed():
            return
        parts = self.path.strip("/").split("/")
        if parts[1] == "files":
            self.drafts[int(parts[2])]["held"][parts[3]] = data
            return self.reply({"checksum": "md5:" + ("0" * 32 if self.damage else hashlib.md5(data).hexdigest())}, 201)
        self.drafts[int(parts[3])]["metadata"] = json.loads(data)["metadata"]
        self.reply({})

    def do_DELETE(self):
        if self.allowed():
            parts = self.path.strip("/").split("/")
            del self.drafts[int(parts[3])]["held"][parts[5]]
            self.send_response(204)
            self.end_headers()

    def log_message(self, *_):
        pass


class OutsideCopy(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        Zenodo.versions, Zenodo.drafts, Zenodo.damage = [], {}, False
        server = HTTPServer(("127.0.0.1", 0), Zenodo)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

        def verified(output, objects):
            (output / "objects").mkdir(parents=True)
            text = (objects / "one.txt").read_text()
            (output / "objects/one.txt").write_text(text)
            (output / "public.sqlite").write_text(text)
            return dict(release=text, collections=3, records=7)

        here = f"http://127.0.0.1:{server.server_port}"
        for change in (mock.patch.object(outside_copy, "ZENODO", here), mock.patch.object(outside_copy, "SOFTWARE", here + "/software/"), mock.patch.object(outside_copy, "verify", verified)):
            change.start()
            self.addCleanup(change.stop)

    def made(self, name, text):
        objects, folder = self.root / (name + "-objects"), self.root / name
        objects.mkdir()
        (objects / "one.txt").write_text(text)
        (objects / "not-read.txt").write_text("a file that no rebuild reads")
        outside_copy.build(folder, objects, "a" * 40)
        return folder

    def test_each_version_is_rebuilt_from_what_arrived_outside(self):
        first = outside_copy.publish(self.made("first", "one"), None, TOKEN)
        self.assertEqual((first["record"], first["version"]), (1, 2))
        with tarfile.open(self.root / "first/record.tar.gz") as tar:
            self.assertEqual(tar.getnames(), ["objects/one.txt"], "what is published there stays there")
        back = outside_copy.rebuild(self.root / "back", record=1)
        self.assertEqual((back["version"], back["release"], back["software"]), (2, "one", "a" * 40))
        self.assertEqual((self.root / "back/public.sqlite").read_text(), "one")
        # The next version takes the place of the files and leaves the first as it was.
        self.assertEqual(outside_copy.publish(self.made("second", "two"), 1, TOKEN)["version"], 3)
        self.assertEqual(outside_copy.rebuild(self.root / "again", record=1)["release"], "two")
        self.assertEqual([sorted(v["held"]) for v in Zenodo.versions], [["README.md", "copy.json", "record.tar.gz", "software.tar.gz"]] * 2)
        self.assertIn("3 papers with 7 records", Zenodo.versions[0]["metadata"]["description"])

    def test_a_changed_copy_is_refused(self):
        folder = self.made("first", "one")
        with self.assertRaises(outside_copy.HTTPError):
            outside_copy.publish(folder, None, "another-token")
        Zenodo.damage = True
        with self.assertRaisesRegex(ValueError, "another file"):
            outside_copy.publish(folder, None, TOKEN)
        self.assertEqual(Zenodo.versions, [], "nothing was published")
        listing = json.loads((folder / "copy.json").read_text())
        (folder / "copy.json").write_text(json.dumps({**listing, "record": {**listing["record"], "records": 8}}))
        with self.assertRaisesRegex(ValueError, "differs"):
            outside_copy.rebuild(self.root / "back", folder=folder)
        with tarfile.open(folder / "record.tar.gz", "w:gz") as tar:
            tar.add(__file__, arcname="../outside.txt")
        with self.assertRaisesRegex(ValueError, "has changed"):
            outside_copy.rebuild(self.root / "back", folder=folder)
        with self.assertRaisesRegex(ValueError, "Unexpected file"):
            outside_copy.restored(folder / "record.tar.gz", self.root / "place")

    def test_a_version_is_due_after_a_release_and_once_a_week(self):
        with mock.patch.dict(sys.modules, {"google": mock.MagicMock(), "google.cloud": mock.MagicMock()}):
            import preserve_public
        made = dict(software="a", record={"release": "one"}, made_at="2026-12-20T00:00:00Z")
        due = lambda software, record, day: preserve_public.due(made, software, {"release": record}, datetime(2026, 12, day, tzinfo=UTC))
        self.assertTrue(preserve_public.due(None, "a", {}, datetime.now(UTC)))
        self.assertEqual([due("b", "one", 21), due("a", "two", 21), due("a", "two", 27), due("a", "one", 31)], [True, False, True, False])

    def test_the_recovery_job_makes_the_first_copy_only_when_told_to(self):
        with mock.patch.dict(sys.modules, {"google": mock.MagicMock(), "google.cloud": mock.MagicMock()}):
            import preserve_public
        seed, key = self.root / "seed", lambda h: "collections/aether/" + h + ".gz"
        (seed / "collections/aether").mkdir(parents=True)
        (seed / "one.txt").write_text("one")
        (seed / "not-read.txt").write_text("a file that no rebuild reads")

        def held(value):
            data = gzip.compress(json.dumps(value).encode(), mtime=0)
            (seed / key(archive.digest(data))).write_bytes(data)
            return archive.digest(data)

        # An accepted record names a paper in an earlier collection, and a file there that is no paper.
        part, other = held([{"key": "claims/c001"}]), held([{"key": "x"}])
        earlier = held(dict(groups=[dict(slug="2606.27014", family="Papers", parts=[["ff", part, 1]]), dict(slug="other", family="Other", parts=[["ff", other, 1]])]))
        body = json.dumps({"known": f"https://atlas.xeroth.ai/collections/2606.27014?record=claims%2Fc001&snapshot={earlier} and /papers/other?record=x&snapshot={earlier}"})
        packed = self.root / "public-archive.tar.gz"
        with tarfile.open(packed, "w:gz") as tar:
            tar.add(seed, arcname="objects")
        blob = mock.MagicMock(generation=1)
        blob.download_to_filename.side_effect = lambda path, **_: shutil.copyfile(packed, path)
        bucket = mock.MagicMock()
        bucket.get_blob.return_value = blob
        sent = []
        def uploaded(path, **_):
            with tarfile.open(path) as tar:
                sent.append(sorted(tar.getnames()))
        bucket.blob.return_value.upload_from_filename.side_effect = uploaded
        def checked(output, objects):
            (output / "objects").mkdir(parents=True, exist_ok=True)
            (output / "objects/one.txt").write_text("one")
            with sqlite3.connect(output / "public.sqlite") as records:
                records.execute("CREATE TABLE IF NOT EXISTS revisions(body)")
                records.execute("INSERT INTO revisions VALUES(?)", (body,))
            return dict(release="one", collections=3, records=7)

        def site(request, **_):
            self.assertEqual(getattr(request, "headers", {}).get("User-agent"), outside_copy.AGENT, "the site refuses Python's own name")
            return io.BytesIO(json.dumps({"software_commit": "a" * 40}).encode())

        with mock.patch.object(preserve_public, "verify", checked), mock.patch.object(preserve_public, "urlopen", site):
            run = lambda *args: preserve_public.recover(bucket, False, *args).get("outside")
            self.assertIsNone(run("", TOKEN), "a token alone publishes nothing")
            self.assertEqual([n for n in sent[0] if n.endswith(("txt", "gz"))], sorted(["objects/one.txt", "objects/" + key(earlier), "objects/" + key(part)]),
                             "the new copy holds what the rebuild has read and what a saved address of a paper needs")
            self.assertEqual(preserve_public.recover(bucket, True)["saved_papers"], 1, "a copy says how many papers it opens in a saved state")
            with self.assertRaisesRegex(ValueError, "ZENODO_TOKEN"):
                run("1", None)
            first = run("new", TOKEN)
            self.assertEqual((first["record"], first["published"]), (1, True))
            self.assertEqual(run("1", TOKEN)["published"], False, "nothing has changed since")
        self.assertEqual(len(Zenodo.versions), 1)
