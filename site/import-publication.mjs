import { checkSourcePassage } from "./source-passage.mjs";
import { checker as numericalChecker, checkNumericalArtifact } from "./numerical-evidence.mjs";
import validators from "./.generated/validators.cjs";
import { canonical, sha, hex, insist, bytes, demand } from "./record.mjs";
import { immutable, publish, flush } from "./publication.mjs";
export function verifyRecord(r, base, status) {
  insist(
    validators.record(r) && validators.status(status),
    "Invalid public record or status schema",
  );
  insist(
    status.origin === r.content.provenance.origin &&
      bytes(canonical(r)).length <= 262144,
    "Invalid record origin or size",
  );
  if (status.origin === "native_atlas")
    allowedText("explanation", r.content.body);
  // Stricter than atlas/archive.py: a bundle sent to this address always gives a reason.
  insist(
    !base ||
      (hex(base) &&
        r.content.supersedes.some((s) => s.id === r.id && s.revision === base)),
    "Missing reasoned supersession",
  );
}
export function allowedText(purpose, text) {
  demand(
    !text.includes("\0") &&
      !/^\s*\[/.test(text) &&
      !/(^|\n)\s*[-+\d.eE]+(?:[,\t]\s*[-+\d.eE]+){2,}/.test(text),
    "attachment_holds_dataset", "attachment", null,
  );
  if (purpose === "checker_receipt") {
    const parsed = JSON.parse(text);
    if (["atlas.source-passage/1","atlas.source-passage/2"].includes(parsed.checker)) return checkSourcePassage(parsed);
    if (parsed.checker===numericalChecker) return checkNumericalArtifact(parsed);
    if (parsed.checker === "xeroth-atlas-kernel/1") {
      insist(validators.replayReceipt(parsed), "Invalid replay receipt");
      return;
    }
    const permitted = [
      "theorem",
      "theorem_id",
      "submission_id",
      "contributor",
      "accepted_at",
      "mathlib",
      "toolchain",
      "preamble",
      "statement",
      "solution_sha256",
    ];
    insist(
      parsed && Object.keys(parsed).every((k) => permitted.includes(k)),
      "Unexpected receipt fields",
    );
  } else if (purpose === "calculation")
    demand(!/^\s*\{/.test(text), "attachment_holds_dataset", "attachment", null);
  else if (purpose === "explanation" || purpose === "output")
    demand(!/^\s*\{/.test(text) && !looksTabular(text), "attachment_holds_dataset", "attachment", null);
  else
    demand(/^(?:import |(?:noncomputable )?(?:def|theorem|lemma) )/m.test(text), "attachment_not_lean_source", "attachment", null);
}
export async function internalPublication(req, env) {
  const reader = req.body.getReader();
  let length = 0,
    parts = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    insist(length <= 20 * 1024 * 1024, "Bundle too large", 413);
    parts.push(value);
  }
  const text = await new Blob(parts).text(),
    b = JSON.parse(text);
  insist(canonical(b) === text, "Use canonical JSON bytes with unique keys");
  const { manifest, records, files } = b;
  insist(
    Object.keys(b).sort().join(",") === "files,manifest,records" &&
      Object.keys(manifest).sort().join(",") ===
        "changes,observations,schema_version" &&
      manifest.schema_version === "1.0",
    "Unsupported bundle",
  );
  insist(
    records.length === manifest.changes.length && records.length <= 64,
    "Invalid change set",
  );
  const changes = [],
    verified = new Map();
  for (const [i, r] of records.entries()) {
    const { base, record, status } = manifest.changes[i];
    insist(record === r.revision, "Wrong revision");
    verifyRecord(r, base, status);
    for (const a of r.content.artifacts) {
      insist(files[a.sha256] && a.bytes <= 2 * 1024 * 1024, "Missing artifact");
      const raw = Uint8Array.from(atob(files[a.sha256]), (c) =>
        c.charCodeAt(0),
      );
      insist(
        raw.length === a.bytes && (await sha(raw)) === a.sha256,
        "Changed artifact",
      );
      await allowedText(
        a.purpose,
        new TextDecoder("utf-8", { fatal: true }).decode(raw),
      );
      verified.set(a.sha256, raw);
    }
    changes.push({ r, status, base });
  }
  insist(
    verified.size === Object.keys(files).length,
    "Unreferenced attachment",
  );
  for (const obs of manifest.observations)
    insist(validators.observation(obs), "Invalid upstream observation");
  for (const [h, data] of verified)
    await immutable(
      env.STAGING,
      "objects/sha256/" + h.slice(0, 2) + "/" + h,
      data,
    );
  const id = await publish(
    env,
    changes,
    manifest.observations,
    await sha(canonical(manifest)),
  );
  await flush(env);
  return { publication: id };
}


function looksTabular(text){
  let run=0, previous=0;
  for(const line of text.split(/\r?\n/)){
    const columns=line.length<=600 && line.includes(",") ? [...line.matchAll(/(?:^|,)(?:"(?:[^"]|"")*"|[^",]*)/g)].length : 0;
    run=columns>=3 && columns===previous ? run+1 : 1;
    previous=columns;
    if(columns>=3 && run>=4)return true;
  }
  return false;
}
