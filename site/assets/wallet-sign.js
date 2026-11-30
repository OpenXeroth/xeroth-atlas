import { selectBaseSepolia } from "./sepolia-wallet.mjs";
const el = (id) => document.getElementById(id);
const id = location.pathname.split("/").pop();
let provider = window.ethereum,
  signed = false;
const update = () => {
  el("open").hidden = signed || !!provider;
  el("sign").hidden = signed || !provider;
};
window.addEventListener("eip6963:announceProvider", (e) => {
  if (
    e.detail?.provider &&
    (!provider || e.detail.info?.rdns === "io.metamask")
  )
    provider = e.detail.provider;
  update();
});
const detect = () => {
  provider ||= window.ethereum;
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  update();
};
window.addEventListener("ethereum#initialized", detect);
window.addEventListener("focus", detect);
detect();
el("open").href =
  "https://link.metamask.io/dapp/" + location.host + location.pathname;
update();
const post = async (route, body) => {
  const r = await fetch("/api/v1/finance/wallet-pair/" + route, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, ...body }),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
};
el("sign").onclick = async () => {
  el("sign").disabled = true;
  try {
    el("status").textContent = "Approve the connection in MetaMask.";
    const [address] = await provider.request({ method: "eth_requestAccounts" });
    if (!address) throw Error("No wallet address was selected.");
    el("status").textContent =
      "Select Base Sepolia if MetaMask asks to switch networks.";
    await selectBaseSepolia(provider);
    const { message } = await post("challenge", { address });
    el("status").textContent =
      "Sign the address verification message in MetaMask.";
    const hex = Array.from(new TextEncoder().encode(message), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const signature = await provider.request({
      method: "personal_sign",
      params: ["0x" + hex, address],
    });
    await post("prove", { signature });
    signed = true;
    el("title").textContent = "Wallet signed";
    el("help").textContent =
      "Switch back to the original Atlas tab in Safari or Chrome and tap Save this address.";
    el("status").textContent = address;
    el("sign").hidden = true;
  } catch (e) {
    el("status").textContent =
      e.code === 4001
        ? "You cancelled in MetaMask. Tap again when you’re ready."
        : e.message || "Open the connection again from Atlas.";
    el("sign").disabled = false;
  }
};
