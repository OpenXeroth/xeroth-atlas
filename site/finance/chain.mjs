import { Interface, getAddress, id, AbiCoder, keccak256 } from "ethers";

export const CHAIN = 84532;
export const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const events = new Interface([
  "event AwardBacked(bytes32 indexed batch,uint256 indexed year,uint256 units)",
  "event Deposited(bytes32 indexed id,address indexed payer,uint256 units)",
  "event Paid(bytes32 indexed id,address indexed destination,uint256 units)",
]);
export const key = (text) => id(text);
export function awardHash(award) {
  return keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["string", "string", "string", "string", "string", "uint256", "uint256"],
      [
        "Xeroth Atlas award",
        award.id,
        award.owner,
        award.role,
        award.revision,
        award.units,
        CHAIN,
      ],
    ),
  );
}
export async function rpc(url, method, params) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!r.ok) throw new Error("Testnet RPC unavailable");
  const result = await r.json();
  if (result.error) throw new Error("Testnet RPC rejected " + method);
  return result.result;
}
export async function finalizedEvent(env, hash, contract, name, eventId) {
  if (!/^0x[0-9a-f]{64}$/i.test(hash))
    throw new Error("Invalid transaction hash");
  const url = env.SEPOLIA_RPC;
  const [chain, receipt, head] = await Promise.all([
    rpc(url, "eth_chainId", []),
    rpc(url, "eth_getTransactionReceipt", [hash]),
    rpc(url, "eth_getBlockByNumber", ["finalized", false]),
  ]);
  if (Number(BigInt(chain)) !== CHAIN) throw new Error("Expected Base Sepolia");
  if (!receipt || !head || BigInt(receipt.blockNumber) > BigInt(head.number))
    throw new Error("Awaiting finality");
  const canonical = await rpc(url, "eth_getBlockByNumber", [
    receipt.blockNumber,
    false,
  ]);
  if (canonical.hash !== receipt.blockHash || receipt.status !== "0x1")
    throw new Error("Invalid receipt");
  for (const log of receipt.logs) {
    if (getAddress(log.address) !== getAddress(contract) || log.removed)
      continue;
    const decoded = events.parseLog(log);
    if (decoded?.name === name && decoded.args[0] === eventId)
      return {
        data: decoded.args,
        hash: receipt.transactionHash,
        block: receipt.blockHash,
        index: log.logIndex,
      };
  }
  throw new Error("Expected vault event missing");
}
