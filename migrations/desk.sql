CREATE TABLE IF NOT EXISTS desk_accounts(id TEXT PRIMARY KEY,credit TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('contributor','reviewer','editor')),key_hash TEXT NOT NULL UNIQUE,disabled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts,contact TEXT NOT NULL,nonce TEXT NOT NULL,proposal TEXT NOT NULL,status TEXT NOT NULL,feedback TEXT NOT NULL DEFAULT '',publication TEXT REFERENCES publications(id),UNIQUE(owner,nonce));
CREATE TABLE IF NOT EXISTS assessments(id TEXT PRIMARY KEY,draft TEXT NOT NULL REFERENCES drafts,reviewer TEXT REFERENCES desk_accounts,proposal_sha TEXT NOT NULL,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS followers(account TEXT REFERENCES desk_accounts,record TEXT REFERENCES heads,PRIMARY KEY(account,record));
CREATE TABLE IF NOT EXISTS mission_requests(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts,record TEXT NOT NULL,revision TEXT NOT NULL,captain TEXT NOT NULL,state TEXT NOT NULL,environment TEXT,target TEXT,mission TEXT,observed_at TEXT);
CREATE TRIGGER IF NOT EXISTS closed_draft BEFORE UPDATE ON drafts WHEN OLD.status IN ('withdrawn','closed','accepted') AND NEW.status<>OLD.status
BEGIN SELECT RAISE(ABORT,'submission already closed'); END;
CREATE TRIGGER IF NOT EXISTS accepted_draft BEFORE UPDATE OF status ON drafts WHEN NEW.status='accepted'
AND (OLD.status<>'review' OR NOT EXISTS (SELECT 1 FROM heads WHERE id=json_extract(OLD.proposal,'$.target.id') AND revision=json_extract(OLD.proposal,'$.target.revision')))
BEGIN SELECT RAISE(ABORT,'reviewed base revision conflict'); END;
CREATE TABLE IF NOT EXISTS watch_attempts(id TEXT PRIMARY KEY,attempted TEXT NOT NULL,last_success TEXT,error TEXT);
