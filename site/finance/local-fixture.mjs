// Disposable, loopback-only EVM fixture. The public Sepolia path always uses Circle's token.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Wallet, JsonRpcProvider, ContractFactory, Contract } from "ethers";
import { USDC } from "./chain.mjs";
import { compile, deploy } from "./deploy.mjs";
const site = fileURLToPath(new URL("../", import.meta.url));
const dir = process.argv[2] || path.join(site, ".generated/sepolia-rehearsal");
const vars = path.join(site, ".dev.vars");
if (fs.existsSync(vars))
  throw Error("Local Sepolia variables already exist in " + vars);
fs.mkdirSync(dir, { mode: 0o700, recursive: true });
const rpc = new JsonRpcProvider("http://127.0.0.1:18545", undefined, {
  cacheTimeout: -1,
  pollingInterval: 500,
});
if (!(await rpc.send("web3_clientVersion", [])).toLowerCase().includes("anvil"))
  throw Error("Expected local Anvil");
const w = Wallet.createRandom().connect(rpc),
  file = path.join(dir, "operator.json");
fs.writeFileSync(
  file,
  JSON.stringify({ chainId: 84532, privateKey: w.privateKey }),
  { mode: 0o600, flag: "wx" },
);
await rpc.send("anvil_setBalance", [w.address, "0x8ac7230489e80000"]);
const src =
  '// SPDX-License-Identifier: MIT\npragma solidity 0.8.30;import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";contract LocalDollar is ERC20 {constructor() ERC20("Local fixture","TEST"){} function decimals() public pure override returns(uint8){return 6;} function mint(address who,uint256 n) external {_mint(who,n);}}';
const build = compile("Local.sol", src).LocalDollar;
const t = await new ContractFactory(
  build.abi,
  build.evm.bytecode.object,
  w,
).deploy();
await t.waitForDeployment();
await rpc.send("anvil_setCode", [
  USDC,
  await rpc.getCode(await t.getAddress()),
]);
await (
  await new Contract(USDC, build.abi, w).mint(w.address, 20_000_000)
).wait();
const m = await deploy(
  "http://127.0.0.1:18545",
  file,
  path.join(dir, "deployment.json"),
);
fs.writeFileSync(
  vars,
  [
    "FINANCE_OPERATOR=" + randomBytes(32).toString("hex"),
    "SEPOLIA_RPC=http://127.0.0.1:18545",
    "XEROTH_TOKEN=" + m.token,
    "XEROTH_VAULT=" + m.awards,
    "USDC_VAULT=" + m.cash,
  ].join("\n") + "\n",
  { mode: 0o600, flag: "wx" },
);
console.log(JSON.stringify(m));
