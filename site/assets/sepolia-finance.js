const el = (id) => document.getElementById(id);
let sale, account, config;
function human(atomic, places) {
  const s = String(atomic).padStart(places + 1, "0");
  return (
    (s.slice(0, -places) + "." + s.slice(-places)).replace(/\.?0+$/, "") || "0"
  );
}
function atomic(s, places) {
  if (!/^\d+(\.\d+)?$/.test(s)) throw Error("Enter a positive decimal amount");
  const [whole, part = ""] = s.split(".");
  if (part.length > places) throw Error("Too many decimal places");
  return String(BigInt(whole + part.padEnd(places, "0")));
}
async function api(route, body, id = crypto.randomUUID()) {
  const r = await fetch(
    "/api/v1/finance/" + route,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": id,
          },
          body: JSON.stringify(body),
        },
  );
  const v = await r.json();
  if (!r.ok) throw Error(v.error || "Request failed");
  return v;
}
function action(id, fn) {
  el(id).onclick = async () => {
    el("message").textContent = "";
    el(id).disabled = true;
    try {
      await fn();
    } catch (e) {
      el("message").textContent = e.message;
    } finally {
      el(id).disabled = id === "fill" && !sale;
    }
  };
}
async function refresh() {
  account = await api("account");
  el("desk").hidden = false;
  el("signed-in").textContent = "Research payments account · " + account.credit;
  el("deposit-tx").value =
    localStorage.getItem("sepolia-deposit-tx:" + account.owner) ||
    el("deposit-tx").value;
  el("offers").textContent = (account.offers || [])
    .map(
      (o) =>
        "Commission offered: " +
        o.role +
        " · " +
        human(o.units, 8) +
        " Xeroth for " +
        o.target,
    )
    .join(" / ");
  el("earned").textContent = account.awards
    .map((a) => a.role + " · " + human(a.units, 8) + " Xeroth · " + a.status)
    .join(" / ");
  el("balances").textContent =
    human(account.balances.XER.available, 8) +
    " Xeroth · " +
    human(account.balances.USDC.available, 6) +
    " test USDC available" +
    (account.balances.USDC.reserved !== "0"
      ? " · " +
        human(account.balances.USDC.reserved, 6) +
        " test USDC reserved for bids"
      : "");
  el("xer-estimate").textContent =
    account.depth.net === "0"
      ? "No executable sale for the current Xeroth balance"
      : "Funded sale proceeds: " +
        human(account.depth.net, 6) +
        " test USDC" +
        (account.depth.valuation.display
          ? " · approximately " + account.depth.valuation.display
          : "") +
        " · " +
        human(account.depth.unfilled, 8) +
        " Xeroth without a matching bid";
  el("currency").value = account.currency || "";
  el("cash-estimate").textContent = account.valuation?.display
    ? "Test reference estimate " +
      account.valuation.display +
      " · " +
      account.valuation.observed
    : account.currency
      ? "Fiat estimate unavailable"
      : "";
  el("destination").textContent =
    account.wallet?.address || "No wallet connected";
  const [book, last] = await Promise.all([api("market"), api("last-sale")]);
  el("last-sale").textContent = last
    ? "Last sale: " +
      human(last.units, 8) +
      " Xeroth at " +
      human(last.price, 12) +
      " test USDC each · " +
      new Date(last.time).toLocaleString()
    : "Price not established";
  el("depth").textContent = book.length
    ? "Best funded bid: " +
      human(book[0].price, 12) +
      " USDC for each of up to " +
      human(book[0].available, 8) +
      " Xeroth"
    : "No funded buy offers";
  el("history").textContent = account.journal
    .map(
      (j) =>
        j.asset +
        " " +
        j.delta +
        " atomic units · " +
        j.bucket +
        " · " +
        j.event,
    )
    .join("\n");
  el("payments").textContent = "";
  for (const p of account.withdrawals) {
    const row = document.createElement("p");
    row.textContent =
      human(p.units, p.asset === "USDC" ? 6 : 8) +
      " " +
      p.asset +
      " · " +
      p.status +
      " · " +
      p.id +
      " ";
    if (p.hash) {
      const a = document.createElement("a");
      a.href = "https://sepolia.basescan.org/tx/" + p.hash;
      a.textContent = "Testnet receipt";
      row.append(a);
    }
    el("payments").append(row);
  }
  el("my-bids").textContent = "";
  for (const b of account.orders) {
    const btn = document.createElement("button");
    btn.textContent = "Cancel bid " + b.id;
    btn.onclick = async () => {
      try {
        await api("cancel", { bid: b.id });
        await refresh();
      } catch (e) {
        el("message").textContent = e.message;
      }
    };
    el("my-bids").append(btn);
  }
}
async function auth(enrol, recover = false) {
  const r = await api(
    "passkey/options",
    recover
      ? { recovery: el("recovery").value }
      : enrol
        ? { invite: el("invite").value }
        : {},
  );
  const cred = enrol
    ? await navigator.credentials.create({
        publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(r.options),
      })
    : await navigator.credentials.get({
        publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(r.options),
      });
  const verified = await api("passkey/verify", {
    id: r.id,
    response: cred.toJSON(),
  });
  if (verified.recoveryCode) {
    el("recovery-output").hidden = false;
    el("recovery-output").textContent =
      "Save this single-use recovery code privately: " + verified.recoveryCode;
  }
  el("recovery").value = "";
  el("invite").value = "";
  await refresh();
}
const wallet = async () => {
  if (!window.ethereum)
    throw Error("Connect an Ethereum-compatible wallet for this action");
  if (
    BigInt(await window.ethereum.request({ method: "eth_chainId" })) !== 84532n
  )
    throw Error("Select Base Sepolia in your wallet");
  return (await window.ethereum.request({ method: "eth_requestAccounts" }))[0];
};
action("start", async () => {
  const r = await api("start", { credit: el("credit").value });
  el("invite").value = r.invite;
  el("research-key").hidden = false;
  el("research-key").textContent =
    "Save your private research submission key: " +
    r.researchKey +
    ". Select Create passkey to enable your financial account.";
});
action("enrol", () => auth(true));
action("recover", () => auth(true, true));
action("login", () => auth(false));
action("logout", async () => {
  await api("logout", {});
  location.replace("/finance");
});
for (const code of Intl.supportedValuesOf("currency"))
  el("currency").add(new Option(code, code));
action("save-currency", async () => {
  await api("preferences", {
    currency: el("currency").value,
    locale: navigator.language,
  });
  await refresh();
});
action("quote", async () => {
  sale = null;
  el("fill").disabled = true;
  sale = await api("sell-quotes", { units: atomic(el("sell-units").value, 8) });
  el("sale-preview").textContent =
    "Receive " +
    human(sale.net, 6) +
    " test USDC · " +
    (sale.valuation?.display
      ? "approximately " +
        sale.valuation.display +
        " (test reference, Coinbase USDC/" +
        sale.valuation.currency +
        ", " +
        new Date(sale.valuation.observed).toLocaleString() +
        ")"
      : "fiat estimate unavailable") +
    (sale.unfilled !== "0"
      ? " · " + human(sale.unfilled, 8) + " Xeroth stays unsold"
      : "") +
    " · Atlas fee: 0";
  el("fill").disabled = false;
});
action("fill", async () => {
  const q = sale;
  sale = null;
  const r = await api("fills", { quote: q.id, partial: q.unfilled !== "0" });
  el("sale-preview").textContent =
    "Sold · " +
    human(r.net, 6) +
    " USDC · " +
    (r.valuation?.display || "fiat estimate unavailable");
  await refresh();
});
action("bid", async () => {
  await api("bids", {
    units: atomic(el("buy-units").value, 8),
    price: atomic(el("buy-price").value, 12),
    expires: Date.now() + 86400000,
  });
  await refresh();
});
action("link-wallet", async () => {
  const address = await wallet();
  const c = await api("wallet-challenge", { address });
  const signature = await window.ethereum.request({
    method: "personal_sign",
    params: [
      "0x" +
        Array.from(new TextEncoder().encode(c.message), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join(""),
      address,
    ],
  });
  await api("wallet-link", { signature });
  await refresh();
});
action("withdraw", async () => {
  const asset = el("withdraw-asset").value;
  await api("withdrawals", {
    asset,
    units: atomic(el("withdraw-units").value, asset === "USDC" ? 6 : 8),
  });
  await refresh();
});
action("deposit", async () => {
  const payer = await wallet();
  const intent = await api("deposit-intents", {
    payer,
    units: atomic(el("deposit-units").value, 6),
  });
  const calls = await api("deposit-calldata", { intent: intent.id });
  localStorage.setItem("sepolia-intent:" + account.owner, intent.id);
  for (const call of calls) {
    if (
      BigInt(await window.ethereum.request({ method: "eth_chainId" })) !==
      84532n
    )
      throw Error("Switch back to Base Sepolia");
    const hash = await window.ethereum.request({
      method: "eth_sendTransaction",
      params: [{ from: payer, chainId: "0x14a34", ...call }],
    });
    if (call.to.toLowerCase() === config.cash.toLowerCase()) {
      el("deposit-tx").value = hash;
      localStorage.setItem("sepolia-deposit-tx:" + account.owner, hash);
    }
  }
});
action("confirm-deposit", async () => {
  await api("confirm-deposit", {
    intent: localStorage.getItem("sepolia-intent:" + account.owner),
    hash: el("deposit-tx").value,
  });
  await refresh();
});
config = await api("status");
try {
  await refresh();
} catch {}
