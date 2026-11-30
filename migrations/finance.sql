-- Approvals of paid tasks, bound to the reviewed submission revision and the researcher paid.
CREATE TABLE IF NOT EXISTS research_award_outbox (
  award TEXT PRIMARY KEY,
  beneficiary TEXT NOT NULL,
  units TEXT NOT NULL,
  role TEXT NOT NULL,
  revision TEXT NOT NULL,
  assessment TEXT NOT NULL,
  publication TEXT,
  delivered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS undelivered_research_awards ON research_award_outbox(delivered,award);
