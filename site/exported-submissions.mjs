import { insist, sha } from "./record.mjs";

export async function exportedSubmissions(
  snapshot,
  path,
  theorem,
  read = fetch,
  indexed = null,
) {
  const file = /^envs\/([0-9a-f]{7,40})\/(?:Theorems|Definitions)\/((?:hex_[0-9a-f]{2}\/hex_[0-9a-f]{2}\/)?)(?:Thm_|Def_)([^/\\?#]+)\.lean$/.exec(path);
  insist(file && !file[3].includes("..") && /^[0-9a-f]{40}$/.test(snapshot), "Invalid formal export path");
  const prefix = "https://raw.githubusercontent.com/prove2me/formalpedia/" + snapshot +
    "/envs/" + file[1] + "/Solutions/" + file[2] + "Sol_" + encodeURIComponent(file[3]);
  const returned_submissions = [];
  // The export numbers accepted solutions consecutively at a pinned commit.
  // Hash only the original Lean bytes following the provenance header.
  for (let n = 1; n <= Math.min(indexed ? indexed.length : 100, 100); n++) {
    const entry = indexed?.[n-1];
    let exported_file = prefix + (n === 1 ? "" : "_" + n) + ".lean";
    if (entry) {
      const directory = "envs/" + file[1] + "/Solutions/" + file[2];
      const basename = entry[3].slice(directory.length);
      insist(entry[3].startsWith(directory) && /^Sol_[^/\\?#]+\.lean$/u.test(basename) && !basename.includes(".."),
        "Invalid indexed solution path", 503);
      exported_file = "https://raw.githubusercontent.com/prove2me/formalpedia/" + snapshot + "/" +
        entry[3].split("/").map(encodeURIComponent).join("/");
    }
    const response = await read(exported_file, {
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 404 && !indexed)
      return {
        submission_count: returned_submissions.length,
        returned_submissions,
      };
    insist(response.ok, "Upstream solution HTTP " + response.status, 503);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const boundary = bytes.findIndex((v, i) => v === 10 && bytes[i + 1] === 10);
    insist(boundary > 0 && boundary < 16384, "Missing solution provenance");
    const header = new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(0, boundary),
    );
    const [title] = header.split("\n");
    const status = /^-- status\s*:\s*([A-Z_]+)\s+\(([^()\n]+)\)\s*$/m.exec(
      header,
    );
    const id =
      /^-- url\s*:\s*https:\/\/prove2\.me\/submissions\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\s*$/m.exec(
        header,
      )?.[1];
    // A different theorem can have the same slug as a numbered solution.
    if (title !== "-- Prove2me | solution " + n + " for " + theorem) {
      insist(
        !indexed && n > 1 && /^-- Prove2me \| solution 1 for /.test(title),
        "Solution target mismatch",
      );
      return {
        submission_count: returned_submissions.length,
        returned_submissions,
      };
    }
    insist(
      id && status && !returned_submissions.some((s) => s.id === id),
      "Invalid exported submission identity",
    );
    const exportedHash = await sha(bytes.subarray(boundary + 2));
    const author = /^-- author\s*:[ \t]*(.*)$/m.exec(header)?.[1].trim() || null;
    if (entry) insist(entry[0]===id && entry[2]===exportedHash && entry[4]===status[1] && entry[5]===status[2] && (entry[6] || null)===author, "Indexed solution differs from export",503);
    returned_submissions.push({
      id,
      url: "https://prove2.me/submissions/" + id,
      exported_file,
      author,
      raw_status: status[1],
      proof_type: status[2],
      ...(entry ? {solution_sha256:entry[1]} : file[2] ? {} : {solution_sha256:exportedHash}),
      exported_sha256: exportedHash,
    });
  }
  return { ...(indexed ? {submission_count:indexed.length} : {}), returned_submissions };
}

// A newly exported theorem has a public statement path before Atlas has search
// offsets for that generation. Confirm the identity in its own provenance header.
export async function exportedTheorem(
  generation,
  environment,
  name,
  expectedId = null,
  read = fetch,
  indexed = null,
) {
  insist(
    /^[0-9a-f]{40}$/.test(generation.snapshot) &&
      /^[0-9a-f]{7,40}$/.test(environment.dir) &&
      /^[0-9a-f]{40}$/.test(environment.mathlib_rev) &&
      environment.mathlib_rev.startsWith(environment.dir),
    "Invalid upstream environment",
    503,
  );
  insist(
    typeof name === "string" &&
      name.length > 0 &&
      name.length <= 300 &&
      !/[\/\\?#\u0000-\u001f]/u.test(name) &&
      !name.includes(".."),
    "Invalid Lean name",
    400,
  );
  const slug = name.replaceAll(".", "_");
  const path = indexed?.[4] || ("envs/" + environment.dir + "/Theorems/Thm_" + slug + ".lean");
  const source = "https://raw.githubusercontent.com/prove2me/formalpedia/" + generation.snapshot + "/" +
    path.split("/").map(encodeURIComponent).join("/");
  const response = await read(source, { signal: AbortSignal.timeout(15000) });
  if (response.status === 404 && !indexed) return null;
  insist(response.ok, "Upstream theorem unavailable", 503);
  const header = (await response.text()).split("\n\n", 1)[0];
  const id = header.match(
    /^-- url\s*:\s*https:\/\/prove2\.me\/theorems\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\s*$/m,
  )?.[1];
  const status = header.match(/^-- status\s*:\s*(.+)$/m)?.[1].trim();
  if (
    header.match(/^-- name\s*:\s*(.+)$/m)?.[1].trim() !== name ||
    (expectedId && expectedId !== id)
  )
    { insist(!indexed, "Indexed target identity differs",503); return null; }
  insist(id && status, "Missing theorem provenance", 503);
  if (indexed) insist(indexed[3] === status, "Indexed target status differs", 503);
  return {
    id,
    theorem: name,
    environment: environment.mathlib_rev,
    status,
    source,
    snapshot: generation.snapshot,
    generated_at: generation.generated_at,
    ...(await exportedSubmissions(generation.snapshot, path, name, read, indexed?.[5])),
  };
}
