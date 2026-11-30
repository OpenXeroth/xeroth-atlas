import atlas from "./worker.mjs";
import receipt from "./finance/sepolia-receipt.json";
import { receiptPage } from "./finance/receipt.mjs";
import { financePage } from "./finance/page.mjs";
export { AtlasFinance } from "./finance/service.mjs";
export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    if (env.FINANCE_NETWORK !== "base-sepolia")
      return new Response("Testnet configuration required", { status: 503 });
    if (path === "/finance/receipt") return receiptPage(receipt);
    if (path === "/finance/receipt.json") return Response.json(receipt);
    if (path === "/finance" || path === "/account") return financePage();
    if (path.startsWith("/api/v1/finance/")) {
      try {
        return await env.FINANCE.getByName("sepolia-ledger").fetch(req);
      } catch {
        return Response.json(
          {
            error:
              "The Sepolia account service is temporarily unavailable. Check your account activity before retrying a payment.",
          },
          {
            status: 503,
            headers: { "Cache-Control": "no-store", "Retry-After": "300" },
          },
        );
      }
    }
    return atlas.fetch(req, env, ctx);
  },
};
