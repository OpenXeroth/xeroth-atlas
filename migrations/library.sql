CREATE TABLE IF NOT EXISTS library_runs(snapshot TEXT PRIMARY KEY,generated TEXT NOT NULL,manifest TEXT NOT NULL,coverage TEXT NOT NULL);
CREATE VIEW IF NOT EXISTS library_current AS SELECT * FROM library_runs WHERE coverage='complete metadata' ORDER BY generated DESC LIMIT 1;
CREATE TABLE IF NOT EXISTS library_items(snapshot TEXT, n INTEGER, environment TEXT,uid TEXT,name TEXT,kind TEXT,atlas_id TEXT,title TEXT,body BLOB,PRIMARY KEY(snapshot,n));
CREATE UNIQUE INDEX IF NOT EXISTS library_identity ON library_items(snapshot,atlas_id);
CREATE INDEX IF NOT EXISTS library_target ON library_items(snapshot,environment,uid);
CREATE INDEX IF NOT EXISTS library_name ON library_items(snapshot,name COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS library_solutions(snapshot TEXT,atlas_id TEXT, item INTEGER,sid TEXT,PRIMARY KEY(snapshot,atlas_id));
CREATE TABLE IF NOT EXISTS library_edges(snapshot TEXT,parent INTEGER,child INTEGER,via TEXT,PRIMARY KEY(snapshot,parent,child));
CREATE INDEX IF NOT EXISTS library_dependants ON library_edges(snapshot,child,parent);
CREATE TABLE IF NOT EXISTS library_batches(snapshot TEXT,environment TEXT,category TEXT,first_row INTEGER,digest TEXT,PRIMARY KEY(snapshot,environment,category,first_row));
CREATE INDEX IF NOT EXISTS library_item_proofs ON library_solutions(snapshot,item);
CREATE TABLE IF NOT EXISTS library_completed(snapshot TEXT PRIMARY KEY,observed_at TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS complete_generation AFTER INSERT ON library_runs WHEN NEW.coverage='complete metadata'
BEGIN INSERT INTO library_completed VALUES(NEW.snapshot,strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;
CREATE TABLE IF NOT EXISTS library_locations(snapshot TEXT PRIMARY KEY,generated TEXT NOT NULL,slot TEXT NOT NULL CHECK(slot IN ('DB','CATALOGUE_A','CATALOGUE_B')));
CREATE TABLE IF NOT EXISTS library_search_index(snapshot TEXT PRIMARY KEY,sha TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS library_portable(snapshot TEXT PRIMARY KEY,sha TEXT NOT NULL);
