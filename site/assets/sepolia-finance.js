import { proveDestination } from "./sepolia-wallet.mjs";
const el = (id) => document.getElementById(id);
if (new URL(location.href).searchParams.get("google") === "retry") {
  el("message").textContent =
    "Google sign-in was cancelled or could not be completed. For a first visit, choose Create an Atlas account and enter a research name. To link an existing account, sign in with its passkey first.";
  history.replaceState(null, "", "/account");
}
let account, accountSettings;
function human(atomic, places) {
  const s = String(atomic).padStart(places + 1, "0");
  return (
    (s.slice(0, -places) + "." + s.slice(-places)).replace(/\.?0+$/, "") || "0"
  );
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
      el(id).disabled = false;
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
  el("signed-in").textContent =
    "Atlas research account · " + account.credit + " · " + account.network;
  el("destination").textContent = account.wallet?.address
    ? "Payments go to " + account.wallet.address
    : "Connect the wallet you want to be paid in. You need one only to take on a paid task.";
  el("remove-wallet").hidden = !account.wallet?.address;
  el("link-wallet").textContent = account.wallet?.address
    ? "Change wallet"
    : "Connect wallet";
  const d = account.declaration;
  if (d && !el("legal-name").value) {
    el("legal-name").value = d.legalName;
    el("residence").value = d.residence;
    el("work-countries").value = d.workCountries.join(",");
  }
  el("eligibility").textContent = account.eligibility || "You can take on paid tasks.";
  paintTasks();
  paintClaims();
}
function link(hash) {
  const a = document.createElement("a");
  a.href = account.explorer + "/tx/" + hash;
  a.textContent = "transaction";
  return a;
}
function paintTasks() {
  const list = el("tasks");
  list.replaceChildren();
  if (!account.tasks.length) list.textContent = "No paid tasks are open.";
  for (const t of account.tasks) {
    const box = document.createElement("article");
    const h = document.createElement("h3");
    h.textContent =
      t.role + " · " + human(t.units, 8) + " Xeroth · " + t.remaining + " of " + t.places + " places left";
    const terms = document.createElement("p");
    terms.textContent =
      "Record " + t.target + " at revision " + t.revision.slice(0, 12) +
      (t.milestone ? " · milestone " + t.milestone : "") +
      ". Deliverable: " + t.terms.deliverable +
      " Standard: " + t.terms.standard +
      " Disputes: " + t.terms.dispute +
      " Submit by " + new Date(t.terms.submitBy).toLocaleString() +
      ", decision by " + new Date(t.terms.reviewBy).toLocaleString() +
      ", payment by " + new Date(t.terms.payBy).toLocaleString() + "." +
      (t.terms.cash ? " Cash component: " + t.terms.cash : "") +
      " The fee is a fixed number of Xeroth paid by Xeroth AI Limited to your wallet. Xeroth pays the network fee. There may be no buyer for the tokens.";
    const take = document.createElement("button");
    take.textContent = "Take on this task";
    take.disabled = !!account.eligibility || !account.wallet?.address ||
      account.claims.some((c) => c.task === t.id && !["cancelled"].includes(c.status));
    take.onclick = async () => {
      try {
        await api("claims/take", { task: t.id, termsHash: t.termsHash });
        el("message").textContent = "Taken on. Xeroth is committing your fee on-chain.";
        await refresh();
      } catch (e) {
        el("message").textContent = e.message;
      }
    };
    box.append(h, terms, take);
    list.append(box);
  }
}
const statusText = {
  committing: "Committing your fee on-chain",
  committed: "Fee committed · do the work and submit it",
  submitted: "Submitted · awaiting Xeroth's decision",
  approved: "Accepted · payment being prepared",
  paying: "Accepted · payment sent, awaiting confirmation",
  paid: "Paid",
  held: "Accepted · payment on hold",
  cancelling: "Ending",
  cancelled: "Ended",
};
function paintClaims() {
  const list = el("claims");
  list.replaceChildren();
  for (const c of account.claims) {
    const box = document.createElement("article");
    const p = document.createElement("p");
    p.textContent =
      c.task + " · " + c.role + " · " + human(c.units, 8) + " Xeroth · " +
      (statusText[c.status] || c.status) +
      (c.hold ? " (" + c.hold + ")" : "") +
      (c.reason ? " (" + c.reason + ")" : "") +
      (c.paidTo ? " · to " + c.paidTo : "") + " ";
    if (c.commitTx) p.append("commitment ", link(c.commitTx), " ");
    if (c.payTx) p.append("payment ", link(c.payTx));
    box.append(p);
    if (c.status === "committed") {
      const draft = document.createElement("input"),
        where = document.createElement("input"),
        send = document.createElement("button"),
        quit = document.createElement("button");
      draft.placeholder = "Submission ID from the contribution desk";
      where.placeholder = "Country where you did the work (e.g. GB)";
      where.value = account.declaration?.workCountries?.[0] || "";
      send.textContent = "Submit for this task";
      quit.textContent = "Give up this task";
      quit.className = "secondary";
      send.onclick = async () => {
        try {
          await api("claims/submit", { claim: c.id, draft: draft.value.trim(), workCountry: where.value.trim().toUpperCase() });
          await refresh();
        } catch (e) {
          el("message").textContent = e.message;
        }
      };
      quit.onclick = async () => {
        try {
          await api("claims/withdraw", { claim: c.id });
          await refresh();
        } catch (e) {
          el("message").textContent = e.message;
        }
      };
      box.append(draft, where, send, quit);
    }
    if (c.status === "submitted" && c.role === "second-referee") {
      const report = document.createElement("textarea"),
        send = document.createElement("button");
      report.placeholder = "Independent review of the pinned publication (for sampled reviews)";
      send.textContent = "Submit review report";
      send.onclick = async () => {
        try {
          await api("sample-report", { claim: c.id, report: report.value });
          el("message").textContent = "Review report saved";
        } catch (e) {
          el("message").textContent = e.message;
        }
      };
      box.append(report, send);
    }
    list.append(box);
  }
  if (!account.claims.length) list.textContent = "You have not taken on any paid tasks.";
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
    "Wallet connected. Accepted work will be paid to this address.";
});
action("start", async () => {
  const r = await api("start", { credit: el("credit").value });
  el("invite").value = r.invite;
  el("research-key").hidden = false;
  el("research-key").textContent =
    "Save your private research submission key: " +
    r.researchKey +
    ". Select Create passkey to finish setting up your account.";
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
action("declare", async () => {
  await api("declaration", {
    legalName: el("legal-name").value,
    residence: el("residence").value.trim().toUpperCase(),
    workCountries: el("work-countries").value.split(",").map((c) => c.trim().toUpperCase()).filter(Boolean),
  });
  el("message").textContent = "Declaration saved.";
  await refresh();
});
action("link-wallet", async () => {
  if (!provider()) {
    paintPair(await api("wallet-pair/start", {}));
    return;
  }
  await confirmOwner();
  const { signature } = await proveDestination(
    provider(),
    (address) => api("wallet-challenge", { address }),
    (text) => {
      el("message").textContent = text;
    },
  );
  await api("wallet-link", { signature });
  el("message").textContent =
    "Wallet connected. Accepted work will be paid to this address.";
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
  try {
    await refresh();
  } catch (e) {
    if (!e.message.startsWith("Sign in")) throw e;
  }
} catch (e) {
  el("message").textContent = e.message;
}
