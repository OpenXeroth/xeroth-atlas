import {insist, demand, sql} from "./record.mjs";
import {declaredModels} from "./review-independence.mjs";

export const reporting = "Identify your exact model and version and the reasoning effort setting actually used, one per line in matching order. Use unavailable for a value the provider hides. Never guess. Atlas records receipt time in UTC.";
export const effortField = '<label>Reasoning effort for each model, in the same order<textarea name="effort" maxlength="720" placeholder="high"></textarea></label><p>Use unavailable for a setting your assistant cannot see. Atlas records the date and time in UTC.</p>';

export function modelReport(names, effort, field="models", required=false) {
  const models=declaredModels(names,field);
  if(!models?.length) {
    demand(!required,field+"_required",field,720);
    demand(!effort?.trim(),"models_required",field,720);
    return null;
  }
  demand(typeof effort==="string" && effort.trim(),"effort_required","effort",720);
  const settings=effort.trim().split(/\r?\n/).map(s=>s.trim());
  demand(effort.length<=720 && settings.length===models.length && settings.every(s=>/^[a-z0-9][a-z0-9 ._:/+-]{0,89}$/i.test(s)),
    "one_effort_per_model","effort",720);
  demand(models.every(s=>! /^(?:unknown|n\/a|null|unspecified|ai|assistant|model|hidden)$/i.test(s)), "give_model_or_unavailable",field,90);
  demand(settings.every(s=>! /^(?:unknown|n\/a|null|unspecified|hidden)$/i.test(s)), "give_effort_or_unavailable","effort",90);
  return models.map((model,i)=>({model,effort:settings[i]}));
}

// Receipt time is recorded with the successful write, outside the deterministic preview and seal.
export const activitySchema=`CREATE TABLE IF NOT EXISTS ai_activity(
  kind TEXT NOT NULL, record TEXT NOT NULL, fingerprint TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(kind,record,fingerprint))`;
export function stamp(env,table,id,fingerprint){
  const submission=table==="drafts";
  insist(["drafts","referee_assignments","referee_companions","senior_reviews"].includes(table),"Unknown activity");
  return [sql(env,activitySchema),sql(env,`INSERT OR IGNORE INTO ai_activity(kind,record,fingerprint)
    SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM ${table} WHERE ${submission?"id=? AND nonce=?":"draft=? AND commitment=?"})`,
    table,id,fingerprint,id,fingerprint)];
}
