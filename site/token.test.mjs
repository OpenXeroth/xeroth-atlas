// The Xeroth treasury contract against a local chain.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import {
  ContractFactory,
  JsonRpcProvider,
  Wallet,
  hexlify,
  randomBytes,
  parseUnits,
} from "ethers";
import { compileToken, anniversaries } from "./finance/contract.mjs";

const require = createRequire(import.meta.url);
const anvilBin = path.join(
  path.dirname(require.resolve("@foundry-rs/anvil/package.json")),
  "bin.mjs",
);
const X = (n) => parseUnits(String(n), 8);
const YEAR = 365 * 86400;
const keys = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3faf9a8277b5ab3b",
];
const id = () => hexlify(randomBytes(32));

let node, rpc, owner, payer, stranger, build;
test.before(async () => {
  node = spawn(anvilBin, ["--port", "18645", "--chain-id", "84532", "--silent"], {stdio: "ignore"});
  rpc = new JsonRpcProvider("http://127.0.0.1:18645", undefined, {
    cacheTimeout: -1,
  });
  for (let i = 0; i < 50; i++) {
    try {
      await rpc.getBlockNumber();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  [owner, payer, stranger] = keys.map((k) => new Wallet(k, rpc));
  for (const w of [owner, payer, stranger])
    await rpc.send("anvil_setBalance", [w.address, "0x8ac7230489e80000"]);
  build = compileToken();
});
test.after(() => {
  rpc.destroy();
  node.kill();
});

async function now() {
  return (await rpc.getBlock("latest")).timestamp;
}
async function warp(to) {
  await rpc.send("evm_setNextBlockTimestamp", [to]);
  await rpc.send("evm_mine", []);
}
async function deployed() {
  const t = await now();
  const f = new ContractFactory(build.abi, build.bytecode, owner);
  const c = await f.deploy(
    "Xeroth",
    "tXEROTH",
    await owner.getAddress(),
    84532,
    anniversaries(t - 10, 6),
  );
  await c.waitForDeployment();
  await (await c.setPayer(await payer.getAddress())).wait();
  await (await c.authorise(X(5_000_000))).wait();
  return c;
}
const as = (c, who) => c.connect(who);
const fails = (p, reason) =>
  assert.rejects(p, (e) => {
    const name = e.revert?.name || build.abi.find(
      (x) => x.type === "error" && e.data?.startsWith?.(selectors[x.name]),
    )?.name;
    return (e.shortMessage || e.message).includes(reason) || name === reason;
  });
const selectors = {
  OwnableUnauthorizedAccount: "0x118cdaa7",
};

test("genesis puts the whole 100m supply in the treasury with eight decimals", async () => {
  const c = await deployed();
  assert.equal(await c.decimals(), 8n);
  assert.equal(await c.totalSupply(), X(100_000_000));
  assert.equal(await c.balanceOf(await c.getAddress()), X(100_000_000));
});

test("a fee committed in one year and paid in the next charges only the first year", async () => {
  const c = await deployed();
  const a = id();
  await (await as(c, payer).commitMany([a], [X(100)], 0)).wait();
  const boundary = Number(await c.boundaries(1));
  await warp(boundary + 5);
  const wallet = Wallet.createRandom().address;
  await (await as(c, payer).payMany([a], [wallet])).wait();
  assert.equal(await c.balanceOf(wallet), X(100));
  assert.equal(await c.committed(0), X(100));
  assert.equal(await c.committed(1), 0n);
  // Year 0 is over: nothing new can be charged to it.
  await fails(as(c, payer).commitMany([id()], [X(1)], 0), "period");
});

test("commitments beyond the year's core draw the pool, capped per year and by the authorised amount", async () => {
  const c = await deployed();
  // Year one core 361,000 plus at most 1,000,000 extra.
  await (await as(c, payer).commitMany([id()], [X(361_000)], 0)).wait();
  assert.equal(await c.drawn(0), 0n);
  await (await as(c, payer).commitMany([id()], [X(1_000_000)], 0)).wait();
  assert.equal(await c.drawn(0), X(1_000_000));
  await fails(as(c, payer).commitMany([id()], [X(1)], 0), "year cap");
  // A future year can be charged; the authorised amount still bounds the payer.
  await fails(as(c, payer).commitMany([id()], [X(4_000_000)], 2), "authorised");
});

test("cancelling returns core for reuse in that year, while a pool draw stays charged", async () => {
  const c = await deployed();
  const big = id();
  await (await as(c, payer).commitMany([big], [X(400_000)], 0)).wait();
  assert.equal(await c.drawn(0), X(39_000));
  await (await as(c, payer).cancelMany([big])).wait();
  assert.equal(await c.committed(0), 0n);
  assert.equal(await c.drawn(0), X(39_000));
  const [, , , poolUsed] = await c.blockOf(0);
  assert.equal(poolUsed, X(39_000));
  // 361,000 core + 39,000 already drawn is usable again without a new draw.
  await (await as(c, payer).commitMany([id()], [X(400_000)], 0)).wait();
  assert.equal(await c.drawn(0), X(39_000));
  await fails(as(c, payer).payMany([big], [Wallet.createRandom().address]), "not committed");
});

test("each commitment pays once, to a real address, in its committed amount", async () => {
  const c = await deployed();
  const a = id(),
    b = id();
  await (await as(c, payer).commitMany([a, b], [X(2), X(3)], 0)).wait();
  const w1 = Wallet.createRandom().address,
    w2 = Wallet.createRandom().address;
  await (await as(c, payer).payMany([a, b], [w1, w2])).wait();
  assert.equal(await c.balanceOf(w1), X(2));
  assert.equal(await c.balanceOf(w2), X(3));
  await fails(as(c, payer).payMany([a], [w1]), "not committed");
  await fails(as(c, payer).payMany([id()], [w1]), "not committed");
  await fails(as(c, payer).commitMany([a], [X(1)], 0), "used id");
  const d = id();
  await (await as(c, payer).commitMany([d], [X(1)], 0)).wait();
  await fails(
    as(c, payer).payMany([d], ["0x0000000000000000000000000000000000000000"]),
    "destination",
  );
});

test("only the owner sets the payer and the authorised amount; a replaced payer is powerless", async () => {
  const c = await deployed();
  await fails(as(c, payer).authorise(X(1)), "OwnableUnauthorizedAccount");
  await fails(as(c, payer).setPayer(await payer.getAddress()), "OwnableUnauthorizedAccount");
  await fails(as(c, stranger).commitMany([id()], [X(1)], 0), "payer");
  const a = id();
  await (await as(c, payer).commitMany([a], [X(1)], 0)).wait();
  await (await c.setPayer(await stranger.getAddress())).wait();
  await fails(as(c, payer).payMany([a], [Wallet.createRandom().address]), "payer");
  await (await as(c, stranger).payMany([a], [Wallet.createRandom().address])).wait();
});

test("ownership moves to a new wallet only when that wallet accepts", async () => {
  const c = await deployed();
  const next = await stranger.getAddress();
  await (await c.transferOwnership(next)).wait();
  assert.equal(await c.owner(), await owner.getAddress());
  await (await as(c, stranger).acceptOwnership()).wait();
  assert.equal(await c.owner(), next);
  await fails(c.authorise(X(1)), "OwnableUnauthorizedAccount");
});

test("annual mints add 2% of each period's opening supply, once each, in order", async () => {
  const c = await deployed();
  await fails(c.mintYear(), "not due");
  const b2 = Number(await c.boundaries(2));
  await warp(b2 + 1);
  await (await c.mintYear()).wait();
  assert.equal(await c.totalSupply(), X(102_000_000));
  await (await c.mintYear()).wait();
  assert.equal(await c.totalSupply(), X(104_040_000));
  assert.equal(await c.balanceOf(await c.getAddress()), X(104_040_000));
  await fails(c.mintYear(), "not due");
});

test("the next block can be enacted only after a public delay and before the schedule ends", async () => {
  const c = await deployed();
  const last = Number(await c.boundaries(5));
  const next = anniversaries(last, 6).slice(1);
  const core = [1, 2, 3, 4, 5].map((n) => X(n * 1000));
  await (await c.proposeBlock(next, core, X(10_000), X(5_000))).wait();
  // Estimation runs against a pending block whose time anvil may move, so send it.
  await assert.rejects(c.enactBlock({ gasLimit: 500000 }).then((t) => t.wait()));
  await warp((await now()) + 7 * 86400 + 1);
  await (await c.enactBlock()).wait();
  assert.equal(await c.scheduledPeriods(), 10n);
  await warp(Number(await c.boundaries(5)) + 1);
  assert.equal(await c.currentPeriod(), 5n);
  await (await as(c, payer).commitMany([id()], [X(1_000)], 5)).wait();
  // Period 5 core is 1,000; its own pool draw is capped at 5,000.
  await (await as(c, payer).commitMany([id()], [X(5_000)], 5)).wait();
  await fails(as(c, payer).commitMany([id()], [X(1)], 5), "year cap");
});
