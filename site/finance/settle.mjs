// Operator command for the isolated Base Sepolia Worker. Raw signed calls are durable across retries.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Contract, JsonRpcProvider, Wallet, keccak256 } from "ethers";
import { CHAIN, USDC } from "./chain.mjs";
const dir = path.join(os.homedir(), ".config/xeroth-atlas/sepolia");
const state = path.join(dir, "settlement");
fs.mkdirSync(state, { mode: 0o700, recursive: true });
const base = "https://xeroth-atlas-sepolia.graham-8a8.workers.dev";
const auth = fs.readFileSync(path.join(dir, "finance-operator"), "utf8").trim();
async function op(route, b) {
  const r = await fetch(base + "/api/v1/finance/operator/" + route, {
    method: "POST",
    headers: {
      authorization: "Bearer " + auth,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(b),
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error);
  return v;
}
const rpc = new JsonRpcProvider("https://sepolia.base.org", undefined, {
  cacheTimeout: -1,
});
if ((await rpc.getNetwork()).chainId !== BigInt(CHAIN))
  throw Error("Base Sepolia only");
const m = JSON.parse(fs.readFileSync(path.join(dir, "deployment.json")));
const config = await (await fetch(base + "/api/v1/finance/status")).json();
if (
  config.chainId !== CHAIN ||
  config.token !== m.token ||
  config.cash !== m.cash ||
  config.awards !== m.awards
)
  throw Error("Live manifest mismatch");
const owner = new Wallet(
  JSON.parse(fs.readFileSync(path.join(dir, "operator.json"))).privateKey,
  rpc,
);
if (owner.address !== m.operator) throw Error("Wrong testnet operator");
const token = new Contract(
  m.token,
  [
    "function back(bytes32,uint256)",
    "function boundaries(uint256) view returns(uint256)",
    "function balanceOf(address) view returns(uint256)",
  ],
  owner,
);
const abi = ["function pay(bytes32,address,uint256)"];
const pool = {
  XER: new Contract(m.awards, abi, owner),
  USDC: new Contract(m.cash, abi, owner),
};
async function runOne(id, method, args, route, body) {
  const permitted = async () => {
    if (fs.existsSync(path.join(state, "PAUSED"))) return false;
    const instruction = await op("can-settle", {
      kind: route === "back" ? "award" : "withdrawal",
      id: body.id,
    });
    if (!instruction.allowed) return false;
    if (route === "back") {
      const period = instruction.period;
      const [from, to, head] = await Promise.all([
        token.boundaries(period),
        token.boundaries(period + 1),
        rpc.getBlock("latest"),
      ]);
      if (BigInt(head.timestamp) < from || BigInt(head.timestamp) + 120n >= to)
        throw Error(
          "Release reservation requires period reconciliation before signing " +
            id,
        );
    }
    return true;
  };
  const file = path.join(state, id + ".json");
  let raw;
  if (fs.existsSync(file)) raw = JSON.parse(fs.readFileSync(file)).raw;
  else {
    if (!(await permitted())) return;
    const tx = await owner.populateTransaction(
      await method.populateTransaction(...args),
    );
    if (tx.gasLimit * (tx.maxFeePerGas ?? tx.gasPrice) > 100000000000000n)
      throw Error("Test gas budget exceeded for " + id);
    raw = await owner.signTransaction(tx);
    fs.writeFileSync(file, JSON.stringify({ raw }), {
      mode: 0o600,
      flag: "wx",
    });
  }
  const hash = keccak256(raw);
  if (!(await rpc.getTransaction(hash))) {
    if (!(await permitted())) return;
    await rpc.broadcastTransaction(raw);
  }
  const receipt = await rpc.getTransactionReceipt(hash);
  if (!receipt) return console.log(id, "broadcast", hash);
  if (receipt.status !== 1) throw Error("Inspect reverted payment " + hash);
  const head = await rpc.send("eth_getBlockByNumber", ["finalized", false]);
  if (BigInt(head.number) < BigInt(receipt.blockNumber))
    return console.log(id, "pending finality", hash);
  await op(route, { ...body, hash });
  console.log(id, "settled", hash);
}
const lock = path.join(state, "operator.lock");
if (fs.existsSync(lock)) {
  const pid = Number(fs.readFileSync(lock, "utf8"));
  try {
    process.kill(pid, 0);
    throw Error("Another settlement command is active");
  } catch (e) {
    if (e.code !== "ESRCH") throw e;
    fs.unlinkSync(lock);
  }
}
fs.writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
try {
  const pending = await op("pending", {});
  for (const a of pending.awards)
    await runOne(a.batch, token.back, [a.batch, a.units], "back", { id: a.id });
  for (const w of pending.payments)
    await runOne(
      w.id,
      pool[w.asset].pay,
      [w.id, w.destination, w.units],
      "paid",
      { id: w.id },
    );
  if (
    !pending.awards.length &&
    !pending.payments.length &&
    !process.argv.includes("--only-pending")
  ) {
    const debts = await op("liabilities", {});
    const cash = new Contract(
      USDC,
      ["function balanceOf(address) view returns(uint256)"],
      rpc,
    );
    const [xer, usd] = await Promise.all([
      token.balanceOf(m.awards),
      cash.balanceOf(m.cash),
    ]);
    if (xer !== BigInt(debts.XER) || usd !== BigInt(debts.USDC))
      throw Error(
        "Vault difference: reconcile deposits, suspense and pending receipts",
      );
    console.log("Both vaults reconcile", debts);
  }
} finally {
  fs.unlinkSync(lock);
  rpc.destroy();
}
