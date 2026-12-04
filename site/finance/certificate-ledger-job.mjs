import { createHash } from "node:crypto";
import {
  Contract,
  JsonRpcProvider,
  Transaction,
  ZeroHash,
  getAddress,
  id,
  parseUnits,
} from "ethers";
import { kmsSigner } from "./certificate-kms.mjs";

const metadata =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/";
async function credential(path) {
  const r = await fetch(metadata + path, {
    headers: { "Metadata-Flavor": "Google" },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error("Cloud Run identity unavailable");
  return path === "token" ? (await r.json()).access_token : r.text();
}
async function object(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error("Atlas ledger storage HTTP " + r.status);
  return r;
}
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const wc = process.env;
const service = wc.ATLAS_ORIGIN,
  chain = Number(wc.CERTIFICATE_CHAIN_ID);
if (![84532, 8453].includes(chain) || !/^https:\/\/[a-z0-9.-]+$/.test(service))
  throw Error("Invalid ledger installation");
const address = getAddress(wc.CERTIFICATE_CONTRACT);
const role = wc.CERTIFICATE_ROLE;
if (!["recorder", "relayer"].includes(role)) throw Error("Invalid ledger role");
const token = await credential("token");
const signer = await kmsSigner(wc.CERTIFICATE_KMS_KEY, token);
const rpc = new JsonRpcProvider(wc.CERTIFICATE_RPC, undefined, {
  cacheTimeout: -1,
});
const ledger = new Contract(
  address,
  [
    "function latest(bytes32) view returns(bytes32)",
    "function resultOf(bytes32) view returns(bytes32)",
    "function hasRole(bytes32,address) view returns(bool)",
    "function record(bytes32,bytes32,bytes32)",
    "function mintedRevision(uint256) view returns(bytes32)",
    "function mintClaim(bytes32,bytes32,address,uint256,bytes)",
    "event Recorded(bytes32 indexed contribution,bytes32 indexed revision,bytes32 indexed previous)",
    "event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)",
  ],
  rpc,
);
if (
  (await rpc.getNetwork()).chainId !== BigInt(chain) ||
  (await rpc.getCode(address)) === "0x"
)
  throw Error("Wrong Base installation");
const permission = role === "recorder" ? "RECORDER" : "CLAIM_RELAYER";
if (!(await ledger.hasRole(id(permission), signer.address)))
  throw Error("Signer lacks its certificate role: " + signer.address);
const base = service + "/internal/certificate-ledger/" + role;
const auth = await credential("identity?audience=" + encodeURIComponent(base));
const httpHeaders = {
  Authorization: "Bearer " + auth,
  "Content-Type": "application/json",
};
async function desk(op, data) {
  const r = await object(base + "/" + op, {
    method: "POST",
    headers: httpHeaders,
    body: JSON.stringify(data),
  });
  return r.json();
}
const bucket = wc.CERTIFICATE_JOURNAL;
if (!/^[a-z0-9.-]+$/.test(bucket)) throw Error("Missing transaction journal");
const journalPrefix =
  "https://storage.googleapis.com/storage/v1/b/" + bucket + "/o/";
const storageHeaders = { Authorization: "Bearer " + token };
async function retained(name) {
  const r = await fetch(
    journalPrefix + encodeURIComponent(name) + "?alt=media",
    { headers: storageHeaders },
  );
  if (r.status === 404) return null;
  if (!r.ok) throw Error("Cannot read certificate transaction journal");
  return r.json();
}
async function preserve(name, entry) {
  const r = await fetch(
    "https://storage.googleapis.com/upload/storage/v1/b/" +
      bucket +
      "/o?uploadType=media&ifGenerationMatch=0&name=" +
      encodeURIComponent(name),
    {
      method: "POST",
      headers: { ...storageHeaders, "content-type": "application/json" },
      body: JSON.stringify(entry),
    },
  );
  if (!r.ok && r.status !== 412)
    throw Error("Cannot retain signed certificate transaction");
  return retained(name);
}
async function processNext() {
  const lease = await desk("next", {});
  if (!lease.contribution) {
    console.log(JSON.stringify({ role, status: "idle" }));
  } else {
    const { contribution, revision } = lease;
    if (
      !/^[a-f0-9]{64}$/.test(contribution) ||
      !/^[a-f0-9]{64}$/.test(revision)
    )
      throw Error("Invalid scientific fingerprints");
    const manifest = Buffer.from(lease.acceptance, "utf8");
    if (
      hash(manifest) !== revision ||
      JSON.parse(manifest).contribution !== contribution
    )
      throw Error("Accepted manifest differs");
    const c = "0x" + contribution,
      v = "0x" + revision;
    const name = chain + "/" + address + "/" + role + "/" + lease.job + ".json";
    if (!/^[a-f0-9-]{32,64}$/.test(lease.job))
      throw Error("Invalid journal identity");
    let entry = await retained(name);
    if (!entry) {
      let draft;
      if (role === "recorder") {
        if ((await ledger.latest(c)) !== ZeroHash)
          throw Error("Existing entry needs reconciliation");
        draft = await ledger.record.populateTransaction(c, v, ZeroHash);
      } else {
        if (
          (await ledger.latest(c)) !== v ||
          (await ledger.mintedRevision(BigInt(c))) !== ZeroHash
        )
          throw Error("Certificate state changed");
        draft = await ledger.mintClaim.populateTransaction(
          c,
          v,
          getAddress(lease.wallet),
          lease.deadline,
          lease.signature,
        );
      }
      const fees = await rpc.getFeeData();
      if (!fees.maxFeePerGas || fees.maxFeePerGas > parseUnits("3", "gwei"))
        throw Error("Base fee outside the configured transaction bound");
      const gas = await rpc.estimateGas({ ...draft, from: signer.address });
      const tx = Transaction.from({
        ...draft,
        chainId: chain,
        type: 2,
        nonce: await rpc.getTransactionCount(signer.address, "pending"),
        gasLimit: (gas * 12n) / 10n,
        maxFeePerGas: fees.maxFeePerGas,
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      });
      tx.signature = await signer.signDigest(tx.unsignedHash);
      entry = await preserve(name, {
        signed: tx.serialized,
        hash: tx.hash,
        contribution,
        revision,
      });
    }
    const tx = Transaction.from(entry.signed);
    if (
      tx.from !== signer.address ||
      tx.to !== address ||
      tx.chainId !== BigInt(chain) ||
      tx.hash !== entry.hash ||
      entry.contribution !== contribution ||
      entry.revision !== revision
    )
      throw Error("Invalid retained ledger transaction");
    let receipt = await rpc.getTransactionReceipt(entry.hash);
    if (!receipt && !(await rpc.getTransaction(entry.hash))) {
      const decision = await desk("deliver", {
        job: lease.job,
        hash: entry.hash,
      });
      if (!decision.authorized) {
        console.log(JSON.stringify({ role, status: "held" }));
        return;
      }
      await rpc.broadcastTransaction(entry.signed);
    }
    receipt = receipt || (await rpc.waitForTransaction(entry.hash, 1, 90000));
    if (!receipt) throw Error("Certificate transaction awaits confirmation");
    const finalized = await rpc.getBlock("finalized");
    const canonical = await rpc.getBlock(receipt.blockNumber);
    if (
      canonical?.hash !== receipt.blockHash ||
      finalized.number < receipt.blockNumber
    ) {
      console.log(
        JSON.stringify({
          role,
          status: "awaiting_finality",
          transaction: entry.hash,
        }),
      );
    } else {
      const result = await desk("complete", {
        job: lease.job,
        hash: entry.hash,
        block: receipt.blockNumber,
        block_hash: receipt.blockHash,
      });
      console.log(
        JSON.stringify({
          role,
          status: result.status,
          transaction: entry.hash,
          block: receipt.blockNumber,
        }),
      );
    }
  }
}
try {
  await processNext();
} finally {
  rpc.destroy();
}
