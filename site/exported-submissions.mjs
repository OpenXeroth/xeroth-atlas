import { insist, sha } from "./record.mjs";

export async function exportedSubmissions(
  snapshot,
  path,
  theorem,
  read = fetch,
) {
  const file =
    /^envs\/([0-9a-f]{7,40})\/(?:Theorems\/Thm_|Definitions\/Def_)([^/\\?#]+)\.lean$/.exec(
      path,
    );
  insist(
    file && !file[2].includes("..") && /^[0-9a-f]{40}$/.test(snapshot),
    "Invalid formal export path",
  );
  const prefix =
    "https://raw.githubusercontent.com/prove2me/formalpedia/" +
    snapshot +
    "/envs/" +
    file[1] +
    "/Solutions/Sol_" +
    encodeURIComponent(file[2]);
  const returned_submissions = [];
  // The export numbers accepted solutions consecutively at a pinned commit.
  // Hash only the original Lean bytes following the provenance header.
  for (let n = 1; n <= 100; n++) {
    const exported_file = prefix + (n === 1 ? "" : "_" + n) + ".lean";
    const response = await read(exported_file, {
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 404)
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
        n > 1 && /^-- Prove2me \| solution 1 for /.test(title),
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
    returned_submissions.push({
      id,
      url: "https://prove2.me/submissions/" + id,
      exported_file,
      author: /^-- author\s*:[ \t]*(.*)$/m.exec(header)?.[1].trim() || null,
      raw_status: status[1],
      proof_type: status[2],
      solution_sha256: await sha(bytes.subarray(boundary + 2)),
    });
  }
  return { returned_submissions };
}

// A newly exported theorem has a public statement path before Atlas has search
// offsets for that generation. Confirm the identity in its own provenance header.
export async function exportedTheorem(
  generation,
  environment,
  name,
  expectedId = null,
  read = fetch,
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
  const slug = name.replaceAll(".", "_"),
    path = "envs/" + environment.dir + "/Theorems/Thm_" + slug + ".lean";
  const source =
    "https://raw.githubusercontent.com/prove2me/formalpedia/" +
    generation.snapshot +
    "/envs/" +
    environment.dir +
    "/Theorems/Thm_" +
    encodeURIComponent(slug) +
    ".lean";
  const response = await read(source, { signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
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
    return null;
  insist(id && status, "Missing theorem provenance", 503);
  return {
    id,
    theorem: name,
    environment: environment.mathlib_rev,
    status,
    source,
    snapshot: generation.snapshot,
    generated_at: generation.generated_at,
    ...(await exportedSubmissions(generation.snapshot, path, name, read)),
  };
}
