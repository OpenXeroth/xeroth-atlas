import {first,sql} from "./record.mjs";

// A hold suspends normal work. Only a fresh calibration assignment in the field
// of an active hold can continue. Reports already sealed remain in the record.
export function suspendedSeat(table) {
  const held = `h.reviewer=${table}.reviewer AND h.cleared_score IS NULL`;
  const anyHold = `EXISTS(SELECT 1 FROM review_holds h WHERE ${held})`;
  if (table==="senior_reviews") return anyHold;
  return `${anyHold} AND NOT EXISTS(
    SELECT 1 FROM drafts d JOIN review_controls c ON c.owner=d.owner AND c.revision=d.nonce
    JOIN review_holds h ON ${held} AND h.field=c.field
    WHERE d.id=${table}.draft AND d.nonce=${table}.revision AND c.kind='requalification'
      AND ${table}.assigned_at>=h.held_at)`;
}

export async function installStandingRelease(env) {
  const trigger="release_unsealed_reviews_on_hold_v2";
  if (await first(env,"SELECT name FROM sqlite_master WHERE type='trigger' AND name=?",trigger)) return;
  const tables=["referee_assignments","senior_reviews"];
  const clear=(table,scope)=>`DELETE FROM ${table}
    WHERE ${scope} commitment IS NULL
    ${table==="referee_assignments"?"AND NOT EXISTS(SELECT 1 FROM referee_companions c WHERE c.draft=referee_assignments.draft AND c.revision=referee_assignments.revision AND c.commitment IS NOT NULL)":""} AND EXISTS(
      SELECT 1 FROM drafts d WHERE d.id=${table}.draft AND d.nonce=${table}.revision
      AND d.status IN ('received','screening','review'))
    AND ${suspendedSeat(table)}`;
  await env.DB.batch([
    sql(env,"DROP TRIGGER IF EXISTS release_unsealed_reviews_on_hold_v1"),
    sql(env,`CREATE TRIGGER IF NOT EXISTS ${trigger} AFTER INSERT ON review_holds
      WHEN NEW.cleared_score IS NULL BEGIN
      ${tables.map(t=>clear(t,"reviewer=NEW.reviewer AND ")+";").join("\n")}
      END`),
    ...tables.map(t=>sql(env,clear(t,"")))
  ]);
}
