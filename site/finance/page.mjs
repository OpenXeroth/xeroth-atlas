export function financePage() {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Xeroth account · Atlas Sepolia</title>
<style>@font-face{font-family:AtlasSans;src:url(/dm-sans.woff2)}body{font:16px/1.5 AtlasSans,system-ui;color:#163c35;background:#f4f6f0;max-width:62rem;margin:auto;padding:2rem 1rem}a{color:inherit}h1{font-size:2.3rem;margin:.3em 0}h2{font-size:1.2rem}section{background:white;border:1px solid #cbd8ce;border-radius:8px;margin:1rem 0;padding:1rem}label{display:inline-flex;flex-direction:column;margin:.35rem .6rem .45rem 0}input,select,button{font:inherit;border:1px solid #9ab0a6;border-radius:4px;padding:.4rem}button{background:#195c48;color:white;cursor:pointer}button:disabled{opacity:.5}output{display:block;font-weight:600}code{overflow-wrap:anywhere}#message{position:sticky;top:0;background:#fff9dc}pre{white-space:pre-wrap}</style>
<header><a href="/contribute">Xeroth Atlas</a><h1>Research payments</h1><p>Base Sepolia testnet · Test tokens have no cash value. <a href="/finance/receipt">View the completed payment test</a>.</p></header>
<p role="status" id="message" aria-live="polite"></p>
<section><h2>Account access</h2><p><label>Public research name<input id="credit" maxlength="100"></label><button id="start">Create a testnet Atlas account</button></p><p id="research-key" hidden></p><label>Owner invitation<input id="invite" autocomplete="off" type="password"></label><button id="enrol">Create passkey</button> <button id="login">Sign in with passkey</button><details><summary>Recover a lost passkey</summary><label>Recovery code<input id="recovery" type="password" autocomplete="off"></label><button id="recover">Replace passkey</button></details><p id="recovery-output" hidden></p></section>
<div id="desk" hidden><p><span id="signed-in"></span> <button id="logout">Sign out of the testnet desk</button></p><section><h2>Your balances</h2><p id="offers"></p><p id="earned"></p><output id="balances"></output><p id="xer-estimate"></p><label>Display currency<select id="currency"><option value="">Choose currency</option></select></label><button id="save-currency">Save currency</button><p id="cash-estimate"></p></section>
<section><h2>Sell earned Xeroth</h2><p id="depth"></p><p id="last-sale"></p><label>Xeroth to sell<input id="sell-units" inputmode="decimal"></label><button id="quote">Preview sale</button><p id="sale-preview"></p><button id="fill" disabled>Confirm quoted sale</button></section>
<section><h2>Fund a buy offer</h2><label>Test USDC deposit<input id="deposit-units" inputmode="decimal"></label><button id="deposit">Deposit from Base Sepolia wallet</button><label>Deposit transaction<input id="deposit-tx"></label><button id="confirm-deposit">Check deposit finality</button>
<p><label>Xeroth wanted<input id="buy-units" inputmode="decimal"></label><label>USDC per Xeroth<input id="buy-price" inputmode="decimal"></label><button id="bid">Post funded bid for 24 hours</button></p><p id="my-bids"></p></section>
<section><h2>Withdraw</h2><button id="link-wallet">Verify my Base Sepolia wallet</button><p id="destination"></p><label>Asset<select id="withdraw-asset"><option>USDC</option><option>XER</option></select></label><label>Amount<input id="withdraw-units" inputmode="decimal"></label><button id="withdraw">Request sponsored withdrawal</button><div id="payments"></div></section>
<section><h2>Activity</h2><a href="/api/v1/finance/statement" download="atlas-sepolia-statement.json">Download statement</a><pre id="history"></pre></section></div><script type="module" src="/sepolia-finance.js"></script></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
