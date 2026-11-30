// One scheduled job owns the test signer. A named qualification temporarily takes priority over settlement.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(os.homedir(), ".config/xeroth-atlas/sepolia");
const request = path.join(dir, "pending-qualification.json");
const run = (script, args = [], env = {}) =>
  execFileSync(
    process.execPath,
    [path.join(site, "finance", script), ...args],
    {
      stdio: "inherit",
      cwd: site,
      env: { ...process.env, ...env },
      timeout: 2 * 3600000,
    },
  );
if (fs.existsSync(path.join(dir, "settlement", "PAUSED"))) process.exit(0);
if (!fs.existsSync(request)) {
  run("settle.mjs", ["--only-pending"]);
} else {
  const task = JSON.parse(fs.readFileSync(request, "utf8"));
  if (
    !/^[a-z0-9-]{3,60}$/.test(task.run) ||
    !Number.isFinite(Date.parse(task.after))
  )
    throw Error("Invalid Sepolia qualification request");
  if (Date.now() < Date.parse(task.after)) process.exit(0);
  const status = await fetch(
    "https://atlas-sepolia.xeroth.ai/api/v1/finance/status",
    { signal: AbortSignal.timeout(15000) },
  );
  if (!status.ok) process.exit(0);
  if ((await status.json()).chainId !== 84532)
    throw Error("Incorrect test chain");
  const proof = path.join(dir, "rehearsals", task.run, "verified-journey.json");
  if (!fs.existsSync(proof))
    run("rehearse.mjs", [], { ATLAS_SEPOLIA_RUN: task.run });
  run("verify-journey.mjs", [proof]);
  run("check-restore.mjs", ["--public"]);
  run("check-owner.mjs");
  const complete = path.join(
    path.dirname(proof),
    "qualification-complete.json",
  );
  fs.writeFileSync(
    complete,
    JSON.stringify(
      { run: task.run, verified: new Date().toISOString(), chainId: 84532 },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  fs.unlinkSync(request);
}
