import { Interface, getAddress } from "ethers";

// One network per deployment: Base Sepolia (84532) or Base mainnet (8453).
export function network(env) {
  const chainId = Number(env.CHAIN_ID || 84532);
  if (![84532, 8453].includes(chainId)) throw Error("Unsupported network");
  return {
    chainId,
    name: chainId === 8453 ? "Base" : "Base Sepolia",
    rpc: env.CHAIN_RPC || env.SEPOLIA_RPC,
    token: env.XEROTH_TOKEN ? getAddress(env.XEROTH_TOKEN) : null,
    explorer:
      chainId === 8453
        ? "https://basescan.org"
        : "https://sepolia.basescan.org",
  };
}

export const token = new Interface([
  "function commitMany(bytes32[] ids,uint256[] units,uint256 period)",
  "function cancelMany(bytes32[] ids)",
  "function payMany(bytes32[] ids,address[] destinations)",
  "function currentPeriod() view returns (uint256)",
  "function authorised() view returns (uint256)",
  "function payer() view returns (address)",
  "function commitments(bytes32) view returns (uint128 units,uint64 period,uint8 state)",
  "event Committed(bytes32 indexed id,uint256 indexed period,uint256 units)",
  "event Cancelled(bytes32 indexed id,uint256 units)",
  "event Paid(bytes32 indexed id,address indexed destination,uint256 units)",
]);

const readOnly = new Set([
  "eth_chainId",
  "eth_call",
  "eth_getTransactionReceipt",
  "eth_getTransactionByHash",
  "eth_getTransactionCount",
  "eth_getBlockByHash",
  "eth_getBlockByNumber",
  "eth_estimateGas",
  "eth_maxPriorityFeePerGas",
]);

export async function rpc(url, method, params) {
  const attempts = readOnly.has(method) ? 2 : 1;
  const payload = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      if (attempt === attempts) throw Error("Network node unavailable");
    }
    if (response?.ok) {
      const result = await response.json();
      if (result.error)
        throw Error(
          "Network node rejected " +
            method +
            ": " +
            (result.error.message || "error"),
        );
      return result.result;
    }
    if (
      response &&
      (attempt === attempts ||
        ![408, 429, 500, 502, 503, 504].includes(response.status))
    )
      throw Error("Network node unavailable (HTTP " + response.status + ")");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

export async function call(env, fn, args = []) {
  const n = network(env);
  const data = await rpc(n.rpc, "eth_call", [
    { to: n.token, data: token.encodeFunctionData(fn, args) },
    "latest",
  ]);
  return token.decodeFunctionResult(fn, data);
}

/// A transaction's receipt once it is in a finalized, canonical block; null until then.
export async function finalReceipt(env, hash) {
  const n = network(env);
  const [chain, receipt, head] = await Promise.all([
    rpc(n.rpc, "eth_chainId", []),
    rpc(n.rpc, "eth_getTransactionReceipt", [hash]),
    rpc(n.rpc, "eth_getBlockByNumber", ["finalized", false]),
  ]);
  if (Number(BigInt(chain)) !== n.chainId) throw Error("Wrong network");
  if (!receipt || !head || BigInt(receipt.blockNumber) > BigInt(head.number))
    return receipt ? { pending: true, receipt } : null;
  const canonical = await rpc(n.rpc, "eth_getBlockByNumber", [
    receipt.blockNumber,
    false,
  ]);
  if (canonical.hash !== receipt.blockHash) return null;
  const events = [];
  for (const log of receipt.logs)
    if (!log.removed && getAddress(log.address) === n.token) {
      const decoded = token.parseLog(log);
      if (decoded) events.push(decoded);
    }
  return { receipt, ok: receipt.status === "0x1", events };
}
