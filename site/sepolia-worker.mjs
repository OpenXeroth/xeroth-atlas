// The old payment store stays in its original namespace for historical reconciliation.
import { DurableObject } from "cloudflare:workers";
import atlas from "./worker.mjs";

export class AtlasFinance extends DurableObject {
  paymentHistory() {
    const db = this.ctx.storage.sql;
    const counts = db.exec("SELECT kind, COUNT(*) AS n FROM objects GROUP BY kind ORDER BY kind").toArray();
    const claims = db.exec(`SELECT id, json_extract(value,'$.units') AS units,
      json_extract(value,'$.status') AS status, json_extract(value,'$.commitTx') AS commitment,
      json_extract(value,'$.task') AS task, (SELECT json_extract(t.value,'$.terms.submitBy') FROM objects t WHERE t.kind='task' AND t.id=json_extract(c.value,'$.task')) AS due,
      json_extract(value,'$.payTx') AS payment, json_extract(value,'$.cancelTx') AS cancellation
      FROM objects c WHERE kind='claim' ORDER BY id`).toArray();
    return { chain_id: 84532, contract: "0xC852A8a31b817F738824e6cc8265Bae1CD4bF64D", counts, claims };
  }
  async alarm() {
    await this.ctx.storage.deleteAlarm();
  }
}

const notice = "Atlas has retired the Base Sepolia token payment test. Historical transactions remain on Base Sepolia. Accepted research now earns a research certificate.";
const headers = {"Cache-Control":"no-store", Link:'<https://atlas.xeroth.ai/certificates>; rel="successor-version"'};

export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    if (path === "/internal/legacy-payment-history") {
      if (req.method !== "GET" || !env.FINANCE_OPERATOR || req.headers.get("authorization") !== "Bearer "+env.FINANCE_OPERATOR)
        return new Response(null,{status:403,headers});
      return Response.json(await env.FINANCE.getByName("sepolia-ledger").paymentHistory(),{headers});
    }
    if (path==="/account" || path==="/finance" || path.startsWith("/connect-wallet/"))
      return new Response("<!doctype html><html lang=en><meta charset=utf-8><title>Atlas payment test retired</title><main><h1>Atlas payment test retired</h1><p>"+notice+"</p><p><a href='https://atlas.xeroth.ai/certificates'>Research certificate register</a></p></main></html>",{status:410,headers:{...headers,"content-type":"text/html; charset=utf-8"}});
    if (path.startsWith("/api/v1/finance/") || ["/sepolia-finance.js","/sepolia-wallet.mjs","/wallet-sign.js"].includes(path) || !["GET","HEAD"].includes(req.method))
      return Response.json({error:notice, successor:"https://atlas.xeroth.ai/certificates"},{status:410,headers});
    return atlas.fetch(req,env,ctx);
  },
};
