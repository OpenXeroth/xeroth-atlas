CREATE TABLE IF NOT EXISTS desk_accounts(id TEXT PRIMARY KEY,credit TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('contributor','reviewer','editor')),key_hash TEXT NOT NULL UNIQUE,disabled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts,contact TEXT NOT NULL,nonce TEXT NOT NULL,proposal TEXT NOT NULL,status TEXT NOT NULL,feedback TEXT NOT NULL DEFAULT '',publication TEXT REFERENCES publications(id),UNIQUE(owner,nonce));
CREATE TABLE IF NOT EXISTS assessments(id TEXT PRIMARY KEY,draft TEXT NOT NULL REFERENCES drafts,reviewer TEXT REFERENCES desk_accounts,proposal_sha TEXT NOT NULL,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS followers(account TEXT REFERENCES desk_accounts,record TEXT REFERENCES heads,PRIMARY KEY(account,record));
CREATE TABLE IF NOT EXISTS mission_requests(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES desk_accounts,record TEXT NOT NULL,revision TEXT NOT NULL,captain TEXT NOT NULL,state TEXT NOT NULL,environment TEXT,target TEXT,mission TEXT,observed_at TEXT);
CREATE TRIGGER IF NOT EXISTS closed_draft BEFORE UPDATE ON drafts WHEN OLD.status IN ('withdrawn','closed','accepted') AND NEW.status<>OLD.status
BEGIN SELECT RAISE(ABORT,'submission already closed'); END;
DROP TRIGGER IF EXISTS accepted_draft;
CREATE TRIGGER accepted_draft BEFORE UPDATE OF status ON drafts WHEN NEW.status='accepted'
AND (OLD.status<>'review' OR NOT EXISTS (SELECT 1 FROM heads WHERE id=json_extract(OLD.proposal,'$.target.id') AND revision=json_extract(OLD.proposal,'$.target.revision')) AND NOT EXISTS (
 SELECT 1 FROM publications p,json_each(p.payload,'$.changes') c JOIN heads h
 ON h.id=json_extract(c.value,'$.id') AND h.revision=json_extract(c.value,'$.record')
 WHERE p.id=NEW.publication AND h.id=json_extract(OLD.proposal,'$.target.id')
 AND json_extract(c.value,'$.base')=json_extract(OLD.proposal,'$.target.revision')))
BEGIN SELECT RAISE(ABORT,'reviewed base revision conflict'); END;
CREATE TABLE IF NOT EXISTS watch_attempts(id TEXT PRIMARY KEY,attempted TEXT NOT NULL,last_success TEXT,error TEXT);
CREATE TABLE IF NOT EXISTS stewardship(request TEXT PRIMARY KEY REFERENCES mission_requests,steward TEXT NOT NULL REFERENCES desk_accounts,accepted_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS linked_targets(request TEXT PRIMARY KEY REFERENCES mission_requests,id TEXT NOT NULL REFERENCES heads,revision TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS draft_versions(draft TEXT REFERENCES drafts,nonce TEXT,proposal TEXT,feedback TEXT,PRIMARY KEY(draft,nonce));
CREATE TABLE IF NOT EXISTS draft_handoffs(request TEXT PRIMARY KEY REFERENCES mission_requests,proposal TEXT,state TEXT NOT NULL,reported_at TEXT NOT NULL,reporter TEXT NOT NULL REFERENCES desk_accounts);
CREATE TRIGGER IF NOT EXISTS handoff_identity BEFORE UPDATE OF proposal ON draft_handoffs
WHEN OLD.proposal IS NOT NULL AND NEW.proposal IS NOT OLD.proposal
BEGIN SELECT RAISE(ABORT,'private proposal identity conflict'); END;
CREATE TRIGGER IF NOT EXISTS closed_mission BEFORE UPDATE OF state ON mission_requests
WHEN OLD.state IN ('closed','public target linked') AND NEW.state<>OLD.state
BEGIN SELECT RAISE(ABORT,'mission request already closed'); END;
CREATE TABLE IF NOT EXISTS mission_crew(account TEXT NOT NULL REFERENCES desk_accounts,mission TEXT NOT NULL REFERENCES heads,joined_at TEXT NOT NULL,PRIMARY KEY(account,mission));
