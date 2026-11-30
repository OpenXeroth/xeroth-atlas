import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";
import {
  Wallet,
  JsonRpcProvider,
  ContractFactory,
  Contract,
  getAddress,
} from "ethers";
import { CHAIN, USDC } from "./chain.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
export function compile(name, source) {
  const input = {
    language: "Solidity",
    sources: { [name]: { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const output = JSON.parse(
    solc.compile(JSON.stringify(input), {
      import: (p) => ({
        contents: fs.readFileSync(path.join(root, "node_modules", p), "utf8"),
      }),
    }),
  );
  const errors = (output.errors || []).filter((e) => e.severity === "error");
  if (errors.length)
    throw Error(errors.map((e) => e.formattedMessage).join("\n"));
  return output.contracts[name];
}
export async function deploy(url, keyfile, manifest) {
  const rpc = new JsonRpcProvider(url, undefined, {
    cacheTimeout: -1,
    pollingInterval: 1000,
  });
  if ((await rpc.getNetwork()).chainId !== BigInt(CHAIN))
    throw Error("Only Base Sepolia is supported");
  const cfg = JSON.parse(fs.readFileSync(keyfile));
  if (cfg.chainId !== CHAIN) throw Error("Expected Sepolia-only signer");
  const signer = new Wallet(cfg.privateKey, rpc);
  if ((await rpc.getCode(USDC)) === "0x")
    throw Error("No test USDC at canonical address");
  const pending = manifest + ".pending";
  const build = compile(
    "XerothSepolia.sol",
    fs.readFileSync(path.join(root, "../contracts/XerothSepolia.sol"), "utf8"),
  ).XerothSepolia;
  if (fs.existsSync(manifest)) {
    const prior = JSON.parse(fs.readFileSync(manifest));
    if (prior.chainId !== CHAIN || (await rpc.getCode(prior.token)) === "0x")
      throw Error("Manifest mismatch");
    return prior;
  }
  if (!fs.existsSync(pending)) {
    const day = new Date((await rpc.getBlock("latest")).timestamp * 1000);
    day.setUTCHours(0, 0, 0, 0);
    const boundaries = Array.from(
      { length: 6 },
      (_, i) =>
        Date.UTC(
          day.getUTCFullYear() + i,
          day.getUTCMonth(),
          Math.min(
            day.getUTCDate(),
            new Date(
              Date.UTC(day.getUTCFullYear() + i, day.getUTCMonth() + 1, 0),
            ).getUTCDate(),
          ),
        ) / 1000,
    );
    const factory = new ContractFactory(
      build.abi,
      build.evm.bytecode.object,
      signer,
    );
    const tx = await signer.populateTransaction(
      await factory.getDeployTransaction(boundaries),
    );
    const raw = await signer.signTransaction(tx);
    fs.writeFileSync(pending, JSON.stringify({ raw, boundaries }), {
      flag: "wx",
      mode: 0o600,
    });
  }
  const { raw, boundaries } = JSON.parse(fs.readFileSync(pending));
  const { keccak256 } = await import("ethers");
  const hash = keccak256(raw);
  if (!(await rpc.getTransaction(hash))) await rpc.broadcastTransaction(raw);
  const receipt = await rpc.waitForTransaction(hash, 1, 120000);
  if (!receipt || receipt.status !== 1) throw Error("Deployment not confirmed");
  const token = new Contract(receipt.contractAddress, build.abi, rpc);
  if (
    (await token.totalSupply()) !== 10n ** 16n ||
    (await token.balanceOf(receipt.contractAddress)) !== 10n ** 16n ||
    (await token.decimals()) !== 8n
  )
    throw Error("Genesis mismatch");
  const m = {
    chainId: CHAIN,
    token: getAddress(receipt.contractAddress),
    cash: await token.cash(),
    awards: await token.awards(),
    usdc: USDC,
    operator: signer.address,
    hash,
    block: receipt.blockNumber,
    boundaries,
  };
  fs.writeFileSync(manifest, JSON.stringify(m, null, 2) + "\n", { flag: "wx" });
  return m;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.join(os.homedir(), ".config/xeroth-atlas/sepolia");
  console.log(
    await deploy(
      process.env.SEPOLIA_RPC || "https://sepolia.base.org",
      path.join(dir, "operator.json"),
      path.join(dir, "deployment.json"),
    ),
  );
}
