// End-to-end product exercise. Credentials, virtual passkeys and signer state stay outside releases.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { Contract, Wallet, JsonRpcProvider, keccak256 } from "ethers";
import { deploy } from "./deploy.mjs";
import { CHAIN, USDC } from "./chain.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const local = process.argv.includes("--local"),
  prepareOnly = process.argv.includes("--prepare");
const privateDir = path.join(os.homedir(), ".config/xeroth-atlas/sepolia");
const publicRun = process.env.ATLAS_SEPOLIA_RUN;
if (publicRun && !/^[a-z0-9-]{3,60}$/.test(publicRun))
  throw Error("Invalid public run name");
const base = local
  ? "http://localhost:8893"
  : publicRun
    ? "https://atlas-sepolia.xeroth.ai"
    : "https://xeroth-atlas-sepolia.graham-8a8.workers.dev";
const dir = local
  ? path.resolve(
      process.env.ATLAS_SEPOLIA_FIXTURE ||
        path.join(root, ".generated/sepolia-rehearsal"),
    )
  : publicRun
    ? path.join(privateDir, "rehearsals", publicRun)
    : privateDir;
if (!local && publicRun) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const installation = local ? dir : privateDir;
const statefile = path.join(dir, "journey.json");
const state = fs.existsSync(statefile)
  ? JSON.parse(fs.readFileSync(statefile))
  : { run: crypto.randomUUID() };
const save = () => {
  const tmp = statefile + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, statefile);
};
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ops = local
  ? fs
      .readFileSync(
        path.resolve(
          process.env.ATLAS_SEPOLIA_VARS || path.join(root, ".dev.vars"),
        ),
        "utf8",
      )
      .match(/^FINANCE_OPERATOR=(.+)$/m)[1]
  : fs.readFileSync(path.join(installation, "finance-operator"), "utf8").trim();
const url = local ? "http://127.0.0.1:18545" : "https://sepolia.base.org";
const rpc = new JsonRpcProvider(url, undefined, {
  cacheTimeout: -1,
  pollingInterval: 1000,
});
const signer = new Wallet(
  JSON.parse(
    fs.readFileSync(path.join(installation, "operator.json")),
  ).privateKey,
  rpc,
);
assert.equal((await rpc.getNetwork()).chainId, 84532n);
async function call(route, body, headers = {}) {
  const res = await fetch(base + route, {
    method: body ? "POST" : "GET",
    headers: { accept: "application/json", origin: base, ...headers },
    ...(body ? { body } : {}),
  });
  const text = await res.text();
  if (!res.ok) throw Error(route + " " + res.status + " " + text.slice(0, 450));
  return JSON.parse(text);
}
const op = (route, b) =>
  call("/api/v1/finance/operator/" + route, JSON.stringify(b), {
    "Content-Type": "application/json",
    authorization: "Bearer " + ops,
  });
const act = (action, b, auth) =>
  call(
    "/actions/" + action,
    new URLSearchParams(b),
    auth ? { authorization: "Bearer " + auth } : {},
  );
async function step(name, fn) {
  if (!(name in state)) {
    state[name] = await fn();
    save();
  }
  return state[name];
}
const conf = await call("/api/v1/finance/status");
assert.equal(conf.chainId, CHAIN);
for (const name of ["reader", "buyer", "reviewer"])
  await step(name, async () => {
    const user = await act("register", { credit: "Sepolia exercise " + name });
    return {
      key: user.personal_key,
      ...(await call("/api/v1/account", null, {
        authorization: "Bearer " + user.personal_key,
      })),
    };
  });
if (!state.reviewerReady) {
  assert.match(state.reviewer.id, /^[a-f0-9-]{36}$/);
  execFileSync(
    path.join(root, "node_modules/.bin/wrangler"),
    [
      "d1",
      "execute",
      "DB",
      local ? "--local" : "--remote",
      "--config",
      path.join(root, "wrangler.sepolia.json"),
      "--command",
      "UPDATE desk_accounts SET role='editor' WHERE id='" +
        state.reviewer.id +
        "'",
    ],
    { cwd: root, stdio: "pipe" },
  );
  state.reviewerReady = true;
  save();
}
const q = await step(
  "question",
  async () => (await call("/api/v1/questions")).results[0],
);
const amount = "100000000";
const scientific = {
  target: q.id,
  revision: q.revision,
  title: "Testnet exercise: two-pixel gain normalization",
  finding:
    "For a flat reference at gains one and two, normalization by the larger amplitude gives one half and one.",
  method:
    "Multiply the two unit entries by their detector gains and divide both by two.",
  limits: "Two pixels with a flat reference and nonzero gains.",
  next: "Check a second pair of unequal gains.",
  assistance:
    "Synthetic testnet award exercise. The reviewer account and contributor are operated by the same test runner.",
  evidence: "https://arxiv.org/abs/1904.10695v1",
  locator: "Synthetic two-pixel check against the cited normalization example.",
  contact: "",
  attachment1_text:
    "The maximum is two. The normalized entries are one half and one.",
  attachment1_purpose: "explanation",
};
await step("offer", () =>
  op("offer", {
    slot: state.run,
    owner: state.reader.id,
    target: q.id,
    revision: q.revision,
    role: "reader",
    units: amount,
  }),
);
const pre = await step("preview", () =>
  act("preview", scientific, state.reader.key),
);
const draft = await step("draft", () =>
  act(
    "submit",
    { ...scientific, preview: pre.preview, attest: "yes" },
    state.reader.key,
  ),
);
await step("commission", () =>
  op("commission", { draft: draft.id, slot: state.run, role: "reader" }),
);
if (local && !state.decision) {
  // Exercise independent referee commissioning without releasing an extra on-chain award.
  await step("refereeOffer", () =>
    op("offer", {
      slot: state.run + "-review",
      owner: state.reviewer.id,
      target: q.id,
      revision: q.revision,
      role: "referee",
      units: "30000000",
    }),
  );
  await step("refereeCommission", () =>
    op("commission", {
      draft: draft.id,
      slot: state.run + "-review",
      role: "referee",
    }),
  );
}
const assessment = await step("assessment", () =>
  act(
    "assess",
    {
      draft: draft.id,
      reason: "Synthetic workflow check: one divided by two equals one half.",
      inspected: scientific.locator,
    },
    state.reviewer.key,
  ),
);
if (local && state.refereeCommission) {
  const reviewed = await step("approvedReferee", () =>
    op("approve", { draft: draft.id, role: "referee" }),
  );
  assert.equal(reviewed.owner, state.reviewer.id);
  assert.equal(reviewed.assessment, assessment.assessment);
}
await step("decision", () =>
  act(
    "decide",
    {
      draft: draft.id,
      decision: "accepted",
      proposal_sha: pre.preview,
      assessment: assessment.assessment,
      previous_question_review: q.question_review_revision || "",
      disposition: "narrowed",
      reason: "Retain this testnet submission as a bounded calculation.",
    },
    state.reviewer.key,
  ),
);
const award = await step("approved", () =>
  op("approve", { draft: draft.id, role: "reader" }),
);
console.log("Approved wallet-free research award", award.id);
if (prepareOnly) {
  process.exit(0);
}
const m = await deploy(
  url,
  path.join(installation, "operator.json"),
  path.join(installation, "deployment.json"),
);
assert.equal(
  conf.token?.toLowerCase(),
  m.token.toLowerCase(),
  "Bind deployed testnet contracts to the Worker",
);
const token = new Contract(
  m.token,
  [
    "function back(bytes32,uint256)",
    "function balanceOf(address) view returns(uint256)",
  ],
  signer,
);
const usdc = new Contract(
  USDC,
  [
    "function approve(address,uint256) returns(bool)",
    "function balanceOf(address) view returns(uint256)",
  ],
  signer,
);
const vault = new Contract(
  m.cash,
  [
    "function deposit(bytes32,uint256)",
    "function pay(bytes32,address,uint256)",
  ],
  signer,
);
async function send(label, method, args) {
  const signed = await step(label + "Signed", async () =>
    signer.signTransaction(
      await signer.populateTransaction(
        await method.populateTransaction(...args),
      ),
    ),
  );
  const hash = keccak256(signed);
  if (!(await rpc.getTransaction(hash))) await rpc.broadcastTransaction(signed);
  const receipt = await rpc.waitForTransaction(hash, 1, 120000);
  assert.equal(receipt?.status, 1);
  console.log(label, hash);
  return hash;
}
const backing = await send("backing", token.back, [award.batch, award.units]);
async function waitFinal(hash) {
  const r = await rpc.getTransactionReceipt(hash);
  assert.ok(r);
  if (local) await rpc.send("anvil_mine", ["0x42"]);
  const start = Date.now();
  while (Date.now() - start < 50 * 60000) {
    const head = await rpc.send("eth_getBlockByNumber", ["finalized", false]);
    if (head && BigInt(head.number) >= BigInt(r.blockNumber)) return;
    await delay(15000);
  }
  throw Error("Timed out awaiting Base finality " + hash);
}
function requireOk(r) {
  assert.ok(r.ok(), "Financial reauthentication failed");
}
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox"],
});
async function client(name) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  await page.goto(base + "/finance");
  await page.locator("#login").waitFor();
  if (state[name + "Passkey"]) {
    await cdp.send("WebAuthn.addCredential", {
      authenticatorId,
      credential: state[name + "Passkey"],
    });
    await page.locator("#login").click();
  } else {
    const { invite } = await op("invite", { owner: state[name].id });
    await page.locator("#invite").fill(invite);
    await page.locator("#enrol").click();
  }
  await page
    .locator("#desk")
    .waitFor({ timeout: 20000 })
    .catch(async (e) => {
      throw Error(
        "Passkey " +
          name +
          " " +
          (await page.locator("#message").innerText()) +
          " " +
          e.message,
      );
    });
  const remember = async () => {
    state[name + "Passkey"] = (
      await cdp.send("WebAuthn.getCredentials", { authenticatorId })
    ).credentials[0];
    save();
  };
  await remember();
  const api = async (route, b, requestId) =>
    page.evaluate(
      async ({ route, b, requestId }) => {
        const r = await fetch(
          "/api/v1/finance/" + route,
          b
            ? {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "Idempotency-Key": requestId || crypto.randomUUID(),
                },
                body: JSON.stringify(b),
              }
            : {},
        );
        const v = await r.json();
        if (!r.ok) throw Error(route + ": " + v.error);
        return v;
      },
      { route, b, requestId },
    );
  return { page, api, remember, context };
}
try {
  const buyer = await client("buyer"),
    reader = await client("reader");
  const intent = await step("intent", () =>
    buyer.api(
      "deposit-intents",
      { payer: signer.address, units: "1250000" },
      "journey-intent",
    ),
  );
  await send("allowance", usdc.approve, [m.cash, intent.units]);
  const deposit = await send("deposit", vault.deposit, [
    intent.id,
    intent.units,
  ]);
  console.log("Awaiting finality for funding and deposit");
  await waitFinal(deposit);
  // Finality may take longer than a financial session; reauthenticate each owner.
  for (const client of [buyer, reader]) {
    const auth = client.page.waitForResponse((r) =>
      r.url().endsWith("/passkey/verify"),
    );
    await client.page.locator("#login").click();
    requireOk(await auth);
    await client.remember();
  }
  await op("back", { id: award.id, hash: backing });
  await buyer.api("confirm-deposit", { intent: intent.id, hash: deposit });
  if (!state.fill) {
    await reader.page.reload();
    await reader.page.locator("#desk").waitFor();
    const before = await reader.api("account");
    assert.equal(before.wallet, null);
    assert.equal(before.balances.XER.available, amount);
    await reader.page.selectOption("#currency", "GBP");
    await reader.page.locator("#save-currency").click();
    await reader.page.waitForFunction(
      () => !document.getElementById("save-currency").disabled,
    );
    const order = await step("bid", () =>
      buyer.api(
        "bids",
        {
          units: "200000000",
          price: "625000000000",
          expires: Date.now() + 86400000,
        },
        "journey-bid",
      ),
    );
    assert.equal(order.reserved, "1250000");
    await reader.page.locator("#sell-units").fill("0.8");
    await reader.page.locator("#quote").click();
    await reader.page.waitForFunction(
      () => !document.getElementById("fill").disabled,
    );
    const preview = await reader.page.locator("#sale-preview").innerText();
    assert.match(preview, /0\.5 test USDC/);
    assert.match(preview, /£/);
    const response = reader.page.waitForResponse((r) =>
      r.url().endsWith("/finance/fills"),
    );
    await reader.page.locator("#fill").click();
    const fill = await (await response).json();
    assert.equal(fill.net, "500000");
    assert.equal(fill.valuation.currency, "GBP");
    assert.ok(fill.valuation.display);
    state.fill = fill;
    state.previewText = preview;
    save();
  }
  if (!state.withdrawal) {
    await reader.page.locator("#login").click();
    await reader.page.waitForFunction(
      () => !document.getElementById("login").disabled,
    );
    await reader.remember();
    const recipient = await step(
      "recipientPrivate",
      () => Wallet.createRandom().privateKey,
    );
    const recipientWallet = new Wallet(recipient);
    const c = await reader.api("wallet-challenge", {
      address: recipientWallet.address,
    });
    await reader.api("wallet-link", {
      signature: await recipientWallet.signMessage(c.message),
    });
    const balances = await reader.api("account");
    assert.equal(balances.balances.XER.available, "20000000");
    assert.equal(balances.balances.USDC.available, "500000");
    await step("recipientBefore", async () =>
      String(await usdc.balanceOf(recipientWallet.address)),
    );
    await reader.page.locator("#withdraw-units").fill("0.5");
    const response = reader.page.waitForResponse((r) =>
      r.url().endsWith("/finance/withdrawals"),
    );
    await reader.page.locator("#withdraw").click();
    const w = await (await response).json();
    assert.equal(w.status, "pending");
    state.withdrawal = w;
    save();
  }
  const w = await op("payment", { id: state.withdrawal.id });
  const payout = await send("payout", vault.pay, [
    w.id,
    w.destination,
    w.units,
  ]);
  console.log("Awaiting finality for withdrawal");
  await waitFinal(payout);
  await op("paid", { id: w.id, hash: payout });
  assert.equal(
    (await usdc.balanceOf(w.destination)) - BigInt(state.recipientBefore),
    500000n,
  );
  const liabilities = await op("liabilities", {});
  assert.equal(String(await token.balanceOf(m.awards)), liabilities.XER);
  assert.equal(String(await usdc.balanceOf(m.cash)), liabilities.USDC);
  const accounts = {};
  for (const [name, client] of Object.entries({ buyer, reader })) {
    const verified = client.page.waitForResponse((r) =>
      r.url().endsWith("/passkey/verify"),
    );
    await client.page.locator("#login").click();
    requireOk(await verified);
    await client.remember();
    accounts[name] = await client.api("account");
  }
  if (local) {
    const terms = {
      owner: state.buyer.id,
      target: q.id,
      revision: q.revision,
      role: "second-referee",
      units: "15000000",
      slot: state.run + "-sample",
      reviewReason: "sample",
    };
    await op("offer", terms);
    const commissioned = await op("commission", {
      draft: draft.id,
      role: terms.role,
      slot: terms.slot,
    });
    await buyer.api("sample-report", {
      award: commissioned.id,
      publication: commissioned.samplePublication,
      revision: commissioned.revision,
      report:
        "Recomputed the two synthetic entries independently and checked their correspondence with the published calculation.",
    });
    const sampled = await op("approve", { draft: draft.id, role: terms.role });
    assert.equal(sampled.owner, state.buyer.id);
    assert.equal(sampled.status, "approved");
    const bonus = {
      owner: state.reader.id,
      target: q.id,
      revision: q.revision,
      role: "publication",
      units: "10000000",
      slot: state.run + "-journal",
      study: draft.id,
      doi: "10.0000/" + state.run,
      peerReviewed: true,
    };
    await op("offer", bonus);
    await assert.rejects(
      op("offer", { ...bonus, slot: state.run + "-duplicate" }),
    );
    await op("commission", {
      draft: draft.id,
      role: bonus.role,
      slot: bonus.slot,
    });
    assert.equal(
      (await op("approve", { draft: draft.id, role: bonus.role })).doi,
      bonus.doi,
    );
  }
  const statement = await reader.api("statement");
  assert.ok(
    statement.sales.some(
      (s) =>
        s.event === state.fill.event &&
        s.net === "500000" &&
        s.valuation.currency === "GBP",
    ),
  );
  assert.ok(
    accounts.reader.withdrawals.some(
      (p) => p.id === w.id && p.status === "paid" && p.hash === payout,
    ),
  );
  assert.equal(accounts.reader.balances.XER.available, "20000000");
  assert.equal(accounts.reader.balances.USDC.available, "0");
  assert.equal(accounts.reader.balances.USDC.pending, "0");
  // The shared book gives earlier equally priced bids priority. Attribute the
  // synthetic buyer's spend using its journal, including partial matches.
  const buyerStatement = await buyer.api("statement");
  const buyerFills = buyerStatement.journal.filter(
    (row) => row.event === state.fill.event,
  );
  const matched = buyerFills
    .filter((row) => row.asset === "XER" && row.bucket === "available")
    .reduce((sum, row) => sum + BigInt(row.delta), 0n);
  const spent = buyerFills
    .filter((row) => row.asset === "USDC" && row.bucket === "reserved")
    .reduce((sum, row) => sum - BigInt(row.delta), 0n);
  assert.ok(matched >= 0n && matched <= 80000000n);
  assert.equal(spent, (matched * 625000n) / 100000000n);
  const cash = accounts.buyer.balances.USDC;
  assert.equal(
    BigInt(cash.available) + BigInt(cash.reserved),
    1250000n - spent,
  );
  assert.equal(BigInt(accounts.buyer.balances.XER.available), matched);
  const report = {
    network: local ? "local Anvil rehearsal" : "public Base Sepolia",
    chainId: CHAIN,
    site: base + "/finance",
    contract: m.token,
    awardsVault: m.awards,
    usdcVault: m.cash,
    genesis: m.hash,
    award: award.id,
    instructions: {
      awardBatch: award.batch,
      depositIntent: intent.id,
      withdrawal: w.id,
    },
    role: award.role,
    earnedWithoutWallet: "1 Xeroth",
    fundedBid: "1.25 test USDC",
    sold: "0.8 Xeroth",
    received: "0.50 test USDC",
    valuation: state.fill.valuation,
    preview: state.previewText,
    withdrawn: "0.50 test USDC",
    destination: w.destination,
    backing,
    deposit,
    payout,
    liabilities,
    researcherBalances: accounts.reader.balances,
    buyerBalances: accounts.buyer.balances,
    statementCurrency: state.fill.valuation.currency,
    withdrawalStatus: "paid",
  };
  fs.writeFileSync(
    path.join(dir, "verified-journey.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
  rpc.destroy();
}
