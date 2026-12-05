import {canonical, first, hex, insist} from "./record.mjs";

// Each comparison uses the same submitted bytes in a second replay against an
// independently archived theorem. A matching name alone cannot establish this.
export async function prerequisiteReplays(env, proposal, checks, items) {
  if (items === undefined) return [];
  const pins = proposal.milestone?.prerequisites ?? [];
  insist(Array.isArray(items) && items.length > 0 && items.length <= pins.length * checks.length,
    "Unexpected prerequisite replay evidence", 409);
  const seen = new Set(), verified = [];
  for (const item of items) {
    const pin = pins.find(p => canonical(p) === canonical(item.prerequisite));
    const proof = checks.find(p => p.solution_sha256 === item.solution_sha256);
    insist(pin && proof?.direct_references?.proof_theorems?.names.includes(item.theorem) &&
      typeof item.build === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.build) &&
      hex(item.result_sha256), "The submitted proof did not name this registered prerequisite", 409);
    const prior = await first(env, `SELECT r.body AS record, v.body AS decision FROM revisions r
      JOIN publications p ON p.seq=r.seq AND p.archived=1 JOIN revisions v ON v.seq=r.seq AND v.kind='review_decision'
      WHERE r.id=? AND r.revision=? AND r.kind='investigation'
        AND json_extract(v.body,'$.content.target.id')=r.id AND json_extract(v.body,'$.content.target.revision')=r.revision
        AND json_extract(v.body,'$.content.referee_round.verdict')='accept'`, pin.id, pin.revision);
    const milestone = prior && JSON.parse(prior.record).content.milestone;
    const target = milestone?.pack?.body?.fixed_theorem;
    insist(milestone?.id === pin.milestone && target?.theorem === item.theorem && target.sha256 === item.challenge_sha256 &&
      target.toolchain_image === proof.toolchain_image, "The earlier accepted theorem or environment differs", 409);
    const key = canonical([pin,proof.solution_sha256]);
    insist(!seen.has(key), "Duplicate prerequisite comparison", 409);
    seen.add(key);
    const row = {prerequisite:pin, theorem:item.theorem, challenge_sha256:target.sha256,
      solution_sha256:proof.solution_sha256, build:item.build, result_sha256:item.result_sha256, status:item.status};
    if (item.status === "verified") {
      const earlier = JSON.parse(prior.decision).content.referee_round.kernel_replay?.checks ?? [];
      insist(hex(item.challenge_export_sha256) && hex(item.solution_export_sha256) && earlier.some(c =>
        c.theorem === target.theorem && c.challenge_sha256 === target.sha256 && c.toolchain_image === target.toolchain_image &&
        c.challenge_export_sha256 === item.challenge_export_sha256), "Prerequisite replay differs from its archived kernel check", 409);
      Object.assign(row,{challenge_export_sha256:item.challenge_export_sha256, solution_export_sha256:item.solution_export_sha256});
    } else {
      insist(item.status === "unestablished", "Unknown prerequisite comparison outcome", 409);
    }
    insist(canonical(row) === canonical(item), "Unexpected fields in prerequisite replay", 409);
    verified.push(row);
  }
  return verified.sort((a,b) => a.prerequisite.id.localeCompare(b.prerequisite.id) || a.solution_sha256.localeCompare(b.solution_sha256));
}
