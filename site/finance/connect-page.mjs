export function connectPage() {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect wallet · Xeroth Atlas</title><style>
  @font-face{font-family:AtlasSans;src:url(/dm-sans.woff2)}*{box-sizing:border-box}body{font:17px/1.5 AtlasSans,system-ui;color:#163c35;background:#f4f6f0;margin:0}main{max-width:30rem;margin:10vh auto;padding:1.4rem}h1{font-size:2rem;line-height:1.15}button,a{display:inline-block;padding:.75rem 1rem;border:0;border-radius:5px;background:#195c48;color:white;font:inherit}button:disabled{opacity:.55}[hidden]{display:none}output{display:block;overflow-wrap:anywhere}</style>
  <main><p>Xeroth Atlas · Base Sepolia</p><h1 id="title">Connect this wallet</h1><p id="help">Choose your address in MetaMask and sign the message. This uses no gas. You’ll save the address back in Atlas.</p><button id="sign">Choose address and sign</button><a id="open" hidden>Open in MetaMask</a><output id="status" role="status"></output></main><script type="module" src="/wallet-sign.js"></script></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
