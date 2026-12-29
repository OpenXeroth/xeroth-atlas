from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import tempfile
import threading
import unittest
from unittest.mock import patch
from atlas import archive
from atlas.__main__ import PublicArchive
from atlas.records import (
    ROOT,
    bundle,
    canonical,
    digest,
    parse,
    record,
    write_bundle,
    verify_artifact,
    pin,
)


class ArchiveTests(unittest.TestCase):
    def test_claim_check_uses_the_quoted_revision_and_position(self):
        from atlas.claim_check import verify_claim_check
        target = {"id": "mission", "revision": "old"}
        original = {**target, "kind":"question", "content":{"opportunity":{"known_results":["One","Two"]}}}
        check = {"target":target, "number":2, "statement":"Two", "outcome":"supports"}
        item = {"kind":"investigation", "content":{"claim_check":check,
                "relations":[{**target, "type":"explores"}]}}
        verify_claim_check(self.db, item, [original])
        for key, value in (("number", 1), ("statement", "Other"), ("target",{**target,"revision":"new"})):
            item["content"]["claim_check"] = {**check, key:value}
            with self.assertRaises(ValueError):
                verify_claim_check(self.db, item, [original])

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.db = archive.database(self.root / "db")
        self.addCleanup(self.db.close)
        self.store = archive.Local(self.root / "r2")
        self.source = ROOT / "examples/optics"

    def test_archived_audit_needs_the_original_acceptance_and_an_unchanged_report(self):
        from atlas.random_audit import ARCHIVED_PACK, verify_archived_audit
        result = {"id": "result", "revision": "a"*64}
        decision = {"id": "decision", "revision": "b"*64}
        panel = {"verdict": "accept", "commitments": ["c"*64, "d"*64]}
        subject = "f"*64
        self.db.execute("INSERT INTO publications(id,payload) VALUES(?, '{}')", (subject,))
        for kind, target, content in [
            ("investigation", result, {}),
            ("review_decision", decision, {"target": result, "referee_round": panel}),
        ]:
            self.db.execute("INSERT INTO revisions VALUES(?,?,?,'title',?,'{}',1)",
                            (target["id"], target["revision"], kind, json.dumps({"content": content})))
        raw = canonical({"release_id": subject})
        self.store.put("releases/"+subject+"/manifest.json", raw)
        audit = dict(task_type=34, assignment="draw", subject=subject, decision=decision, target=result,
                     manifest_sha256=digest(raw), checkpoint=1, eligible=1, position=0, pool="all_acceptances",
                     pack_sha256=digest(canonical(ARCHIVED_PACK)), self_audit=True, disclosure="by hand",
                     method="substitution", finding="matches", limits="one case", outcome="supported")
        record = {"id": "urn:xeroth-atlas:investigation:draw", "content": {
            "title": "Self-audit of an accepted Mathematics contribution", "field": "Mathematics",
            "random_audit": audit, "authors": [{"role": "scientific auditor"}],
            "provenance": {"snapshot": digest(canonical(audit)), "assistance": "by hand",
                           "tool_version": ARCHIVED_PACK["version"]},
            "relations": [{**result, "type": "cites", "role": "randomly selected accepted contribution"}],
            "method": "substitution", "body": "matches", "limits": "one case", "outcome": "supported"}}
        for key, value in [("subject", "e"*64), ("manifest_sha256", "e"*64), ("position", 1),
                           ("decision", result), ("self_audit", False), ("finding", "changed")]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                edited = {**record["content"], "random_audit": {**audit, key: value}}
                verify_archived_audit(self.db, {**record, "content": edited}, self.store)
        verify_archived_audit(self.db, record, self.store)
        with self.assertRaisesRegex(ValueError, "already has a report"):
            verify_archived_audit(self.db, record, self.store)

    def publish(self, p=None):
        return archive.publish(self.db, self.store, p or self.source, "fixture")

    def test_private_schema_rejects_changed_envelope_and_duplicate_keys(self):
        p = self.root / "source"
        shutil.copytree(self.source, p)
        row = next((p / "records").glob("*.json"))
        r = parse(row.read_bytes())
        r["content"]["contact"] = "private"
        print("Mutation: content.contact = private")
        row.write_bytes(canonical(r))
        with self.assertRaisesRegex(ValueError, "contact"):
            bundle(p)
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            parse('{"a":1,"a":2}')

    def test_calculation_artifact_preserves_python_and_text_output(self):
        for text in [b"from fractions import Fraction\nprint(Fraction(1, 3))\n", b"1/3 2/3\n"]:
            meta = dict(bytes=len(text), sha256=digest(text), purpose="calculation")
            verify_artifact(meta, text)
            with self.assertRaisesRegex(ValueError, "Lean source"):
                verify_artifact({**meta, "purpose": "proof"}, text)

    def test_saved_output_restores_and_still_has_to_match_its_digest(self):
        # A printed table is refused in an explanation and belongs in a saved output.
        text = b"Units: nats\r\nsite, loss, gap\r\nA, 351.6, none\r\nB, 351.7, none\r\nC, 351.8, none\r\n"
        with self.assertRaisesRegex(ValueError, "Structured"):
            verify_artifact(dict(bytes=len(text), sha256=digest(text), purpose="explanation"), text)
        meta = dict(bytes=len(text), sha256=digest(text), purpose="output")
        verify_artifact(meta, text)
        with self.assertRaisesRegex(ValueError, "digest"):
            verify_artifact(meta, text.replace(b"351.6", b"351.9"))
        for disguised in (b'{"observations":[1,2,3]}', b"1,2,3\n"):
            with self.subTest(disguised=disguised), self.assertRaises(ValueError):
                verify_artifact(dict(bytes=len(disguised), sha256=digest(disguised), purpose="output"), disguised)

    def test_a_dropped_connection_does_not_end_a_restore(self):
        requests = []

        class Flaky(BaseHTTPRequestHandler):
            def do_GET(self):
                requests.append(self.path)
                if len(requests) == 1:
                    self.connection.close()
                    return
                self.send_response(200)
                self.send_header("content-length", "5")
                self.end_headers()
                # The second answer stops part way through. Only the third is complete.
                self.wfile.write(b"whole" if len(requests) > 2 else b"wh")

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Flaky)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            source = PublicArchive(f"http://127.0.0.1:{server.server_port}")
            with patch("atlas.__main__.time.sleep"):
                self.assertEqual(source.get("channels/stable.json"), b"whole")
            self.assertEqual(len(requests), 3)
        finally:
            server.shutdown()
            server.server_close()

    def test_dataset_disguises(self):
        for text in [
            b"1,2,3\n",
            b"[[1,2,3]]",
            b"PK\x03\x04\x00",
            b'{"observations":[1,2,3]}',
        ]:
            print("Mutation: explanation =", repr(text))
            for purpose in ("explanation", "calculation"):
                with self.subTest(purpose=purpose), self.assertRaises(ValueError):
                    verify_artifact(dict(bytes=len(text), sha256=digest(text), purpose=purpose), text)

    def test_interruption_retry_and_missing_artifact(self):
        real = self.store.put

        def fail(key, *args):
            if key == "channels/stable.json":
                raise OSError("unavailable channel")
            return real(key, *args)

        with patch.object(self.store, "put", fail), self.assertRaises(OSError):
            self.publish()
        self.assertEqual(
            0, self.db.execute("SELECT archived FROM publications").fetchone()[0]
        )
        self.assertFalse((self.store.root / "channels/stable.json").exists())
        pid = self.publish()
        self.assertEqual(pid, self.publish())
        self.assertEqual(
            1, self.db.execute("SELECT count(*) FROM publications").fetchone()[0]
        )
        self.assertEqual(pid, archive.restore(self.store, self.root / "fresh"))
        target = next((self.store.root / "objects/sha256").glob("*/*"))
        print("Mutation: changed artifact", target.name)
        target.write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "Artifact digest"):
            archive.restore(self.store, self.root / "broken")
        self.assertFalse((self.root / "broken").exists())

    def test_correction_propagates_and_revalidation_restores(self):
        self.publish()
        old = next(
            r for _, r in bundle(self.source)[1] if r["kind"] == "interpretation"
        )
        q = next(r for _, r in bundle(self.source)[1] if r["kind"] == "question")

        def revise(r, change, base):
            data = json.loads(json.dumps(r["content"]))
            data.update(change)
            data["supersedes"] = [{**pin(r), "reason": "Updated premise after review"}]
            new = record(r["kind"], r["id"], data)
            path = self.root / new["revision"]
            st = json.loads(
                self.db.execute(
                    "SELECT status FROM revisions WHERE revision=?", (r["revision"],)
                ).fetchone()[0]
            )
            write_bundle(path, [(new, st)], [], [])
            manifest = parse((path / "manifest.json").read_bytes())
            manifest["changes"][0]["base"] = base
            (path / "manifest.json").write_bytes(canonical(manifest))
            self.publish(path)
            return new

        updated = revise(
            old, {"limits": "Updated scope of the finite example."}, old["revision"]
        )

        def stale():
            return [
                r[0]
                for r in self.db.execute(
                    "SELECT h.id FROM heads h JOIN qualified_heads USING(id,revision)"
                )
            ]

        self.assertEqual([q["id"]], stale())
        with self.assertRaisesRegex(ValueError, "base revision conflict"):
            revise(old, {"limits": "Concurrent change"}, old["revision"])
        edges = [
            {**e, "revision": updated["revision"]} for e in q["content"]["relations"]
        ]
        revise(q, {"relations": edges}, q["revision"])
        self.assertEqual([], stale())
        self.assertEqual(
            2,
            self.db.execute(
                "SELECT count(*) FROM revisions WHERE id=?", (q["id"],)
            ).fetchone()[0],
        )

    def test_only_an_imported_source_is_replaced_without_a_reason(self):
        """Atlas republishes a paper's claim when its records change. The row names what it replaces, the claim itself does not."""
        self.publish()
        rows = bundle(self.source)[1]

        def replace(r, title, base, origin="migrated_aether"):
            content = {**json.loads(json.dumps(r["content"])), "title": title, "supersedes": []}
            content["provenance"]["origin"] = origin
            new = record(r["kind"], r["id"], content)
            state = json.loads(self.db.execute("SELECT status FROM revisions WHERE revision=?", (r["revision"],)).fetchone()[0])
            path = self.root / new["revision"]
            write_bundle(path, [(new, {**state, "publication": "imported_public_record", "origin": origin})], [], [])
            manifest = parse((path / "manifest.json").read_bytes())
            manifest["changes"][0]["base"] = base
            (path / "manifest.json").write_bytes(canonical(manifest))
            self.publish(path)
            return new

        source = next(r for _, r in rows if r["kind"] == "source")
        new = replace(source, "The claim as it reads now", source["revision"])
        head = self.db.execute("SELECT revision FROM heads WHERE id=?", (source["id"],)).fetchone()[0]
        self.assertEqual(new["revision"], head)
        with self.assertRaisesRegex(ValueError, "base revision conflict"):
            replace(source, "A claim that replaces an older one", source["revision"])
        with self.assertRaisesRegex(ValueError, "reasoned supersession"):
            replace(new, "A library entry without a reason", new["revision"], "imported_formalpedia")
        self.db.execute("UPDATE revisions SET status=json_set(status,'$.publication','published_contribution') WHERE revision=?", (new["revision"],))
        self.db.commit()
        with self.assertRaisesRegex(ValueError, "reasoned supersession"):
            replace(new, "A citation of Atlas's own, relabelled", new["revision"])
        other = next(r for _, r in rows if r["kind"] == "interpretation")
        with self.assertRaisesRegex(ValueError, "reasoned supersession"):
            replace(other, "An interpretation without a reason", other["revision"])

    def test_stale_database_cannot_move_release_pointer(self):
        pid = self.publish()
        other = archive.database(self.root / "stale")
        self.addCleanup(other.close)
        with self.assertRaisesRegex(ValueError, "another history"):
            archive.publish(other, self.store, ROOT / "examples/formalpedia", "fixture")
        self.assertEqual(pid, parse(self.store.get("channels/stable.json"))["release"])
