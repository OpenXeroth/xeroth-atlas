// Independently check a published rehearsal receipt using read-only access to a second Base node.
import fs from "node:fs";
import assert from "node:assert/strict";
import {
  JsonRpcProvider,
  Contract,
  Interface,
  ContractFactory,
  keccak256,
  getAddress,
  formatEther,
} from "ethers";
import { compile } from "./deploy.mjs";
import { CHAIN, USDC, events } from "./chain.mjs";

const proof = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
assert.equal(proof.chainId, CHAIN);
assert.equal(proof.network, "public Base Sepolia");
const rpc = new JsonRpcProvider("https://base-sepolia-rpc.publicnode.com");
try {
  assert.equal((await rpc.getNetwork()).chainId, BigInt(CHAIN));
  const receipts = {};
  let fee = 0n;
  for (const label of ["genesis", "backing", "deposit", "payout"]) {
    const r = await rpc.send("eth_getTransactionReceipt", [proof[label]]);
    assert.ok(
      r && r.status === "0x1",
      "Missing or failed " + label + " receipt",
    );
    assert.equal(
      (await rpc.getBlock(Number(BigInt(r.blockNumber)))).hash,
      r.blockHash,
    );
    fee +=
      BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice) + BigInt(r.l1Fee || 0);
    receipts[label] = r;
  }
  const lastBlock = Math.max(
    ...Object.values(receipts).map((r) => Number(BigInt(r.blockNumber))),
  );
  let finalHead = await rpc.getBlock("finalized");
  if (finalHead.number < lastBlock)
    console.log(
      "The independent node is still finalizing the withdrawal block",
      lastBlock,
    );
  const deadline = Date.now() + 10 * 60000;
  while (finalHead.number < lastBlock && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10000));
    finalHead = await rpc.getBlock("finalized");
  }
  assert.ok(
    finalHead.number >= lastBlock,
    "Independent provider has not finalized the withdrawal block",
  );
  assert.equal(getAddress(receipts.genesis.contractAddress), proof.contract);
  const decode = (label, address, abi, type) => {
    const entry = receipts[label].logs
      .filter((l) => getAddress(l.address) === getAddress(address))
      .map((l) => abi.parseLog(l))
      .find((e) => e?.name === type);
    assert.ok(entry, label + " missing " + type);
    return entry.args;
  };
  const token = new Contract(
    proof.contract,
    [
      "function totalSupply() view returns(uint256)",
      "function balanceOf(address) view returns(uint256)",
      "function awards() view returns(address)",
      "function cash() view returns(address)",
      "function operator() view returns(address)",
      "function decimals() view returns(uint8)",
      "function boundaries(uint256) view returns(uint256)",
    ],
    rpc,
  );
  assert.equal(await token.awards(), proof.awardsVault);
  assert.equal(await token.cash(), proof.usdcVault);
  assert.equal(await token.decimals(), 8n);
  const schedule = await Promise.all(
    Array.from({ length: 6 }, (_, year) => token.boundaries(year)),
  );
  const compiled = compile(
    "XerothSepolia.sol",
    fs.readFileSync(
      new URL("../../contracts/XerothSepolia.sol", import.meta.url),
      "utf8",
    ),
  ).XerothSepolia;
  const expected = await new ContractFactory(
    compiled.abi,
    compiled.evm.bytecode.object,
  ).getDeployTransaction(schedule);
  const creation = await rpc.getTransaction(proof.genesis);
  assert.equal(
    keccak256(creation.data),
    keccak256(expected.data),
    "Contract source and constructor must reproduce deployed bytecode",
  );
  const genesis = { blockTag: Number(BigInt(receipts.genesis.blockNumber)) };
  assert.equal(await token.totalSupply(genesis), 10n ** 16n);
  assert.equal(await token.balanceOf(proof.contract, genesis), 10n ** 16n);
  const backed = decode("backing", proof.contract, events, "AwardBacked");
  const deposited = decode("deposit", proof.usdcVault, events, "Deposited");
  const paid = decode("payout", proof.usdcVault, events, "Paid");
  if (proof.instructions) {
    assert.equal(backed.batch, proof.instructions.awardBatch);
    assert.equal(deposited.id, proof.instructions.depositIntent);
    assert.equal(paid.id, proof.instructions.withdrawal);
  }
  assert.equal(backed.units, 100000000n);
  assert.equal(deposited.units, 1250000n);
  assert.equal(paid.destination, proof.destination);
  assert.equal(paid.units, 500000n);
  const erc = new Interface([
    "event Transfer(address indexed from,address indexed to,uint256 value)",
  ]);
  for (const [label, address, from, to, amount] of [
    ["backing", proof.contract, proof.contract, proof.awardsVault, 100000000n],
    [
      "deposit",
      USDC,
      getAddress(receipts.deposit.from),
      proof.usdcVault,
      1250000n,
    ],
    ["payout", USDC, proof.usdcVault, proof.destination, 500000n],
  ]) {
    const t = decode(label, address, erc, "Transfer");
    assert.equal(t.from, from);
    assert.equal(t.to, to);
    assert.equal(t.value, amount);
  }
  const cash = new Contract(
    USDC,
    ["function balanceOf(address) view returns(uint256)"],
    rpc,
  );
  const height = Number(BigInt(receipts.payout.blockNumber));
  const before = { blockTag: height - 1 },
    after = { blockTag: height };
  assert.equal(
    (await cash.balanceOf(proof.destination, after)) -
      (await cash.balanceOf(proof.destination, before)),
    500000n,
  );
  assert.equal(
    await cash.balanceOf(proof.usdcVault, after),
    BigInt(proof.liabilities.USDC),
  );
  assert.equal(
    await token.balanceOf(proof.awardsVault, after),
    BigInt(proof.liabilities.XER),
  );
  console.log(
    "Genesis, award backing, buyer funding, recipient deposit and both vault balances verified at public Base Sepolia block",
    height,
  );
  console.log(
    "Recorded fees for those four transactions:",
    formatEther(fee),
    "test ETH (excludes the USDC approval and bridge).",
  );
} finally {
  rpc.destroy();
}
