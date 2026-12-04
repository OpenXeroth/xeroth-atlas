// Rehearse a distinct, explicitly synthetic accepted contribution on Base Sepolia.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  Contract, ContractFactory, JsonRpcProvider, Transaction, Wallet, ZeroHash,
  getCreateAddress, id, parseEther,
} from "ethers";
import { compileCertificates } from "./contract.mjs";

const dir = path.join(os.homedir(), ".config/xeroth-atlas/base-sepolia");
const journal = path.join(dir, "certificate-rehearsal.json");
const rpc = new JsonRpcProvider("https://sepolia.base.org", undefined, {cacheTimeout: -1});
const state = fs.existsSync(journal) ? JSON.parse(fs.readFileSync(journal)) : {transactions:{}};
const readSigner = name => {
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, name + ".json")));
  if (cfg.chainId !== 84532) throw Error("Expected an Atlas testnet signer");
  return new Wallet(cfg.privateKey, rpc);
};
function save() {
  fs.writeFileSync(journal + ".tmp", JSON.stringify(state), {mode: 0o600});
  fs.renameSync(journal + ".tmp", journal);
}
function fixtureWallet(name) {
  if (!state[name]) { state[name] = Wallet.createRandom().privateKey; save(); }
  return new Wallet(state[name], rpc);
}
async function submit(name, wallet, draft) {
  let row = state.transactions[name];
  if (!row) {
    const request = await wallet.populateTransaction(draft);
    const signed = await wallet.signTransaction(request);
    const hash = Transaction.from(signed).hash;
    row = state.transactions[name] = {hash, signed};
    save();
  }
  let receipt = await rpc.getTransactionReceipt(row.hash);
  if (!receipt) {
    if (!await rpc.getTransaction(row.hash)) await rpc.broadcastTransaction(row.signed);
    receipt = await rpc.waitForTransaction(row.hash, 2, 180000);
  }
  assert.equal(receipt?.status, 1, "Incomplete test transaction " + name);
  return receipt;
}
try {
  assert.equal((await rpc.getNetwork()).chainId, 84532n);
  const admin = readSigner("deployer"), relay = readSigner("payer");
  const recorder = fixtureWallet("recorder"), claimant = fixtureWallet("claimant");
  const recipient = fixtureWallet("recipient");
  const {abi,bytecode} = compileCertificates();
  const factory = new ContractFactory(abi,bytecode,admin);
  const deployment = await submit("deploy",admin,await factory.getDeployTransaction(admin.address));
  const address = deployment.contractAddress;
  assert.equal(address, getCreateAddress({from:admin.address,nonce:Transaction.from(state.transactions.deploy.signed).nonce}));
  const contract = new Contract(address,abi,rpc);
  await submit("recorder-role",admin,await contract.grantRole.populateTransaction(await contract.RECORDER(),recorder.address));
  await submit("relay-role",admin,await contract.grantRole.populateTransaction(await contract.CLAIM_RELAYER(),relay.address));
  for (const [name, wallet] of [["recorder",recorder],["claimant",claimant]]) {
    await submit(name+"-test-gas",admin,{to:wallet.address,value:parseEther("0.000035")});
  }
  const contribution=id("Atlas Base Sepolia synthetic certificate rehearsal v1");
  const revision=id("Atlas test fixture: standalone integer sum 1+2=3, revision 1");
  const next=id("Atlas test fixture: standalone integer sum 1+2=3, revision 2, corrected attribution note");
  await submit("record",recorder,await contract.record.populateTransaction(contribution,revision,ZeroHash));
  if (!state.claim) {
    await assert.rejects(contract.ownerOf(contribution));
    const deadline=(await rpc.getBlock("latest")).timestamp + 86400;
    const domain={name:"Atlas Research Certificate",version:"1",chainId:84532,verifyingContract:address};
    const types={Claim:[{name:"contribution",type:"bytes32"},{name:"revision",type:"bytes32"},{name:"wallet",type:"address"},{name:"deadline",type:"uint256"}]};
    state.claim={deadline,signature:await claimant.signTypedData(domain,types,{contribution,revision,wallet:claimant.address,deadline})};
    save();
  }
  const claim=[contribution,revision,claimant.address,state.claim.deadline,state.claim.signature];
  await submit("claim",relay,await contract.mintClaim.populateTransaction(...claim));
  assert.equal(await contract.mintedRevision(contribution),revision);
  await assert.rejects(contract.connect(relay).mintClaim.staticCall(...claim));
  await submit("transfer",claimant,await contract.transferFrom.populateTransaction(claimant.address,recipient.address,contribution));
  await submit("correction",recorder,await contract.record.populateTransaction(contribution,next,revision));
  assert.equal(await contract.ownerOf(contribution),recipient.address);
  assert.equal(await contract.latest(contribution),next);
  assert.equal(await contract.mintedRevision(contribution),revision);
  assert.equal(await contract.resultOf(revision),contribution);
  assert.equal(await contract.resultOf(next),contribution);
  console.log(JSON.stringify({chain:84532,contract:address,contribution,revision,corrected_revision:next,
    first_wallet:claimant.address,transferred_to:recipient.address,
    transactions:Object.fromEntries(Object.entries(state.transactions).map(([k,v])=>[k,v.hash]))},null,2));
} finally { rpc.destroy(); }
