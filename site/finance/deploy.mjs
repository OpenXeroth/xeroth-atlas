// Deploy the Xeroth token and set its paying key.
//   node finance/deploy.mjs --network base-sepolia [--owner 0x…]
// Reads ~/.config/xeroth-atlas/<network>/deployer.json ({ chainId, privateKey }) and creates
// payer.json there on first run. Writes token.json, the manifest Wrangler is configured from.
// The deployer is the first owner unless --owner names the company wallet. Hand ownership to
// the company wallet with transferOwnership; that wallet completes it with acceptOwnership.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ContractFactory,
  Contract,
  JsonRpcProvider,
  Wallet,
  getAddress,
  parseEther,
  parseUnits,
} from "ethers";
import { compileToken, anniversaries } from "./contract.mjs";

const arg = (name) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const networks = {
  "base-sepolia": {
    chainId: 84532,
    rpc: "https://sepolia.base.org",
    name: "Xeroth (Base Sepolia)",
    symbol: "tXEROTH",
    authorise: "10000",
    payerGas: "0.003",
  },
  base: {
    chainId: 8453,
    rpc: "https://mainnet.base.org",
    name: "Xeroth",
    symbol: process.env.XEROTH_TICKER,
    authorise: process.env.XEROTH_AUTHORISE,
    payerGas: process.env.XEROTH_PAYER_GAS,
  },
};
const n = networks[arg("network")];
if (!n) throw Error("Choose --network base-sepolia or --network base");
if (!n.symbol || !n.authorise || !n.payerGas)
  throw Error("Mainnet needs XEROTH_TICKER, XEROTH_AUTHORISE and XEROTH_PAYER_GAS");
const dir = path.join(os.homedir(), ".config/xeroth-atlas", arg("network"));
const file = (f) => path.join(dir, f);
const rpc = new JsonRpcProvider(n.rpc, n.chainId, { staticNetwork: true });
const deployerConfig = JSON.parse(fs.readFileSync(file("deployer.json")));
if (deployerConfig.chainId !== n.chainId) throw Error("Deployer key is for another network");
const deployer = new Wallet(deployerConfig.privateKey, rpc);
if (!fs.existsSync(file("payer.json"))) {
  const w = Wallet.createRandom();
  fs.writeFileSync(
    file("payer.json"),
    JSON.stringify({ chainId: n.chainId, address: w.address, privateKey: w.privateKey }),
    { mode: 0o600, flag: "wx" },
  );
}
const payer = JSON.parse(fs.readFileSync(file("payer.json")));
const manifestFile = file("token.json");
let m = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile)) : null;
const build = compileToken();
if (!m) {
  const now = (await rpc.getBlock("latest")).timestamp;
  const boundaries = anniversaries(now - 60, 6);
  const owner = arg("owner") ? getAddress(arg("owner")) : deployer.address;
  const c = await new ContractFactory(build.abi, build.bytecode, deployer).deploy(
    n.name,
    n.symbol,
    owner,
    n.chainId,
    boundaries,
  );
  const receipt = await c.deploymentTransaction().wait(2);
  m = {
    chainId: n.chainId,
    token: getAddress(receipt.contractAddress),
    owner,
    deployer: deployer.address,
    payer: payer.address,
    genesis: boundaries[0],
    boundaries,
    hash: receipt.hash,
    block: receipt.blockNumber,
  };
  fs.writeFileSync(manifestFile, JSON.stringify(m, null, 2));
}
const token = new Contract(m.token, build.abi, deployer);
if ((await token.owner()) === deployer.address) {
  if ((await token.payer()) !== payer.address)
    await (await token.setPayer(payer.address)).wait(2);
  if ((await token.authorised()) === 0n)
    await (await token.authorise(parseUnits(n.authorise, 8))).wait(2);
}
const gas = parseEther(n.payerGas);
if ((await rpc.getBalance(payer.address)) < gas / 2n)
  await (await deployer.sendTransaction({ to: payer.address, value: gas })).wait(2);
const check = {
  ...m,
  supply: String(await token.totalSupply()),
  treasury: String(await token.balanceOf(m.token)),
  currentOwner: await token.owner(),
  pendingOwner: await token.pendingOwner(),
  payer: await token.payer(),
  authorised: String(await token.authorised()),
  payerBalanceWei: String(await rpc.getBalance(payer.address)),
};
if (check.supply !== check.treasury) throw Error("Supply is not all in the treasury");
console.log(JSON.stringify(check, null, 2));
rpc.destroy();
