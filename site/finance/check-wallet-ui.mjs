// Exercise the browser wallet boundary against the local EVM, including the exact transaction calldata.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { Contract, Wallet, JsonRpcProvider, getBytes } from "ethers";
import { CHAIN, USDC } from "./chain.mjs";
const rpc = new JsonRpcProvider("http://127.0.0.1:18545", undefined, {
  cacheTimeout: -1,
  pollingInterval: 150,
});
assert.equal((await rpc.getNetwork()).chainId, BigInt(CHAIN));
assert.match(await rpc.send("web3_clientVersion", []), /anvil/i);
const dir = path.resolve(
  process.env.ATLAS_SEPOLIA_FIXTURE || ".generated/sepolia-rehearsal",
);
const manifest = JSON.parse(fs.readFileSync(path.join(dir, "deployment.json")));
const w = Wallet.createRandom().connect(rpc);
await rpc.send("anvil_setBalance", [w.address, "0x16345785d8a0000"]);
const token = new Contract(
  USDC,
  [
    "function mint(address,uint256)",
    "function balanceOf(address) view returns(uint256)",
  ],
  w,
);
await (await token.mint(w.address, 1000000)).wait();
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  const receipts = [];
  await page.exposeBinding(
    "testWalletRequest",
    async (_source, { method, params }) => {
      switch (method) {
        case "eth_requestAccounts":
          return [w.address];
        case "eth_chainId":
          return "0x14a34";
        case "personal_sign": {
          const [hex, who] = params;
          assert.equal(who, w.address);
          assert.match(hex, /^0x[0-9a-f]+$/);
          return w.signMessage(getBytes(hex));
        }
        case "eth_sendTransaction": {
          const [{ to, data, from, chainId }] = params;
          assert.equal(from, w.address);
          assert.equal(BigInt(chainId), BigInt(CHAIN));
          assert.ok([USDC, manifest.cash].includes(to));
          const tx = await w.sendTransaction({ to, data, chainId });
          await tx.wait();
          receipts.push(tx.hash);
          return tx.hash;
        }
      }
      throw Error("Unexpected wallet request " + method);
    },
  );
  await page.addInitScript(() => {
    window.ethereum = { request: (args) => window.testWalletRequest(args) };
  });
  await page.goto("http://localhost:8893/finance");
  const click = async (id, endpoint) => {
    const reply = page.waitForResponse((r) =>
      r.url().endsWith("/finance/" + endpoint),
    );
    await page.locator("#" + id).click();
    const res = await reply;
    const value = await res.json();
    assert.ok(res.ok(), endpoint + " " + (value.error || res.status()));
    return value;
  };
  await page.locator("#credit").fill("Local wallet test");
  await click("start", "start");
  await page.waitForFunction(
    () => document.getElementById("invite").value.length > 0,
  );
  await click("enrol", "passkey/verify");
  await page.locator("#desk").waitFor();
  await click("link-wallet", "wallet-link");
  await page.waitForFunction(
    (address) =>
      document.getElementById("destination").textContent ===
      "Saved address: " + address,
    w.address,
  );
  await page.locator("#deposit-units").fill("1");
  await page.locator("#deposit").click();
  await page.waitForFunction(() =>
    /^0x[0-9a-f]{64}$/.test(document.getElementById("deposit-tx").value),
  );
  assert.equal(receipts.length, 2);
  await rpc.send("anvil_mine", ["0x42"]);
  await click("confirm-deposit", "confirm-deposit");
  await page.locator("#buy-units").fill("2");
  await page.locator("#buy-price").fill("0.5");
  const bid = await click("bid", "bids");
  assert.equal(bid.reserved, "1000000");
  const cancel = page.waitForResponse((r) =>
    r.url().endsWith("/finance/cancel"),
  );
  await page
    .getByRole("button", { name: /Cancel bid/ })
    .first()
    .click();
  assert.ok((await cancel).ok());
  const account = await page.evaluate(
    async () => await (await fetch("/api/v1/finance/account")).json(),
  );
  assert.equal(account.balances.USDC.available, "1000000");
  assert.equal(account.balances.USDC.reserved, "0");
  console.log(
    "Wallet link, ERC-20 allowance, vault deposit, funded bid and cancellation passed through the buyer UI on the local EVM.",
  );
} finally {
  await browser.close();
  rpc.destroy();
}
