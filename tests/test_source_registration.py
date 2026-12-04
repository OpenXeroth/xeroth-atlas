import gzip
import hashlib
import io
import tarfile
import unittest
from unittest.mock import patch

from scripts.source_passage_roots import merge_entries, read_source


class SourceRegistration(unittest.TestCase):
    paper = "1807.06209v2"

    def publisher(self, data):
        response = io.BytesIO(data)
        response.geturl = lambda: "https://arxiv.org/src/" + self.paper
        return patch("scripts.source_passage_roots.urlopen", return_value=response)

    def test_original_archive_and_existing_version_are_bound(self):
        archive = io.BytesIO()
        with tarfile.open(fileobj=archive, mode="w") as t:
            for name in ("main.tex", "table.tex"):
                data = ("Values from " + name).encode()
                entry = tarfile.TarInfo("./" + name)
                entry.size = len(data)
                t.addfile(entry, io.BytesIO(data))
        with self.publisher(gzip.compress(archive.getvalue())):
            found = read_source(self.paper, ["main.tex", "table.tex"])
        self.assertEqual(len(found), 2)
        self.assertEqual(found, merge_entries(found, found))
        digest, entry = next(iter(found.items()))
        for key in ("paper", "archive_sha256", "root", "file"):
            with self.subTest(key=key), self.assertRaises(ValueError):
                merge_entries(found, {digest: {**entry, key: "changed"}})
        with self.assertRaises(ValueError):
            merge_entries(found, {"a" * 64: entry})
        with self.publisher(archive.getvalue()), self.assertRaisesRegex(ValueError, "Missing"):
            read_source(self.paper, ["absent.tex"])

    def test_unnamed_gzip_document_is_recoverable_at_its_original_digest(self):
        plain = b"% LaTeX source\n\\documentclass{article}\n\\begin{document}A result.\\end{document}"
        packed = gzip.compress(plain)
        with self.publisher(packed):
            found = read_source(self.paper, [])
        entry = found[hashlib.sha256(plain).hexdigest()]
        self.assertEqual(entry["archive_sha256"], hashlib.sha256(packed).hexdigest())
        self.assertEqual(entry["file"], "@source.tex")
        with self.publisher(packed):
            self.assertEqual(read_source(self.paper, [entry["file"]]), found)
        for invalid in (b"% \\documentclass{article}", b"ordinary text", plain+b"\0", b"%PDF-1.4"):
            with self.subTest(invalid=invalid), self.publisher(gzip.compress(invalid)), self.assertRaises(ValueError):
                read_source(self.paper, [])

    def test_only_exact_versions_and_tex_sources_can_be_registered(self):
        for paper, name in (("1807.06209", "main.tex"), (self.paper, "../main.tex")):
            with self.assertRaises(ValueError):
                read_source(paper, [name])
        with self.publisher(b"%PDF-1.4"), self.assertRaisesRegex(ValueError, "PDF"):
            read_source(self.paper, ["main.tex"])
