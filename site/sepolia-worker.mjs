import atlas from "./worker.mjs";
import { financePage } from "./finance/page.mjs";
export { AtlasFinance } from "./finance/service.mjs";
export default {
  fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    if (env.FINANCE_NETWORK !== "base-sepolia")
      return new Response("Testnet configuration required", { status: 503 });
    if (path === "/finance") return financePage();
    if (path.startsWith("/api/v1/finance/"))
      return env.FINANCE.getByName("sepolia-ledger").fetch(req);
    return atlas.fetch(req, env, ctx);
  },
};
