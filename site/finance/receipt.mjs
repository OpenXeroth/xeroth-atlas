// A read-only public receipt for the synthetic, finalized testnet exercise.
import { formatUnits } from "ethers";

export function receiptPage(r, download = "/finance/receipt.json") {
  const amount = (atomic, decimals) =>
    formatUnits(atomic, decimals).replace(/\.0$/, "");
  const escape = (value) =>
    String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const tx = (hash, title) => {
    if (!/^0x[0-9a-f]{64}$/.test(hash)) throw Error("Invalid receipt hash");
    return (
      '<a href="https://sepolia.basescan.org/tx/' + hash + '">' + title + "</a>"
    );
  };
  return new Response(
    `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Xeroth test payment receipt</title>
<style>@font-face{font-family:AtlasSans;src:url(/dm-sans.woff2)}body{font:17px/1.55 AtlasSans,system-ui;color:#173c34;background:#f5f7f2;max-width:40rem;margin:auto;padding:2rem 1rem}main{background:white;padding:1.4rem;border:1px solid #cbd8ce;border-radius:8px}a{color:#145846}h1{line-height:1.15}h2{font-size:1.15rem}strong{font-weight:700}li{margin:.6rem 0}code{overflow-wrap:anywhere}</style>
<a href="/finance">Xeroth Atlas research payments</a><h1>Test payment receipt</h1><main>
<p>A researcher account earned <strong>${escape(r.earnedWithoutWallet)}</strong> for a test paper submission. It had no connected wallet at the time of the award or sale.</p>
<ol><li>A buyer deposited ${escape(r.fundedBid)} and offered 0.625 test USDC per Xeroth.</li>
<li>The researcher sold ${escape(r.sold)} and received <strong>${escape(r.received)}</strong>. Atlas displayed <strong>approximately ${escape(r.valuation.display)}</strong> using ${escape(r.valuation.rate)} GBP per USDC, observed at ${escape(r.valuation.observed)}. Atlas charged zero for the sale.</li>
<li>The researcher verified a test wallet and withdrew ${escape(r.withdrawn)}. The operator paid the network fee in test ETH. The receiving address was <code>${escape(r.destination)}</code>.</li></ol>
<p>The researcher retained ${escape(amount(r.researcherBalances.XER.available, 8))} Xeroth in Atlas. After settlement the buyer who opened the test bid held ${escape(amount(r.buyerBalances.XER.available, 8))} Xeroth and had ${escape(amount(r.buyerBalances.USDC.reserved, 6))} test USDC reserved. Atlas fills the oldest bid first when prices are equal.</p>
<h2>Public chain records</h2><p>${tx(r.backing, "Award backing")} · ${tx(r.deposit, "Buyer deposit")} · ${tx(r.payout, "Finalized withdrawal")}</p>
<p>This was a synthetic workflow test on Base Sepolia. The test assets have no cash value. The pound amount illustrates the researcher's selected display currency.</p>
<p><a href="${escape(download)}">Download the verification record</a></p></main></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
