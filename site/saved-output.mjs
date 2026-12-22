import {canonical,first,sha} from "./record.mjs";

// A pre-output attachment can be recognised without guessing its language or
// trusting its filename. Its entire content must match a different program's
// independently captured stdout, including whitespace. An exit failure never qualifies.
export function savedOutputs(receipt){
  return receipt.checks.filter(c=>c.status==="did_not_run" && receipt.checks.some(run=>
    run.file!==c.file && run.status==="succeeded" && run.exit===0 && run.stdout_bytes>0 &&
    run.stdout_sha256===c.file)).map(c=>c.file);
}

// The old form offered "Calculation code or output". Only a completed,
// server-timed check of this exact revision before Python-only intake is
// evidence of that workflow. A missed execution or a failed run is never a report.
export async function legacyReports(env,draft,p,receipt,excerpts){
  if(!p.milestone || p.experiment || p.printed_number || p.calculation_replay ||
     p.circle_replay || p.milestone.pack?.body.calculation_interface || !receipt?.checks)return null;
  const verified=savedOutputs(receipt);
  const files=receipt.checks.filter(c=>c.status==="did_not_run" && !verified.includes(c.file)).map(c=>c.file).sort();
  if(!files.length || !receipt.checks.some(c=>c.status==="succeeded" && c.exit===0 && c.stdout_bytes>0)
    || receipt.checks.some(c=>c.status==="failed") ||
    !files.every(h=>/^not Python: invalid (?:decimal literal|syntax) /.test(excerpts?.[h]?.detail||excerpts?.[h]||"")))return null;
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='submission_checks_v2'"))return null;
  const old=await first(env,`SELECT 1 FROM submission_checks_v2 WHERE draft=? AND nonce=?
    AND status='completed' AND due>0 AND due<unixepoch('2026-12-15')`,draft.id,draft.nonce);
  if(!old)return null;
  return {files,digest:await sha(canonical([draft.id,draft.nonce,files]))};
}

export const reportNotice=reports=>"The original upload form grouped calculation code and output. Inspect every listed file. "
  +"Confirm only if ALL are plain output reports, with no source code or failed programs. "
  +"These files were not executed or verified as exact stdout. Check the scientific claims independently. "
  +"If uncertain, leave the assignment open. Files: "+reports.files.join(", ");
