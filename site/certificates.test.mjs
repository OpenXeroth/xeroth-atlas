import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { ContractFactory, JsonRpcProvider, Wallet, ZeroHash, id } from "ethers";
import { compileCertificates } from "./finance/contract.mjs";

test("an authorised relay mints one accepted contribution to the signing wallet and preserves its issued revision", async () => {
  const require = createRequire(import.meta.url);
  const bin = path.join(path.dirname(require.resolve("@foundry-rs/anvil/package.json")), "bin.mjs");
  const child = spawn(bin, ["--port", "18747", "--chain-id", "84532", "--silent"]);
  const exited = once(child, "exit");
  const rpc = new JsonRpcProvider("http://127.0.0.1:18747", 84532, {cacheTimeout: -1, pollingInterval: 50, staticNetwork: true});
  try {
    for (let attempt = 0; ; attempt++) {
      try { await rpc.getBlockNumber(); break; }
      catch (error) {
        if (attempt === 49 || child.exitCode !== null) throw error;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    const [admin, recorder, relay, other] = await rpc.listAccounts();
    const wallet = Wallet.createRandom();
    const {abi, bytecode} = compileCertificates();
    const contract = await new ContractFactory(abi, bytecode, admin).deploy(admin.address);
    await contract.waitForDeployment();
    await (await contract.grantRole(await contract.RECORDER(), recorder.address)).wait();
    await (await contract.grantRole(await contract.CLAIM_RELAYER(), relay.address)).wait();
    const contribution = id("separately-accepted-contribution");
    const revision = id("canonical-public-acceptance-manifest");
    const next = id("canonical-correction-manifest");
    const writer = contract.connect(recorder);
    const minter = contract.connect(relay);
    await assert.rejects(contract.connect(other).record(contribution, revision, ZeroHash));
    await (await writer.record(contribution, revision, ZeroHash)).wait();
    await assert.rejects(contract.ownerOf(contribution));
    await assert.rejects(writer.record(contribution, next, ZeroHash));
    const deadline = (await rpc.getBlock("latest")).timestamp + 600;
    const domain = {name: "Atlas Research Certificate", version: "1", chainId: 84532, verifyingContract: await contract.getAddress()};
    const types = {Claim: [
      {name:"contribution",type:"bytes32"}, {name:"revision",type:"bytes32"},
      {name:"wallet",type:"address"}, {name:"deadline",type:"uint256"}
    ]};
    const signature = await wallet.signTypedData(domain, types, {contribution, revision, wallet:wallet.address, deadline});
    const args = [contribution, revision, wallet.address, deadline, signature];
    await assert.rejects(contract.connect(other).mintClaim(...args));
    await assert.rejects(minter.mintClaim(contribution, revision, other.address, deadline, signature));
    await (await minter.mintClaim(...args)).wait();
    assert.equal(await contract.ownerOf(contribution), wallet.address);
    await assert.rejects(minter.mintClaim.staticCall(...args));
    await (await writer.record(contribution, next, revision)).wait();
    assert.equal(await contract.mintedRevision(contribution), revision);
    assert.equal(await contract.latest(contribution), next);
  } finally {
    rpc.destroy();
    child.kill();
    await exited;
  }
});
