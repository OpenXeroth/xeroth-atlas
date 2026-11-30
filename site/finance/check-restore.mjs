// Reconstruct balances from the private journal in a separate, read-only SQLite database.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const live = process.argv.includes("--public");
const base = live ? "https://atlas-sepolia.xeroth.ai" : "http://localhost:8893";
const operator = live
  ? fs
      .readFileSync(
        path.join(
          os.homedir(),
          ".config/xeroth-atlas/sepolia/finance-operator",
        ),
        "utf8",
      )
      .trim()
  : fs
      .readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
      .match(/^FINANCE_OPERATOR=(.+)$/m)[1];
const res = await fetch(base + "/api/v1/finance/operator/audit-snapshot", {
  method: "POST",
  headers: {
    authorization: "Bearer " + operator,
    "Content-Type": "application/json",
  },
  body: "{}",
});
assert.ok(res.ok, "Read-only export failed with HTTP " + res.status);
const snapshot = await res.json();
assert.equal(snapshot.chainId, 84532);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-sepolia-restore-"));
const file = path.join(folder, "balances.sqlite");
try {
  const writable = new DatabaseSync(file);
  writable.exec(
    "CREATE TABLE balances(owner TEXT,asset TEXT,bucket TEXT,amount TEXT,PRIMARY KEY(owner,asset,bucket))",
  );
  const put = writable.prepare(
    "INSERT INTO balances VALUES(?,?,?,?) ON CONFLICT(owner,asset,bucket) DO UPDATE SET amount=excluded.amount",
  );
  const get = writable.prepare(
    "SELECT amount FROM balances WHERE owner=? AND asset=? AND bucket=?",
  );
  for (const row of snapshot.tables.journal) {
    const key = [row.owner, row.asset, row.bucket];
    const amount = BigInt(get.get(...key)?.amount || 0) + BigInt(row.delta);
    put.run(...key, String(amount));
  }
  writable.close();
  const restored = new DatabaseSync(file, { readOnly: true });
  assert.equal(
    restored.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  const rows = restored.prepare("SELECT * FROM balances").all();
  assert.equal(rows.length, snapshot.tables.accounts.length);
  const totals = { XER: 0n, USDC: 0n };
  for (const r of snapshot.tables.accounts) {
    const value = restored
      .prepare(
        "SELECT amount FROM balances WHERE owner=? AND asset=? AND bucket=?",
      )
      .get(r.owner, r.asset, r.bucket);
    assert.equal(value?.amount, r.amount);
    if (r.owner !== "@vault") totals[r.asset] += BigInt(value.amount);
  }
  restored.close();
  for (const asset of ["XER", "USDC"])
    assert.equal(String(totals[asset]), snapshot.liabilities[asset]);
  console.log(
    "Rebuilt and verified",
    rows.length,
    "balances from",
    snapshot.tables.journal.length,
    "journal entries on",
    base,
  );
} finally {
  fs.rmSync(folder, { recursive: true });
}
