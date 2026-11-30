import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Ledger } from "./finance/ledger.mjs";

function fixture() {
  const db = new DatabaseSync(":memory:");
  const ledger = new Ledger({
    exec(sql, ...args) {
      if (sql.startsWith("CREATE TABLE")) {
        db.exec(sql);
        return;
      }
      const stmt = db.prepare(sql);
      const rows = stmt.all(...args);
      return { toArray: () => rows };
    },
  });
  const atomic = (fn) => {
    db.exec("BEGIN");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const seed = (asset, who, amount) =>
    atomic(() =>
      ledger.recordCredit(asset, who, amount, who, {
        hash: asset,
        index: "0",
        block: "b",
      }),
    );
  const cmd = (who, action, body, id) =>
    atomic(() => ledger.command(who, action, body, id, 1000));
  return { db, ledger, seed, cmd, atomic };
}
test("partially filled funded bid can be cancelled without losing or inventing either asset", () => {
  const { ledger, seed, cmd } = fixture();
  seed("XER", "reader", "100000000");
  seed("USDC", "buyer", "1250000");
  const b = cmd(
    "buyer",
    "bids",
    { units: "200000000", price: "625000000000", expires: 90000 },
    "one",
  );
  const q = cmd("reader", "sell-quotes", { units: "80000000" }, "quote");
  assert.equal(q.net, "500000");
  const fill = cmd("reader", "fills", { quote: q.id }, "sale");
  assert.deepEqual(cmd("reader", "fills", { quote: q.id }, "sale"), fill);
  assert.deepEqual(ledger.liabilities(), { XER: "100000000", USDC: "1250000" });
  assert.throws(() => cmd("reader", "fills", { quote: q.id }, "again"));
  cmd("buyer", "cancel", { bid: b.bid }, "cancel");
  assert.equal(ledger.balance("buyer", "USDC"), 750000n);
  assert.equal(ledger.balance("reader", "XER"), 20000000n);
  assert.equal(ledger.balance("reader", "USDC"), 500000n);
});
test("stale competing sale and reused deposit roll back; self-bids have no sellable depth", () => {
  const { ledger, seed, cmd, atomic } = fixture();
  seed("XER", "a", "100000000");
  seed("USDC", "b", "1000000");
  atomic(() =>
    ledger.move(
      "XER",
      50000000n,
      ["a", "available"],
      ["c", "available"],
      "split",
    ),
  );
  cmd(
    "b",
    "bids",
    { units: "50000000", price: "1000000000000", expires: 90000 },
    "bid",
  );
  const a = cmd("a", "sell-quotes", { units: "50000000" }, "quote"),
    c = cmd("c", "sell-quotes", { units: "50000000" }, "quote");
  cmd("a", "fills", { quote: a.id }, "sell");
  assert.throws(() => cmd("c", "fills", { quote: c.id }, "sell"));
  assert.equal(ledger.balance("c", "XER"), 50000000n);
  assert.throws(() => seed("USDC", "b", "1000000"));
  cmd(
    "b",
    "bids",
    { units: "50000000", price: "1000000000000", expires: 90000 },
    "next",
  );
  assert.throws(() => cmd("b", "sell-quotes", { units: "1" }, "self"));
});
test("fractional awards, enormous balances and expiry retain exact units", () => {
  const { ledger, seed, cmd, atomic } = fixture();
  seed("XER", "a", "10000000000000000");
  seed("USDC", "b", "1000000");
  assert.equal(ledger.balance("a", "XER"), 10n ** 16n);
  cmd(
    "b",
    "bids",
    { units: "100000000", price: "1000000000000", expires: 2000 },
    "b",
  );
  atomic(() => ledger.expire(2000));
  assert.equal(ledger.balance("b", "USDC"), 1000000n);
  assert.throws(() =>
    cmd("a", "withdrawals", { asset: "XER", units: "1" }, "missingwallet"),
  );
});
import { fiatDisplay } from "./finance/valuation.mjs";
test("chosen-currency reference uses exact decimal arithmetic, currency minor units and a tiny-value display", () => {
  assert.equal(fiatDisplay("500000", "0.76575", "GBP", "en-GB"), "£0.38");
  assert.equal(fiatDisplay("50000000", "150", "JPY", "en-US"), "¥7,500");
  assert.equal(fiatDisplay("1", "0.76", "GBP", "en-GB"), "<£0.01");
  assert.equal(
    fiatDisplay("100000000000000010000", "1", "GBP", "en-GB"),
    "£100,000,000,000,000.01",
  );
});
test("annual offer limits protect the common reserve and the publication sublimit", () => {
  const { ledger, atomic } = fixture();
  const offer = (slot, units, role = "reader") => ({
    slot,
    units,
    owner: "a",
    role,
    target: "p",
    revision: "r",
    status: "offered",
  });
  for (const [year, amount] of [
    [0, 1361000n],
    [1, 2064000n],
    [2, 4194000n],
  ])
    atomic(() =>
      ledger.reserveOffer(
        offer("slot" + year, String(amount * 10n ** 8n)),
        year,
      ),
    );
  assert.throws(
    () => atomic(() => ledger.reserveOffer(offer("above", "1"), 2)),
    /reserve/,
  );
  assert.throws(
    () => atomic(() => ledger.reserveOffer(offer("late", "1"), 5)),
    /period/,
  );
  assert.throws(
    () =>
      atomic(() =>
        ledger.reserveOffer(
          offer("journal", String(200000n * 10n ** 8n), "publication"),
          3,
        ),
      ),
    /bonus/,
  );
});

test("sale receipt retains the quoted currency when the owner later changes their preference", () => {
  const { ledger, seed, cmd } = fixture();
  seed("XER", "reader", "100000000");
  seed("USDC", "buyer", "1000000");
  cmd(
    "buyer",
    "bids",
    { units: "100000000", price: "1000000000000", expires: 90000 },
    "bid",
  );
  cmd("reader", "preferences", { currency: "GBP", locale: "en-GB" }, "gbp");
  const quote = cmd("reader", "sell-quotes", { units: "100000000" }, "quote");
  const valuation = {
    currency: "GBP",
    rate: "0.75",
    display: "£0.75",
    observed: "2026-11-30T11:00:00Z",
  };
  ledger.put("quote-fx", quote.id, valuation);
  const sale = cmd("reader", "fills", { quote: quote.id }, "sale");
  cmd("reader", "preferences", { currency: "JPY", locale: "ja-JP" }, "jpy");
  assert.equal(ledger.account("reader").currency, "JPY");
  assert.deepEqual(cmd("reader", "fills", { quote: quote.id }, "sale"), sale);
  assert.deepEqual(sale.valuation, valuation);
  assert.equal(ledger.balance("reader", "USDC"), 1000000n);
});

test("withdrawal reserves the exact proceeds once and retains the originally verified destination", () => {
  const { ledger, seed, cmd } = fixture();
  seed("USDC", "reader", "500000");
  const address = "0x0000000000000000000000000000000000000001";
  ledger.put("wallet", "reader", { address, available: 1500 });
  assert.throws(
    () =>
      cmd(
        "reader",
        "withdrawals",
        { asset: "USDC", units: "500000" },
        "pending",
      ),
    /destination/,
  );
  ledger.put("wallet", "reader", { address, available: 1000 });
  const w = cmd(
    "reader",
    "withdrawals",
    { asset: "USDC", units: "500000" },
    "pay",
  );
  ledger.put("wallet", "reader", {
    address: "0x0000000000000000000000000000000000000002",
    available: 1000,
  });
  assert.equal(w.status, "pending");
  assert.equal(w.destination, address);
  assert.deepEqual(
    cmd("reader", "withdrawals", { asset: "USDC", units: "500000" }, "pay"),
    w,
  );
  assert.throws(
    () =>
      cmd("reader", "withdrawals", { asset: "USDC", units: "500000" }, "again"),
    /Weekly/,
  );
  assert.equal(ledger.balance("reader", "USDC"), 0n);
  assert.equal(ledger.balance("reader", "USDC", "pending"), 500000n);
});

test("suspension refunds open bids and survives a retry between the ledger and research database", async () => {
  const { accountStatus, available } = await import("./finance/incidents.mjs");
  const { ledger, seed, cmd, atomic } = fixture();
  seed("USDC", "buyer", "1000000");
  cmd(
    "buyer",
    "bids",
    { units: "100000000", price: "1000000000000", expires: 90000 },
    "bid",
  );
  let interrupted = true,
    disabled;
  const env = {
    DB: {
      prepare: () => ({
        bind: (value) => ({
          first: async () => ({ id: "buyer" }),
          run: async () => {
            if (interrupted) {
              interrupted = false;
              throw Error("Interrupted");
            }
            disabled = value;
          },
        }),
      }),
    },
  };
  const service = { env, db: ledger, atomic };
  const incident = {
    owner: "buyer",
    caseId: "case-12345",
    decision: "suspend",
  };
  await assert.rejects(accountStatus(service, incident), /Interrupted/);
  assert.equal(available(ledger, "buyer"), false);
  assert.equal(ledger.balance("buyer", "USDC"), 1000000n);
  assert.equal((await accountStatus(service, incident)).applied, true);
  assert.equal(disabled, 1);
  await accountStatus(service, {
    ...incident,
    caseId: "case-restore",
    decision: "restore",
  });
  assert.equal(disabled, 0);
  assert.equal(available(ledger, "buyer"), true);
  await assert.rejects(
    accountStatus(service, {
      ...incident,
      caseId: "case-close",
      decision: "close",
    }),
    /Resolve funds/,
  );
});

test("transient Sepolia node errors retry a read and rejected contract calls stop", async (t) => {
  const { rpc } = await import("./finance/chain.mjs");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 503 });
    return Response.json(
      calls === 2
        ? { result: "0x14a34" }
        : { error: { code: 3, message: "reverted" } },
    );
  });
  assert.equal(await rpc("https://rpc.invalid", "eth_chainId", []), "0x14a34");
  await assert.rejects(
    rpc("https://rpc.invalid", "eth_call", []),
    /rejected eth_call/,
  );
  assert.equal(calls, 3);
});

test("a new wallet registers Base Sepolia and confirms its selection before using the account", async () => {
  const { selectBaseSepolia } = await import("./assets/sepolia-wallet.mjs");
  let chain = "0x1",
    known = false;
  const requests = [];
  await selectBaseSepolia({
    request: async ({ method, params }) => {
      requests.push(method);
      if (method === "eth_chainId") return chain;
      assert.equal(params[0].chainId, "0x14a34");
      if (method === "wallet_addEthereumChain") {
        assert.deepEqual(params[0].rpcUrls, ["https://sepolia.base.org"]);
        known = true;
        return;
      }
      assert.equal(method, "wallet_switchEthereumChain");
      if (!known) throw Object.assign(Error("Unknown network"), { code: 4902 });
      chain = params[0].chainId;
    },
  });
  assert.deepEqual(requests, [
    "eth_chainId",
    "wallet_switchEthereumChain",
    "wallet_addEthereumChain",
    "eth_chainId",
    "wallet_switchEthereumChain",
    "eth_chainId",
  ]);
  await assert.rejects(
    selectBaseSepolia({
      request: async ({ method }) => {
        if (method === "eth_chainId") return "0x1";
        assert.equal(method, "wallet_switchEthereumChain");
        throw Object.assign(Error("User cancelled"), { code: 4001 });
      },
    }),
    /User cancelled/,
  );
});

test("wallet handoff requires separate address proof and fresh owner confirmation", async () => {
  const { walletPair } = await import("./finance/wallet-pair.mjs");
  const { newSession } = await import("./finance/owner.mjs");
  const { Wallet } = await import("ethers");
  const { ledger: db, atomic } = fixture();
  const service = { db, atomic, env: {}, activeAccount: async () => {} };
  const owner = newSession(db, "user", "reader", "passkey"),
    stranger = newSession(db, "other", "other", "passkey");
  const call = (route, b, session = owner, digest = "user") =>
    walletPair(
      service,
      route,
      new Request("https://atlas.example/account", {
        method: route === "status" ? "GET" : "POST",
      }),
      b,
      session,
      digest,
    );
  const first = await call("start", {}),
    { id } = await call("start", {});
  const wallet = Wallet.createRandom(),
    address = wallet.address;
  await assert.rejects(
    call("challenge", { id: first.id, address }, null, null),
    /expired/,
  );
  assert.equal(await call("status", {}, stranger, "other"), null);
  await assert.rejects(call("confirm", { id, address }), /signed address/);
  const { message } = await call("challenge", { id, address }, null, null);
  assert.match(message, /Chain ID: 84532/);
  await call(
    "prove",
    { id, signature: await wallet.signMessage(message) },
    null,
    null,
  );
  // The signature is already verified. Its link may expire while the owner
  // switches apps; it cannot sign again, but the owner can still save it.
  const signedPair = db.get("wallet-pair", id);
  db.put("wallet-pair", id, { ...signedPair, expires: Date.now() - 1000 });
  await assert.rejects(
    call("challenge", { id, address }, null, null),
    /expired/,
  );
  assert.equal(db.get("wallet", "reader"), null);
  assert.equal((await call("status", {})).address, address);
  await assert.rejects(
    call("confirm", { id, address }, stranger, "other"),
    /new wallet connection/,
  );
  const google = newSession(db, "google", "reader", "google");
  await assert.rejects(
    call("confirm", { id, address }, google, "google"),
    /passkey/,
  );
  await assert.rejects(
    call("confirm", { id, address: Wallet.createRandom().address }),
    /signed address/,
  );
  db.put("wallet", "reader", {
    address: Wallet.createRandom().address,
    available: 0,
  });
  const before = Date.now();
  const saved = await call("confirm", { id, address });
  assert.equal(saved.address, address);
  assert.ok(saved.available >= before + 48 * 3600000);
  await assert.rejects(
    call("confirm", { id, address }),
    /new wallet connection/,
  );
  const second = await call("start", {});
  await call("cancel", second);
  await assert.rejects(
    call("challenge", { id: second.id, address }, null, null),
    /expired/,
  );
});

test("address proof renews missing mobile permission and signs for the newly shared address without switching networks", async () => {
  const { proveDestination } = await import("./assets/sepolia-wallet.mjs");
  const addresses = ["0x" + "1".repeat(40), "0x" + "2".repeat(40)];
  let i = 0;
  const selected = [];
  const wallet = {
    request: async ({ method, params }) => {
      if (method === "eth_requestAccounts") return [addresses[i]];
      if (method === "wallet_requestPermissions") {
        assert.deepEqual(params, [{ eth_accounts: {} }]);
        i++;
        return [];
      }
      assert.equal(method, "personal_sign");
      assert.equal(params[1], addresses[i]);
      if (!i)
        throw Error("Invalid parameters: must provide an Ethereum address.");
      assert.equal(
        Buffer.from(params[0].slice(2), "hex").toString(),
        addresses[1],
      );
      return "signed";
    },
  };
  const result = await proveDestination(wallet, async (address) => {
    selected.push(address);
    return { message: address };
  });
  assert.deepEqual(selected, addresses);
  assert.deepEqual(result, { address: addresses[1], signature: "signed" });
});
