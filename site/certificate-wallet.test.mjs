import { test } from "node:test";
import assert from "node:assert/strict";
import { Wallet, Interface, id } from "ethers";
import { verifyWalletDigest } from "./certificate-claim.mjs";

test("certificate claim verifies an owned key locally and a contract wallet on the designated chain", async (t) => {
  const wallet = Wallet.createRandom();
  const digest = id("Atlas certificate wallet test");
  const chain = {chainId:84532,rpcUrl:"https://node.invalid"};
  const contract = new Interface(["function isValidSignature(bytes32,bytes) view returns(bytes4)"]);
  const calls = [];
  let reportedChain = "0x14a34";
  let magic = "0x1626ba7e";
  t.mock.method(globalThis,"fetch", async (url, options) => {
    assert.equal(url,chain.rpcUrl);
    const {method,params} = JSON.parse(options.body);
    calls.push(method);
    if (method === "eth_chainId") return Response.json({result:reportedChain});
    assert.equal(method,"eth_call");
    assert.equal(params[0].to,wallet.address);
    assert.equal(params[0].data,contract.encodeFunctionData("isValidSignature",[digest,"0x1234"]));
    return Response.json({result:contract.encodeFunctionResult("isValidSignature",[magic])});
  });
  await verifyWalletDigest(chain,wallet.address,digest,wallet.signingKey.sign(digest).serialized);
  assert.deepEqual(calls,[]);
  await verifyWalletDigest(chain,wallet.address,digest,"0x1234");
  assert.deepEqual(calls,["eth_chainId","eth_call"]);
  magic = "0xffffffff";
  await assert.rejects(verifyWalletDigest(chain,wallet.address,digest,"0x1234"),/did not match/);
  reportedChain = "0x2105";
  await assert.rejects(verifyWalletDigest(chain,wallet.address,digest,"0x1234"),/Wrong network/);
  assert.equal(calls.at(-1),"eth_chainId");
  await assert.rejects(verifyWalletDigest(chain,wallet.address,digest,"n/a"),/valid signature/);
});
