import { Interface, ZeroAddress, ZeroHash, getAddress } from "ethers";
import { publicAcceptance } from "./acceptance-manifest.mjs";
import { claimTerms, prepareClaims } from "./certificate-claim.mjs";
import { screenCertificate } from "./certificate-screening.mjs";
import { prepareCertificates } from "./contribution-certificates.mjs";
import { rpc } from "./finance/chain.mjs";
import { first, insist, sql, sha, canonical } from "./record.mjs";

const events = new Interface([
  "function record(bytes32,bytes32,bytes32)",
  "function mintClaim(bytes32,bytes32,address,uint256,bytes)",
  "event Recorded(bytes32 indexed contribution,bytes32 indexed revision,bytes32 indexed previous)",
  "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
]);
const hash = (value) =>
  typeof value === "string" && /^0x[0-9a-f]{64}$/.test(value);
const open = "('reserved','broadcasting')";
const current = (env, role, chain) =>
  first(
    env,
    `SELECT * FROM certificate_chain_jobs WHERE role=? AND chain=? AND status IN ${open}`,
    role,
    chain,
  );

async function prepare(env) {
  await prepareCertificates(env);
  await prepareClaims(env);
  await env.DB.batch([
    sql(
      env,
      `CREATE TABLE IF NOT EXISTS certificate_chain_jobs (
      job TEXT PRIMARY KEY,role TEXT NOT NULL,chain INTEGER NOT NULL,contract TEXT NOT NULL,
      contribution TEXT NOT NULL REFERENCES contribution_certificates(contribution), revision TEXT NOT NULL,
      claim TEXT REFERENCES certificate_claims(id),status TEXT NOT NULL DEFAULT 'reserved',
      tx_hash TEXT,block_number INTEGER,block_hash TEXT)`,
    ),
    sql(
      env,
      `CREATE UNIQUE INDEX IF NOT EXISTS certificate_role_in_flight ON certificate_chain_jobs(role,chain)
      WHERE status IN ${open}`,
    ),
  ]);
}
async function reserve(env, role, chain, contract, mode) {
  let row = await current(env, role, chain);
  if (row?.status==="reserved" && role==="relayer" && (await publicAcceptance(env,row.contribution)).proofAwardOnHold) {
    await sql(env,"UPDATE certificate_chain_jobs SET status='cancelled' WHERE job=? AND status='reserved' AND tx_hash IS NULL",row.job).run();
    row=await current(env,role,chain);
  }
  // A recorder lease handed out before anyone claimed must not hold a signed claim back: until its
  // transaction is authorised, give it up when a claimed contribution is still waiting to be recorded.
  if (row?.status==="reserved" && role==="recorder" && !row.claim && !row.tx_hash &&
    await first(env,`SELECT 1 FROM certificate_claims w WHERE w.status='ready_to_mint' AND w.deadline>unixepoch()
      AND w.chain=? AND w.contract=? AND w.contribution<>?
      AND NOT EXISTS(SELECT 1 FROM certificate_chain_jobs j WHERE j.contribution=w.contribution AND j.role='recorder' AND j.chain=w.chain AND j.claim IS NULL)`,
      chain,contract,row.contribution)) {
    await sql(env,"DELETE FROM certificate_chain_jobs WHERE job=? AND status='reserved' AND tx_hash IS NULL",row.job).run();
    row=await current(env,role,chain);
  }
  if (row) return row;
  const record = role === "recorder";
  // A time-limited, screened claim needs an on-chain record before it can mint.
  // Keep unclaimed acceptances in publication order after the outstanding signed claims.
  const source = record
    ? `LEFT JOIN certificate_claims waiting ON waiting.contribution=c.contribution
       AND waiting.status='ready_to_mint' AND waiting.deadline>unixepoch()
       AND waiting.chain=? AND waiting.contract=?`
    : `JOIN certificate_claims cl ON cl.contribution=c.contribution
    JOIN certificate_chain_jobs recorded ON recorded.contribution=c.contribution AND recorded.role='recorder'
      AND recorded.chain=cl.chain AND recorded.contract=cl.contract AND recorded.revision=cl.manifest
      AND recorded.status='confirmed'`;
  const key = record ? "NULL" : "cl.id";
  // Use the immutable archived release as the authority. Older releases without an acceptance attachment cannot enter.
  const candidates = await sql(
    env,
    `SELECT c.contribution,${key} AS claim FROM contribution_certificates c
    JOIN publications p ON p.id=c.publication ${source}
    WHERE c.mode=? AND p.archived=1
    AND EXISTS(SELECT 1 FROM json_each(p.payload,'$.certificate_contributions') WHERE value=c.contribution)
    AND NOT EXISTS (SELECT 1 FROM certificate_chain_jobs j
      WHERE j.contribution=c.contribution AND j.role=? AND j.chain=? AND j.claim IS ${key})
    ${record ? "" : "AND cl.status='ready_to_mint' AND cl.deadline>unixepoch() AND cl.chain=? AND cl.contract=?"}
    ORDER BY ${record ? "waiting.deadline IS NULL,waiting.deadline," : "cl.deadline,"}p.seq,c.contribution`,
    ...(record ? [chain,contract] : []),
    mode,
    role,
    chain,
    ...(record ? [] : [chain, contract]),
  ).all();
  for (const c of candidates.results) {
    const manifest = await publicAcceptance(env, c.contribution);
    if (!record && manifest.proofAwardOnHold) continue;
    if (
      manifest.manifest.proofs.length &&
      !manifest.manifest.kernel_replay?.checks.length
    )
      continue;
    const job = await sha(
      [
        role,
        chain,
        contract,
        c.contribution,
        manifest.digest,
        c.claim || "",
      ].join("/"),
    );
    await sql(
      env,
      `INSERT INTO certificate_chain_jobs(job,role,chain,contract,contribution,revision,claim)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
      job,
      role,
      chain,
      contract,
      c.contribution,
      manifest.digest,
      c.claim,
    ).run();
    row = await current(env, role, chain);
    if (row) return row;
  }
  return null;
}
export async function ledgerOperation(
  env,
  role,
  action,
  data,
  read = rpc,
  screen = screenCertificate,
) {
  const chain = Number(env.CERTIFICATE_CHAIN_ID),
    mode = chain === 84532 ? "test" : "live";
  insist(
    (mode === "test" && env.PREVIEW_KEY && chain === 84532) ||
      (chain === 8453 && !env.PREVIEW_KEY),
    "Certificate ledger unavailable",
    503,
  );
  const contract = getAddress(env.CERTIFICATE_CONTRACT);
  await prepare(env);
  if (action === "next") {
    const row = await reserve(env, role, chain, contract, mode);
    if (!row) return { status: "idle" };
    insist(row.contract === contract, "Certificate contract changed", 409);
    const proof = await publicAcceptance(env, row.contribution);
    insist(proof.digest === row.revision, "Certificate release changed", 409);
    const { job, contribution, revision } = row;
    const work = { job, contribution, revision, acceptance: proof.bytes };
    if (!row.claim) return work;
    const claim = await first(
      env,
      "SELECT status,wallet,deadline,mint_signature FROM certificate_claims WHERE id=?",
      row.claim,
    );
    if (
      row.status === "reserved" &&
      (claim?.status !== "ready_to_mint" || claim.deadline <= Date.now() / 1000)
    ) {
      await env.DB.batch([
        sql(
          env,
          "UPDATE certificate_chain_jobs SET status='cancelled' WHERE job=? AND status='reserved'",
          job,
        ),
        sql(
          env,
          "UPDATE certificate_claims SET status='expired' WHERE id=? AND deadline<=unixepoch() AND status='ready_to_mint'",
          row.claim,
        ),
        sql(
          env,
          "DELETE FROM certificate_chain_jobs WHERE job=? AND status='cancelled' AND tx_hash IS NULL AND EXISTS(SELECT 1 FROM certificate_claims WHERE id=? AND status='awaiting_screening')",
          job,
          row.claim,
        ),
      ]);
      return { status: "claim_unavailable" };
    }
    return {
      ...work,
      wallet: claim.wallet,
      deadline: claim.deadline,
      signature: claim.mint_signature,
    };
  }
  insist(hash(data.hash), "Invalid transaction hash");
  const row = await first(
    env,
    "SELECT * FROM certificate_chain_jobs WHERE job=? AND role=? AND chain=? AND contract=?",
    data.job,
    role,
    chain,
    contract,
  );
  insist(
    row && (!row.tx_hash || row.tx_hash === data.hash),
    "Unknown transaction reservation",
    409,
  );
  if (action === "deliver") {
    insist(
      ["reserved", "broadcasting"].includes(row.status),
      "Reservation ended",
      409,
    );
    if (row.claim) {
      const claim = await first(
        env,
        "SELECT * FROM certificate_claims WHERE id=?",
        row.claim,
      );
      insist(
        claim &&
          claim.manifest === row.revision &&
          claim.chain === chain &&
          claim.contract === contract &&
          claim.deadline > Date.now() / 1000 &&
          claim.terms_hash === (await sha(claimTerms)) &&
          ["ready_to_mint", "broadcasting"].includes(claim.status),
        "Signed claim unavailable",
        409,
      );
      const checked = await screen(env, claim);
      const writes = [
        sql(
          env,
          "INSERT INTO certificate_screenings(claim,receipt) VALUES(?,?)",
          row.claim,
          canonical(checked.result),
        ),
      ];
      if (!checked.clear) {
        writes.push(
          sql(
            env,
            "UPDATE certificate_claims SET status='awaiting_screening' WHERE id=? AND status='ready_to_mint'",
            row.claim,
          ),
          sql(
            env,
            "DELETE FROM certificate_chain_jobs WHERE job=? AND status='reserved'",
            row.job,
          ),
        );
        await env.DB.batch(writes);
        return { authorized: false };
      }
      await env.DB.batch([
        ...writes,
        sql(
          env,
          `UPDATE certificate_claims SET status='broadcasting' WHERE id=? AND status IN ('ready_to_mint','broadcasting') AND deadline>unixepoch()`,
          row.claim,
        ),
        sql(
          env,
          `UPDATE certificate_chain_jobs SET status='broadcasting',tx_hash=? WHERE job=? AND status IN ${open}
          AND (tx_hash IS NULL OR tx_hash=?) AND EXISTS(SELECT 1 FROM certificate_claims WHERE id=? AND status='broadcasting' AND deadline>unixepoch())`,
          data.hash,
          row.job,
          data.hash,
          row.claim,
        ),
      ]);
    } else {
      await sql(
        env,
        `UPDATE certificate_chain_jobs SET status='broadcasting',tx_hash=? WHERE job=? AND status IN ${open}
        AND (tx_hash IS NULL OR tx_hash=?)`,
        data.hash,
        row.job,
        data.hash,
      ).run();
    }
    const stored = await first(
      env,
      "SELECT status,tx_hash FROM certificate_chain_jobs WHERE job=?",
      row.job,
    );
    return {
      authorized:
        stored.status === "broadcasting" && stored.tx_hash === data.hash,
    };
  }
  insist(
    action === "complete" && row.tx_hash === data.hash,
    "Unknown ledger operation",
    409,
  );
  if (["confirmed", "reverted"].includes(row.status))
    return { status: row.status };
  insist(row.status === "broadcasting", "Transaction was not authorized", 409);
  const request = (method, params) => read(env.CERTIFICATE_RPC, method, params);
  const [id, receipt, tip] = await Promise.all([
    request("eth_chainId", []),
    request("eth_getTransactionReceipt", [data.hash]),
    request("eth_getBlockByNumber", ["finalized", false]),
  ]);
  insist(
    Number(id) === chain &&
      receipt?.transactionHash === data.hash &&
      receipt.blockHash === data.block_hash &&
      Number(receipt.blockNumber) === data.block &&
      tip &&
      Number(tip.number) >= data.block &&
      getAddress(receipt.to) === contract,
    "Certificate transaction awaits finality",
    409,
  );
  const block = await request("eth_getBlockByNumber", [
    receipt.blockNumber,
    false,
  ]);
  insist(
    block?.hash === receipt.blockHash,
    "Certificate transaction block changed",
    409,
  );
  insist(
    receipt.status === "0x0" || receipt.status === "0x1",
    "Unknown receipt status",
    409,
  );
  const status = Number(receipt.status);
  const tx = await request("eth_getTransactionByHash", [data.hash]);
  const signer = getAddress(
    env["CERTIFICATE_" + role.toUpperCase() + "_ADDRESS"],
  );
  const claim =
    row.claim &&
    (await first(
      env,
      "SELECT wallet,deadline,mint_signature FROM certificate_claims WHERE id=?",
      row.claim,
    ));
  const calldata =
    role === "recorder"
      ? events.encodeFunctionData("record", [
          "0x" + row.contribution,
          "0x" + row.revision,
          ZeroHash,
        ])
      : events.encodeFunctionData("mintClaim", [
          "0x" + row.contribution,
          "0x" + row.revision,
          claim.wallet,
          claim.deadline,
          claim.mint_signature,
        ]);
  insist(
    tx &&
      tx.hash === data.hash &&
      tx.blockHash === receipt.blockHash &&
      getAddress(tx.to) === contract &&
      getAddress(tx.from) === signer &&
      tx.input.toLowerCase() === calldata.toLowerCase() &&
      BigInt(tx.value) === 0n,
    "Transaction differs from the reserved certificate operation",
    409,
  );
  if (status) {
    const topics =
      role === "recorder"
        ? events.encodeFilterTopics("Recorded", [
            "0x" + row.contribution,
            "0x" + row.revision,
            ZeroHash,
          ])
        : events.encodeFilterTopics("Transfer", [
            ZeroAddress,
            claim.wallet,
            BigInt("0x" + row.contribution),
          ]);
    insist(
      receipt.logs.some(
        (l) =>
          !l.removed &&
          getAddress(l.address) === contract &&
          topics.length === l.topics.length &&
          topics.every((t, i) => t.toLowerCase() === l.topics[i].toLowerCase()),
      ),
      "Missing certificate event",
      409,
    );
  }
  const state = status ? "confirmed" : "reverted";
  await env.DB.batch([
    sql(
      env,
      "UPDATE certificate_chain_jobs SET status=?,block_number=?,block_hash=? WHERE job=? AND status='broadcasting' AND tx_hash=?",
      state,
      data.block,
      receipt.blockHash,
      row.job,
      data.hash,
    ),
    ...(row.claim
      ? [
          sql(
            env,
            "UPDATE certificate_claims SET status=? WHERE id=? AND status='broadcasting'",
            status ? "minted" : "expired",
            row.claim,
          ),
        ]
      : []),
  ]);
  return { status: state };
}

export async function certificateTransactions(env, account) {
  const installed = await first(
    env,
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='certificate_chain_jobs'",
  );
  if (!installed) return new Map();
  const rows = await sql(
    env,
    `SELECT j.role,j.chain,j.contribution,j.tx_hash,j.status FROM certificate_chain_jobs j
    JOIN contribution_certificates c ON c.contribution=j.contribution WHERE c.account=? AND j.tx_hash IS NOT NULL
    ORDER BY j.rowid`,
    account.id,
  ).all();
  const receipts = new Map();
  for (const row of rows.results) {
    if (!receipts.has(row.contribution)) receipts.set(row.contribution, []);
    receipts.get(row.contribution).push(row);
  }
  return receipts;
}

// The block explorer page for a certificate transaction, on Base Sepolia (the test network) or Base.
export const explorerTx = (chain, hash) =>
  (chain === 84532 ? "https://base-sepolia.blockscout.com/tx/" : "https://basescan.org/tx/") + hash;
