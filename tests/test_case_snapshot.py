import gzip
import sqlite3
import unittest

from scripts.case_snapshot import read_sql, write_sql


class CaseRecovery(unittest.TestCase):
    def test_content_fts_triggers_and_control_characters_survive_transfer(self):
        sql = """
        CREATE TABLE __miniflare_do_name(name TEXT);
        INSERT INTO __miniflare_do_name VALUES('local-writer');
        CREATE TABLE catalogue(id INTEGER PRIMARY KEY, title TEXT);
        CREATE VIRTUAL TABLE catalogue_fts USING fts5(title,content=catalogue,content_rowid=id);
        CREATE VIEW titles AS SELECT title FROM catalogue;
        CREATE TRIGGER search_insert AFTER INSERT ON catalogue BEGIN
          INSERT INTO catalogue_fts(rowid,title) VALUES(new.id,new.title);
        END;
        INSERT INTO catalogue VALUES(9,'optics');
        CREATE TABLE private_note(id INTEGER PRIMARY KEY, content TEXT);
        """
        snapshot = read_sql(gzip.compress(sql.encode()))
        self.assertNotIn("__miniflare_do_name", snapshot["data"])
        self.assertNotIn("__miniflare_do_name", {item["name"] for item in snapshot["schema"]})
        snapshot["data"]["private_note"] = [{"id": 1, "content": "Alice's\0note"}]
        packed = write_sql(snapshot)
        self.assertEqual(read_sql(packed), snapshot)
        with sqlite3.connect(":memory:") as restored:
            restored.executescript(gzip.decompress(packed).decode())
            restored.execute("INSERT INTO catalogue VALUES(10,'interferometer')")
            self.assertEqual(
                restored.execute(
                    "SELECT rowid FROM catalogue_fts WHERE catalogue_fts MATCH 'interferometer'"
                ).fetchone(),
                (10,),
            )
            self.assertEqual(
                restored.execute("SELECT count(*) FROM titles").fetchone(), (2,)
            )
