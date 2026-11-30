import { selectBaseSepolia } from "./sepolia-wallet.mjs";
const el = (id) => document.getElementById(id);
if (new URL(location.href).searchParams.get("google") === "retry") {
  el("message").textContent =
    "Google sign-in was cancelled or could not be completed. For a first visit, choose Create an Atlas account and enter a research name. To link an existing account, sign in with its passkey first.";
  history.replaceState(null, "", "/account");
}
let sale, account, config, accountSettings;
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
  await showSettings();
  el("desk").hidden = false;
  if (!document.body.classList.contains("signed-in")) {
    document.body.classList.add("signed-in");
    const access = el("credit").closest("section");
    document.body.append(access, el("provider-section"));
    el("desk").prepend(el("recovery-output"));
    access.querySelector("h2").textContent = "Sign-in and recovery options";
  }
  await checkPair();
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
  const reviews = el("sample-reviews");
  reviews.replaceChildren();
  for (const award of account.awards.filter(
    (a) => a.samplePublication && a.status === "reserved",
  )) {
    const label = document.createElement("label"),
      report = document.createElement("textarea"),
      submit = document.createElement("button");
    label.textContent =
      "Independent review of publication " +
      award.samplePublication +
      " at " +
      award.revision;
    label.append(report);
    submit.textContent = "Submit review";
    submit.onclick = async () => {
      try {
        await api("sample-report", {
          award: award.id,
          publication: award.samplePublication,
          revision: award.revision,
          report: report.value,
        });
        submit.disabled = true;
        el("message").textContent = "Review submitted for approval";
      } catch (e) {
        el("message").textContent = e.message;
      }
    };
    reviews.append(label, submit);
  }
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
  el("destination").textContent = account.wallet?.address
    ? "Saved address: " + account.wallet.address
    : "You can earn and sell without a wallet. Connect one to withdraw.";
  el("remove-wallet").hidden = !account.wallet?.address;
  el("link-wallet").textContent = account.wallet?.address
    ? "Change wallet"
    : "Connect wallet";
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
const wallets = new Map();
window.addEventListener("eip6963:announceProvider", ({ detail }) => {
  if (
    !detail?.info?.uuid ||
    !detail.provider?.request ||
    wallets.has(detail.info.uuid)
  )
    return;
  wallets.set(detail.info.uuid, detail.provider);
  el("provider-label").hidden = wallets.size < 2;
  el("wallet-provider").add(
    new Option(String(detail.info.name), detail.info.uuid),
  );
});
window.dispatchEvent(new Event("eip6963:requestProvider"));
const provider = () =>
  wallets.get(el("wallet-provider").value) ||
  window.ethereum ||
  wallets.values().next().value;
const wallet = async () => {
  const p = provider();
  if (!p)
    throw Error(
      "Choose an installed wallet or open Atlas in your mobile wallet",
    );
  await selectBaseSepolia(p);
  return (await p.request({ method: "eth_requestAccounts" }))[0];
};
let pair, pollTimer;
function paintPair(next) {
  pair = next;
  clearTimeout(pollTimer);
  el("pairing").hidden = !pair;
  el("wallet-actions").hidden = !!pair;
  if (!pair) return;
  const signed = !!pair.address;
  el("pair-address").textContent = pair.address || "";
  el("pair-save").hidden = !signed;
  el("pair-save").textContent = accountSettings?.passkeyFresh
    ? "Save this address"
    : accountSettings?.enrolled
      ? "Confirm with passkey and save address"
      : "Create passkey and save address";
  el("mobile-wallet").hidden = signed;
  el("mobile-wallet").href =
    "https://link.metamask.io/dapp/" +
    location.host +
    "/connect-wallet/" +
    pair.id;
  el("pair-step").textContent = signed
    ? "MetaMask signed this address. Check it matches your wallet, then save it for withdrawals."
    : "Open MetaMask, tap Choose address and sign, then return to this tab. Your Atlas account stays signed in here.";
  if (!document.hidden && !signed) pollTimer = setTimeout(checkPair, 3500);
}
async function checkPair() {
  const starting = pair?.id;
  try {
    const next = await api("wallet-pair/status");
    if (pair?.id === starting) {
      paintPair(next);
      if (starting && !next)
        el("message").textContent =
          "This wallet connection ended. Choose Connect wallet to start again.";
    }
  } catch (e) {
    if (pair && !document.hidden) {
      el("pair-step").textContent =
        "Could not check the wallet signature. Atlas will retry.";
      clearTimeout(pollTimer);
      pollTimer = setTimeout(checkPair, 5000);
    }
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && account) checkPair();
});
window.addEventListener("pageshow", () => {
  if (account) checkPair();
});
async function confirmOwner() {
  const settings = await api("settings");
  if (settings.passkeyFresh) return;
  if (settings.enrolled) await auth(false);
  else {
    el("invite").value = (
      await api("settings/enroll", { label: "Account passkey" })
    ).invite;
    await auth(true);
  }
}
action("pair-cancel", async () => {
  await api("wallet-pair/cancel", { id: pair.id });
  paintPair(null);
});
action("pair-save", async () => {
  const { id, address } = pair;
  await confirmOwner();
  await api("wallet-pair/confirm", { id, address });
  paintPair(null);
  await refresh();
  el("message").textContent =
    "Wallet connected. Your withdrawal address is saved.";
});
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
action("request-recovery", async () => {
  const r = await api("identity/recovery-case", {
    contact: el("case-contact").value,
    reference: el("case-reference").value,
  });
  el("message").textContent = "Keep your private recovery case number: " + r.id;
});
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
  if (!provider()) {
    paintPair(await api("wallet-pair/start", {}));
    return;
  }
  await confirmOwner();
  const address = await wallet();
  const c = await api("wallet-challenge", { address });
  const signature = await provider().request({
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
    if (BigInt(await provider().request({ method: "eth_chainId" })) !== 84532n)
      throw Error("Switch back to Base Sepolia");
    const hash = await provider().request({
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
function row(parent, text, button, run) {
  const p = document.createElement("p");
  p.textContent = text + " ";
  if (button) {
    const btn = document.createElement("button");
    btn.textContent = button;
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await run();
        await refresh();
      } catch (e) {
        el("message").textContent = e.message;
      } finally {
        btn.disabled = false;
      }
    };
    p.append(btn);
  }
  el(parent).append(p);
}
async function showSettings() {
  const info = await api("settings");
  accountSettings = info;
  el("case-status").textContent = info.caseAccount
    ? "Linked to " + info.caseAccount.credit
    : "No linked Sepolia case account";
  for (const id of ["methods", "agents", "security-events"])
    el(id).replaceChildren();
  for (const c of info.devices)
    row(
      "methods",
      c.label,
      info.devices.length > 1 ? "Remove" : null,
      async () => {
        await api("settings/remove-passkey", { id: c.id });
        location.reload();
      },
    );
  for (const i of info.identities)
    row(
      "methods",
      i.provider + " · " + (i.email || "verified"),
      "Unlink",
      async () => {
        await api("settings/unlink", { id: i.id });
        location.reload();
      },
    );
  for (const s of info.sessions)
    row(
      "methods",
      (s.current ? "This device" : "Other session") +
        " · " +
        s.method +
        " · " +
        new Date(s.created).toLocaleString(),
      s.current ? null : "Sign out",
      () => api("settings/revoke-session", { id: s.id }),
    );
  for (const a of info.agents)
    row("agents", a.label + " · " + a.target, "Revoke", () =>
      api("settings/revoke-agent", { id: a.id }),
    );
  for (const e of info.events)
    row("security-events", new Date(e.time).toLocaleString() + " · " + e.event);
  el("hold").textContent =
    info.holdUntil > Date.now()
      ? "Withdrawals available after " +
        new Date(info.holdUntil).toLocaleString()
      : "";
}
el("transfer").hidden =
  location.origin !== "https://xeroth-atlas-sepolia.graham-8a8.workers.dev";
action("transfer", async () => {
  const r = await api("settings/transfer", {});
  el("transfer-code").textContent =
    "Open " +
    r.destination +
    " in a new tab. Paste this private five-minute code into Owner invitation and choose Create passkey. " +
    r.invite;
});
action("change-email", async () => {
  const password = el("current-password").value;
  el("current-password").value = "";
  const r = await api("identity/email-change", {
    email: el("old-email").value,
    newEmail: el("new-email").value,
    password,
  });
  el("message").textContent = r.message;
});
action("link-case", async () => {
  const key = el("case-key").value;
  el("case-key").value = "";
  await api("settings/link-case", { key });
  await refresh();
});
action("add-device", async () => {
  el("invite").value = (
    await api("settings/enroll", { label: el("device-label").value })
  ).invite;
  await auth(true);
});
action("logout-all", async () => {
  await api("settings/logout-all", {});
  await api("logout", {});
  location.replace("/account");
});
action("rotate-recovery", async () => {
  const r = await api("settings/recovery", {});
  el("recovery-output").hidden = false;
  el("recovery-output").textContent =
    "Save your new recovery code privately: " + r.recoveryCode;
});
action("add-agent", async () => {
  const r = await api("settings/agent", {
    target: el("agent-target").value,
    label: el("agent-label").value,
  });
  el("agent-output").textContent =
    "Save this research key privately: " + r.researchKey;
  await refresh();
});
action("remove-wallet", async () => {
  await api("settings/remove-wallet", {});
  await refresh();
});
const intent = () => ({
  intent: el("identity-intent").value,
  credit: el("credit").value,
});
action("google", async () => {
  location.assign((await api("identity/google/start", intent())).url);
});
for (const [button, operation] of [
  ["email-login", "authenticate"],
  ["email-register", "register"],
  ["email-reset", "reset"],
])
  action(button, async () => {
    const password = el("password").value;
    el("password").value = "";
    const r = await api("identity/email", {
      ...intent(),
      email: el("email").value,
      password,
      action: operation,
    });
    if (r.message) el("message").textContent = r.message;
    else await refresh();
  });
try {
  const options = await api("identity/options");
  el("provider-section").hidden = !options.google && !options.email;
  el("google").hidden = !options.google;
  el("email-options").hidden = !options.email;
  config = await api("status");
  try {
    await refresh();
  } catch (e) {
    if (!e.message.startsWith("Sign in")) throw e;
  }
} catch (e) {
  el("message").textContent = e.message;
}
