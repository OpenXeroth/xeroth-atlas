import { first, hex, insist, sha, sql, words } from "./record.mjs";
import { broadField } from "./referee-fields.mjs";

// A control is registered against its owner's exact desk preview before submission.
// There is no flag in the contributor form, public record or referee's queue.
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

export async function registerControl(env,data) {
  insist(hex(data.owner_key) && hex(data.revision),"Supply the control author's key and its exact preview",422);
  insist(["monitor","requalification"].includes(data.kind) && ["accept","reject"].includes(data.expected),"Invalid control rubric",422);
  const field=broadField(words(data.field,"field",120)), evidence=words(data.evidence,"independently checked answer and evidence",5000);
  await prepareControls(env);
  const key=await sha(data.owner_key);
  await sql(env,`INSERT INTO review_controls(owner,revision,field,kind,expected,evidence)
    SELECT a.id,?,?,?,?,? FROM desk_accounts a WHERE a.key_hash=? AND a.disabled=0 AND a.role='contributor'
      AND NOT EXISTS(SELECT 1 FROM drafts d WHERE d.owner=a.id AND d.nonce=?)
    ON CONFLICT(owner,revision) DO NOTHING`,data.revision,field,data.kind,data.expected,evidence,key,data.revision).run();
  const row=await first(env,`SELECT c.field,c.kind,c.expected,c.evidence FROM review_controls c JOIN desk_accounts a ON a.id=c.owner
    WHERE a.key_hash=? AND c.revision=?`,key,data.revision);
  insist(row && row.field===field && row.kind===data.kind && row.expected===data.expected && row.evidence===evidence,"Control must be registered by its owner before submission",409);
  return {revision:data.revision};
}

// Whether a report judged a planted item correctly. A reviewer who quotes the planted sentence has found it, so the
// item's evidence quotes that sentence in full.
export const judgedControl=(report,control)=>`CASE WHEN COALESCE(json_array_length(${report}.body,'$.corrections'),0)=0 THEN json_extract(${report}.body,'$.verdict')=${control}.expected
        ELSE ${control}.expected='reject' AND EXISTS(SELECT 1 FROM json_each(${report}.body,'$.corrections') q WHERE instr(${control}.evidence,json_extract(q.value,'$.sentence'))>0) END`;
// These statements share the transaction that seals the second report. Earlier
// reports cannot change standing or reveal which item has a precommitted answer.
export function scoreControls(env,draft,revision) {
  return [
    sql(env,`INSERT INTO control_scores(reviewer,draft,revision,field,kind,expected,correct,commitment)
      SELECT a.reviewer,a.draft,a.revision,c.field,c.kind,c.expected,${judgedControl("a","c")},a.commitment
      FROM referee_assignments a JOIN drafts d ON d.id=a.draft AND d.nonce=a.revision
      JOIN review_controls c ON c.owner=d.owner AND c.revision=d.nonce
      WHERE a.draft=? AND a.revision=? AND (SELECT COUNT(commitment) FROM referee_assignments WHERE draft=? AND revision=?)=2
      AND (c.kind='monitor' OR EXISTS(SELECT 1 FROM review_holds h WHERE h.cleared_score IS NULL
        AND h.reviewer=a.reviewer AND h.field=c.field AND a.assigned_at>=h.held_at))
      ORDER BY a.seat ON CONFLICT(reviewer,draft,revision) DO NOTHING`,draft,revision,draft,revision),
    sql(env,`INSERT INTO review_holds(reviewer,field,since_score)
      SELECT reviewer,field,sequence FROM control_scores s WHERE draft=? AND revision=? AND kind='monitor' AND correct=0
        AND NOT EXISTS(SELECT 1 FROM review_holds h WHERE h.reviewer=s.reviewer AND h.field=s.field
          AND (h.cleared_score IS NULL OR h.cleared_score>=s.sequence))
      ON CONFLICT DO NOTHING`,draft,revision),
    // Assess non-overlapping ten-item sets after a missed control. Both valid and
    // faulty cases must occur. Correctly judging normal work cannot clear a hold.
    sql(env,`UPDATE review_holds AS h SET cleared_score=(SELECT MAX(sequence) FROM control_scores WHERE reviewer=h.reviewer AND field=h.field)
      WHERE cleared_score IS NULL AND EXISTS(SELECT 1 FROM control_scores s WHERE s.draft=? AND s.revision=?
        AND s.reviewer=h.reviewer AND s.field=h.field AND s.kind='requalification')
      AND (SELECT COUNT(*) FROM control_scores s WHERE s.reviewer=h.reviewer AND s.field=h.field
        AND s.kind='requalification' AND s.sequence>h.since_score)%10=0
      AND (SELECT COUNT(*)=10 AND SUM(correct)>=9 AND COUNT(DISTINCT expected)=2 FROM
        (SELECT s.correct,s.expected FROM control_scores s WHERE s.reviewer=h.reviewer AND s.field=h.field
          AND s.kind='requalification' AND s.sequence>h.since_score ORDER BY s.sequence DESC LIMIT 10))`,draft,revision),
  ];
}
