// End-to-end payment rehearsal against the public Base Sepolia Atlas:
// a new researcher signs up, declares, connects a wallet and takes on a paid task in the browser;
// submits work; an editor assesses and accepts it; the operator approves; the tokens arrive.
//   node finance/rehearse.mjs        (Chrome at CHROME_PATH or the default macOS location)
// Progress is kept in ~/.config/xeroth-atlas/base-sepolia/rehearsal.json so a run can resume.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { Contract, JsonRpcProvider, Wallet, getBytes } from "ethers";

const base = "https://atlas-sepolia.xeroth.ai";
const root = fileURLToPath(new URL("../", import.meta.url));
const dir = path.join(os.homedir(), ".config/xeroth-atlas/base-sepolia");
const stateFile = path.join(dir, "rehearsal.json");
const operatorKey = fs
  .readFileSync(path.join(os.homedir(), ".config/xeroth-atlas/sepolia/finance-operator"), "utf8")
  .trim();
const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile)) : {};
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), { mode: 0o600 });
const log = (...a) => console.log(new Date().toISOString(), ...a);
async function step(name, fn) {
  if (!(name in state)) {
    state[name] = await fn();
    save();
    log("done", name);
  }
  return state[name];
}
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
    authorization: "Bearer " + operatorKey,
  });
const act = (action, b, key) =>
  call("/actions/" + action, new URLSearchParams(b), key ? { authorization: "Bearer " + key } : {});

const status = await call("/api/v1/finance/status");
const rpc = new JsonRpcProvider("https://sepolia.base.org", 84532, { staticNetwork: true });
const token = new Contract(status.token, ["function balanceOf(address) view returns (uint256)"], rpc);
const wallet = await step("wallet", () => {
  const w = Wallet.createRandom();
  return { address: w.address, privateKey: w.privateKey };
});
const signer = new Wallet(wallet.privateKey);

// The editor who independently assesses and accepts the submission.
const editor = await step("editor", async () => {
  const user = await act("register", { credit: "Payment rehearsal editor " + Date.now() });
  const me = await call("/api/v1/account", null, { authorization: "Bearer " + user.personal_key });
  execFileSync(
    path.join(root, "node_modules/.bin/wrangler"),
    ["d1", "execute", "DB", "--remote", "--config", path.join(root, "wrangler.sepolia.json"),
     "--command", "UPDATE desk_accounts SET role='editor' WHERE id='" + me.id + "'"],
    { cwd: root, stdio: "pipe" },
  );
  return { key: user.personal_key, id: me.id };
});
const q = await step("question", async () => (await call("/api/v1/questions")).results[0]);
const task = await step("task", () =>
  op("task", {
    id: "rehearsal-" + Date.now(),
    role: "reader",
    target: q.id,
    revision: q.revision,
    units: "250000000",
    places: 1,
    terms: {
      deliverable: "A bounded reading of the target question with its source location",
      standard: "Accepted by an independent editor against the cited source",
      dispute: "Reply to the decision within 14 days at research@xeroth.ai",
      submitBy: Date.now() + 2 * 86400000,
      reviewBy: Date.now() + 3 * 86400000,
      payBy: Date.now() + 4 * 86400000,
    },
  }),
);

// The researcher's journey through the account page.
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
// The researcher's signed-in browser state is kept privately so a long wait can be resumed.
const sessionFile = path.join(dir, "rehearsal-browser.json");
const resumed = state.researcher && fs.existsSync(sessionFile);
const ctx = await browser.newContext({
  locale: "en-GB",
  ...(resumed ? { storageState: sessionFile } : {}),
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
});
await page.exposeFunction("rehearsalSign", (hex) => signer.signMessage(getBytes(hex)));
await page.addInitScript((address) => {
  window.ethereum = {
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
      if (method === "eth_chainId") return "0x14a34";
      if (method === "wallet_requestPermissions") return [];
      if (method === "personal_sign") return window.rehearsalSign(params[0]);
      throw Error("Unsupported " + method);
    },
  };
}, wallet.address);
const post = async (button, route) => {
  const out = page.waitForResponse((r) => r.url().endsWith(route) && r.request().method() === "POST");
  await page.locator(button).click();
  const r = await out;
  if (!r.ok()) throw Error(route + " " + r.status() + " " + (await r.text()) + " / " + (await page.locator("#message").innerText()));
  return r.json();
};
const keep = async () => {
  await ctx.storageState({ path: sessionFile });
  fs.chmodSync(sessionFile, 0o600);
};
try {
  await page.goto(base + "/account");
  if (!resumed) {
  await page.locator("#credit").fill("Payment rehearsal researcher " + Date.now());
  const created = await post("#start", "/finance/start");
  state.researcher = { id: created.owner, key: created.researchKey };
  save();
  await page.waitForFunction(() => document.getElementById("invite").value.length > 0);
  await post("#enrol", "/passkey/verify");
  await page.locator("#desk").waitFor();
  await page.locator("#legal-name").fill("Ada Rehearsal Lovelace");
  await page.locator("#residence").fill("GB");
  await page.locator("#work-countries").fill("GB");
  const declared = await post("#declare", "/finance/declaration");
  assert.equal(declared.screening.result, "clear");
  await post("#link-wallet", "/finance/wallet-link");
  await page.waitForFunction((a) => document.getElementById("destination").textContent.includes(a), wallet.address);
  log("researcher declared and connected", wallet.address);
  await page.getByRole("button", { name: "Take on this task" }).click();
  await page.waitForFunction(() => document.getElementById("claims").textContent.includes("Committing"));
  log("task taken; waiting for the on-chain commitment to finalize");
  }
  const account = () => page.evaluate(() => fetch("/api/v1/finance/account").then((r) => r.json()));
  const waitFor = async (status, minutes) => {
    for (let i = 0; i < minutes * 2; i++) {
      const a = await account();
      const c = a.claims.find((c) => c.task === task.id);
      if (c?.status === status) return c;
      if (i % 10 === 0) {
        await keep();
        log("claim", c?.status, JSON.stringify(await op("settlement", {})));
      }
      await new Promise((r) => setTimeout(r, 30000));
    }
    throw Error("Timed out waiting for " + status);
  };
  const committed = await waitFor("committed", 480);
  state.commitTx = committed.commitTx;
  save();

  // The researcher submits work through the contribution desk with their research key.
  if (!state.draft) {
  const scientific = {
    target: q.id,
    revision: q.revision,
    title: "Payment rehearsal: two-pixel gain normalization",
    finding: "For a flat reference at gains one and two, normalization by the larger amplitude gives one half and one.",
    method: "Multiply the two unit entries by their detector gains and divide both by two.",
    limits: "Two pixels with a flat reference and nonzero gains.",
    next: "Check a second pair of unequal gains.",
    assistance: "Synthetic testnet payment rehearsal operated by a test runner.",
    evidence: "https://arxiv.org/abs/1904.10695v1",
    locator: "Synthetic two-pixel check against the cited normalization example.",
    contact: "",
    attachment1_text: "The maximum is two. The normalized entries are one half and one.",
    attachment1_purpose: "explanation",
  };
  const pre = await act("preview", scientific, state.researcher.key);
  const draft = await act("submit", { ...scientific, preview: pre.preview, attest: "yes" }, state.researcher.key);
  const assessment = await act("assess", { draft: draft.id, reason: "Synthetic check: one divided by two is one half.", inspected: scientific.locator }, editor.key);
  await act("decide", {
    draft: draft.id,
    decision: "accepted",
    proposal_sha: pre.preview,
    assessment: assessment.assessment,
    previous_question_review: q.question_review_revision || "",
    disposition: "narrowed",
    reason: "Retain this testnet submission as a bounded calculation.",
  }, editor.key);
  state.draft = draft.id;
  save();
  }
  const draft = { id: state.draft };

  const mine = (await account()).claims.find((c) => c.task === task.id);
  if (mine.status === "committed") {
    await page.reload();
    await page.locator("#claims input").first().fill(draft.id);
    await page.locator("#claims input").nth(1).fill("GB");
    await post("text=Submit for this task", "/finance/claims/submit");
  }
  const approved = await op("approve", { claim: mine.id });
  assert.ok(["approved", "paying", "paid"].includes(approved.status));
  log("approved; waiting for payment to finalize");
  const paid = await waitFor("paid", 480);
  const balance = await token.balanceOf(wallet.address);
  assert.equal(paid.paidTo, wallet.address);
  assert.equal(balance, 250000000n);
  state.result = {
    researcher: state.researcher.id,
    wallet: wallet.address,
    task: task.id,
    commitTx: committed.commitTx,
    payTx: paid.payTx,
    balance: String(balance),
  };
  save();
  log("PAID", JSON.stringify(state.result));
} finally {
  await browser.close();
  rpc.destroy();
}
