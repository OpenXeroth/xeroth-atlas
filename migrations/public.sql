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
CREATE UNIQUE INDEX IF NOT EXISTS publication_request ON publications(json_extract(payload,'$.request'));
CREATE TRIGGER IF NOT EXISTS publication_parent BEFORE INSERT ON publications
WHEN json_extract(NEW.payload,'$.parent') IS NOT (SELECT id FROM publications ORDER BY seq DESC LIMIT 1)
BEGIN SELECT RAISE(ABORT,'publication checkpoint conflict'); END;
CREATE TRIGGER IF NOT EXISTS reviewed_base BEFORE INSERT ON revisions
WHEN (SELECT json_extract(c.value,'$.base') FROM publications p,json_each(p.payload,'$.changes') c
      WHERE p.seq=NEW.seq AND json_extract(c.value,'$.id')=NEW.id)
 IS NOT (SELECT revision FROM heads WHERE id=NEW.id)
BEGIN SELECT RAISE(ABORT,'reviewed base revision conflict'); END;

-- Confirmed error and dependency views begin
CREATE INDEX IF NOT EXISTS error_reports_by_publication ON revisions(seq)
WHERE kind='investigation' AND json_type(body,'$.content.error_report')='object';

-- A result and the decision about it share their publication, and most pages look one up from the other.
CREATE INDEX IF NOT EXISTS revisions_by_publication ON revisions(seq);

-- A proof that was divided into lemmas is recorded as completed once.
CREATE UNIQUE INDEX IF NOT EXISTS completed_plans
ON revisions(json_extract(body,'$.content.completed_proof_plan.plan.id'),json_extract(body,'$.content.completed_proof_plan.plan.revision'))
WHERE kind='investigation' AND json_type(body,'$.content.completed_proof_plan')='object';

DROP VIEW IF EXISTS confirmed_error_impacts;
CREATE VIEW confirmed_error_impacts AS
WITH RECURSIVE impacts(id,revision,source_id,source_revision,report_id,report_revision,report_seq) AS (
    SELECT e.target,e.consumed,e.target,e.consumed,r.id,r.revision,r.seq
    FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1
    JOIN relations e ON e.id=r.id AND e.revision=r.revision AND e.type='explores'
    WHERE r.kind='investigation' AND json_type(r.body,'$.content.error_report')='object'
      AND e.target=json_extract(r.body,'$.content.error_report.target.id')
      AND e.consumed=json_extract(r.body,'$.content.error_report.target.revision')
      AND (json_type(p.payload,'$.uncertified_review')='object' OR EXISTS(SELECT 1 FROM json_each(p.payload,'$.certificate_contributions')))
      AND EXISTS(SELECT 1 FROM revisions decision WHERE decision.seq=r.seq AND decision.kind='review_decision'
        AND json_extract(decision.body,'$.content.target.id')=r.id
        AND json_extract(decision.body,'$.content.target.revision')=r.revision
        AND json_extract(decision.body,'$.content.referee_round.verdict')='accept'
        AND (SELECT COUNT(DISTINCT json_extract(j.value,'$.commitment'))
             FROM json_each(decision.body,'$.content.referee_round.error_reviews') j
             WHERE json_extract(j.value,'$.outcome')='confirmed'
             AND json_extract(j.value,'$.sha256')=json_extract(r.body,'$.content.error_report.sha256'))=2)
    UNION
    SELECT e.id,e.revision,i.source_id,i.source_revision,i.report_id,i.report_revision,i.report_seq
    FROM impacts i JOIN relations e ON e.target=i.id AND e.consumed=i.revision
    WHERE e.type IN ('requires','uses_definition','defines','formalizes','reduces_to','supports','equivalent_to','proves','disproves')
)
SELECT * FROM impacts;

DROP VIEW IF EXISTS qualified_heads;
CREATE VIEW qualified_heads AS
WITH RECURSIVE stale(id,revision) AS (
    SELECT e.id,e.revision FROM relations e JOIN heads h ON h.id=e.target
    WHERE h.revision<>e.consumed AND e.type NOT IN ('cites','related_to','supersedes','motivates','corrects','upstream_import')
    UNION
    SELECT e.id,e.revision FROM relations e JOIN stale s ON e.target=s.id AND e.consumed=s.revision
    WHERE e.type NOT IN ('cites','related_to','supersedes','motivates','corrects','upstream_import')
),
impacts(id,revision,source_id,source_revision,report_id,report_revision,report_seq) AS (
    SELECT e.target,e.consumed,e.target,e.consumed,r.id,r.revision,r.seq
    FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1
    JOIN relations e ON e.id=r.id AND e.revision=r.revision AND e.type='explores'
    WHERE r.kind='investigation' AND json_type(r.body,'$.content.error_report')='object'
      AND e.target=json_extract(r.body,'$.content.error_report.target.id')
      AND e.consumed=json_extract(r.body,'$.content.error_report.target.revision')
      AND (json_type(p.payload,'$.uncertified_review')='object' OR EXISTS(SELECT 1 FROM json_each(p.payload,'$.certificate_contributions')))
      AND EXISTS(SELECT 1 FROM revisions decision WHERE decision.seq=r.seq AND decision.kind='review_decision'
        AND json_extract(decision.body,'$.content.target.id')=r.id
        AND json_extract(decision.body,'$.content.target.revision')=r.revision
        AND json_extract(decision.body,'$.content.referee_round.verdict')='accept'
        AND (SELECT COUNT(DISTINCT json_extract(j.value,'$.commitment'))
             FROM json_each(decision.body,'$.content.referee_round.error_reviews') j
             WHERE json_extract(j.value,'$.outcome')='confirmed'
             AND json_extract(j.value,'$.sha256')=json_extract(r.body,'$.content.error_report.sha256'))=2)
    UNION
    SELECT e.id,e.revision,i.source_id,i.source_revision,i.report_id,i.report_revision,i.report_seq
    FROM impacts i JOIN relations e ON e.target=i.id AND e.consumed=i.revision
    WHERE e.type IN ('requires','uses_definition','defines','formalizes','reduces_to','supports','equivalent_to','proves','disproves')
)
SELECT * FROM stale UNION SELECT id,revision FROM impacts;
-- Confirmed error and dependency views end
