import atlas from "./worker.mjs";
import receipt from "./finance/sepolia-receipt.json";
import { receiptPage } from "./finance/receipt.mjs";
import { financePage } from "./finance/page.mjs";
export { AtlasFinance } from "./finance/service.mjs";
export default {
  fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    if (env.FINANCE_NETWORK !== "base-sepolia")
      return new Response("Testnet configuration required", { status: 503 });
    if (path === "/finance/receipt") return receiptPage(receipt);
    if (path === "/finance/receipt.json") return Response.json(receipt);
    if (path === "/finance" || path === "/account") return financePage();
    if (path.startsWith("/api/v1/finance/"))
      return env.FINANCE.getByName("sepolia-ledger").fetch(req);
    return atlas.fetch(req, env, ctx);
  },
};
