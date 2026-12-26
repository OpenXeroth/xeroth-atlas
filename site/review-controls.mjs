import { sql, plantAccount } from "./record.mjs";

// The answer to each copy with a known fault in it, kept apart from the copy (see planted-faults.mjs). Nothing in the
// contributor form, the public record or a referee's queue says that a submission is one.
export const controlTables = [
  `CREATE TABLE IF NOT EXISTS review_controls(
    owner TEXT NOT NULL REFERENCES desk_accounts(id), revision TEXT NOT NULL,
    field TEXT NOT NULL COLLATE NOCASE, kind TEXT NOT NULL CHECK(kind IN ('monitor','requalification')),
    expected TEXT NOT NULL CHECK(expected IN ('accept','reject')), evidence TEXT NOT NULL,
    PRIMARY KEY(owner,revision))`,
  `CREATE TABLE IF NOT EXISTS control_scores(
    sequence INTEGER PRIMARY KEY, reviewer TEXT NOT NULL REFERENCES desk_accounts(id), draft TEXT NOT NULL REFERENCES drafts(id),
    revision TEXT NOT NULL, field TEXT NOT NULL COLLATE NOCASE, kind TEXT NOT NULL,
    expected TEXT NOT NULL, correct INTEGER NOT NULL, commitment TEXT UNIQUE NOT NULL,
    UNIQUE(reviewer,draft,revision))`,
  `CREATE TABLE IF NOT EXISTS review_holds(
    reviewer TEXT NOT NULL REFERENCES desk_accounts(id), field TEXT NOT NULL COLLATE NOCASE,
    since_score INTEGER NOT NULL, held_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), cleared_score INTEGER, PRIMARY KEY(reviewer,field,since_score))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS active_review_hold ON review_holds(reviewer,field) WHERE cleared_score IS NULL`,
  `CREATE TRIGGER IF NOT EXISTS private_control_revision BEFORE UPDATE OF nonce ON drafts
    WHEN NEW.nonce<>OLD.nonce AND EXISTS(SELECT 1 FROM review_controls WHERE owner=OLD.owner AND revision=OLD.nonce)
    BEGIN SELECT RAISE(ABORT,'Training revision is frozen'); END`,
  `CREATE TRIGGER IF NOT EXISTS private_control_publication BEFORE UPDATE OF status ON drafts
    WHEN NEW.status='accepted' AND EXISTS(SELECT 1 FROM review_controls WHERE owner=OLD.owner AND revision=OLD.nonce)
    BEGIN SELECT RAISE(ABORT,'Training submission cannot be published'); END`,
];

export async function prepareControls(env) {
  // Define the tables before preparing statements that refer to them. D1 and
  // local SQLite differ in when prepared statements resolve their references.
  await env.DB.batch(controlTables.slice(0,3).map(q=>sql(env,q)));
  await env.DB.batch(controlTables.slice(3).map(q=>sql(env,q)));
}

// Automated plants are scored against the discrepancy after sealing.
export const judgedControl=(report,control)=>`CASE WHEN ${control}.owner='${plantAccount}' THEN
        CASE WHEN json_extract(${report}.body,'$.verdict')='accept' AND COALESCE(json_array_length(${report}.body,'$.corrections'),0)=0 THEN 0 ELSE -1 END
        WHEN COALESCE(json_array_length(${report}.body,'$.corrections'),0)=0 THEN json_extract(${report}.body,'$.verdict')=${control}.expected
        ELSE ${control}.expected='reject' AND EXISTS(SELECT 1 FROM json_each(${report}.body,'$.corrections') q WHERE instr(${control}.evidence,json_extract(q.value,'$.sentence'))>0) END`;
// These statements share the transaction that seals the second report. Earlier
// reports cannot change standing or reveal which item has a precommitted answer. A referee who misses the fault reviews
// nothing more in that subject until they have passed the assessment again.
export function scoreControls(env,draft,revision) {
  return [
    sql(env,`INSERT INTO control_scores(reviewer,draft,revision,field,kind,expected,correct,commitment)
      SELECT a.reviewer,a.draft,a.revision,c.field,c.kind,c.expected,${judgedControl("a","c")},a.commitment
      FROM referee_assignments a JOIN drafts d ON d.id=a.draft AND d.nonce=a.revision
      JOIN review_controls c ON c.owner=d.owner AND c.revision=d.nonce
      WHERE a.draft=? AND a.revision=? AND (SELECT COUNT(commitment) FROM referee_assignments WHERE draft=? AND revision=?)=2
      ORDER BY a.seat ON CONFLICT(reviewer,draft,revision) DO NOTHING`,draft,revision,draft,revision),
    sql(env,`INSERT INTO review_holds(reviewer,field,since_score)
      SELECT reviewer,field,sequence FROM control_scores s WHERE draft=? AND revision=? AND correct=0
        AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=s.reviewer AND h.field=s.field
          AND (h.cleared_score IS NULL OR h.cleared_score>=s.sequence))
      ON CONFLICT DO NOTHING`,draft,revision),
  ];
}
