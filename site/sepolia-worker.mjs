import { connectPage } from "./finance/connect-page.mjs";
import atlas from "./worker.mjs";
import integratedReceipt from "./finance/sepolia-account-receipt.json";
import receipt from "./finance/sepolia-receipt.json";
import { receiptPage } from "./finance/receipt.mjs";
import { financePage } from "./finance/page.mjs";
export { AtlasFinance } from "./finance/service.mjs";
export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    if (env.FINANCE_NETWORK !== "base-sepolia")
      return new Response("Testnet configuration required", { status: 503 });
    if (/^\/connect-wallet\/[a-f0-9]{32}$/.test(path) && req.method === "GET")
      return connectPage();
    if (path === "/finance/receipt/integrated")
      return receiptPage(integratedReceipt, "/finance/receipt/integrated.json");
    if (path === "/finance/receipt/integrated.json")
      return Response.json(integratedReceipt);
    if (path === "/finance/receipt") return receiptPage(receipt);
    if (path === "/finance/receipt.json") return Response.json(receipt);
    if (path === "/finance" || path === "/account") return financePage();
    if (path.startsWith("/api/v1/finance/")) {
      if (
        req.method === "POST" &&
        (path.endsWith("/start") ||
          path.includes("/identity/") ||
          path.includes("/passkey/")) &&
        env.ACCOUNT_INTAKE
      ) {
        const result = await env.ACCOUNT_INTAKE.limit({
          key: req.headers.get("cf-connecting-ip") || "local",
        });
        if (!result.success)
          return Response.json(
            { error: "Too many account requests. Try again in a minute." },
            { status: 429, headers: { "Retry-After": "60" } },
          );
      }
      try {
        const response =
          await env.FINANCE.getByName("sepolia-ledger").fetch(req);
        if (response.status >= 500) throw Error("Ledger unavailable");
        return response;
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
