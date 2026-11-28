PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS publications(seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS revisions(id TEXT NOT NULL, revision TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, seq INTEGER NOT NULL REFERENCES publications, PRIMARY KEY(id,revision));
CREATE TABLE IF NOT EXISTS heads(id TEXT PRIMARY KEY, revision TEXT NOT NULL, FOREIGN KEY(id,revision) REFERENCES revisions);
CREATE TABLE IF NOT EXISTS relations(id TEXT NOT NULL, revision TEXT NOT NULL, type TEXT NOT NULL, target TEXT NOT NULL, consumed TEXT NOT NULL, role TEXT NOT NULL, FOREIGN KEY(id,revision) REFERENCES revisions, FOREIGN KEY(target,consumed) REFERENCES revisions DEFERRABLE INITIALLY DEFERRED);
CREATE INDEX IF NOT EXISTS dependants ON relations(target,consumed);
CREATE INDEX IF NOT EXISTS dependencies ON relations(id,revision);
CREATE TABLE IF NOT EXISTS aliases(path TEXT PRIMARY KEY,id TEXT NOT NULL REFERENCES heads);
CREATE TABLE IF NOT EXISTS observations(seq INTEGER NOT NULL REFERENCES publications,target TEXT NOT NULL,revision TEXT NOT NULL,body TEXT NOT NULL, FOREIGN KEY(target,revision) REFERENCES revisions);
CREATE INDEX IF NOT EXISTS observed_target ON observations(target,revision,seq);
CREATE VIEW IF NOT EXISTS qualified_heads AS
WITH RECURSIVE stale(id,revision) AS (
 SELECT e.id,e.revision FROM relations e JOIN heads h ON h.id=e.target
 WHERE h.revision<>e.consumed AND e.type NOT IN ('cites','related_to','supersedes','motivates','corrects','upstream_import')
 UNION
 SELECT e.id,e.revision FROM relations e JOIN stale s ON e.target=s.id AND e.consumed=s.revision
 WHERE e.type NOT IN ('cites','related_to','supersedes','motivates','corrects','upstream_import')
) SELECT * FROM stale;
CREATE UNIQUE INDEX IF NOT EXISTS publication_request ON publications(json_extract(payload,'$.request'));
CREATE TRIGGER IF NOT EXISTS publication_parent BEFORE INSERT ON publications
WHEN json_extract(NEW.payload,'$.parent') IS NOT (SELECT id FROM publications ORDER BY seq DESC LIMIT 1)
BEGIN SELECT RAISE(ABORT,'publication checkpoint conflict'); END;
CREATE TRIGGER IF NOT EXISTS reviewed_base BEFORE INSERT ON revisions
WHEN (SELECT json_extract(c.value,'$.base') FROM publications p,json_each(p.payload,'$.changes') c
      WHERE p.seq=NEW.seq AND json_extract(c.value,'$.id')=NEW.id)
 IS NOT (SELECT revision FROM heads WHERE id=NEW.id)
BEGIN SELECT RAISE(ABORT,'reviewed base revision conflict'); END;
