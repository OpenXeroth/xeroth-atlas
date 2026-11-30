// Test the public account entry points with a fresh, disposable browser profile.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = process.argv.includes("--public")
  ? "https://xeroth-atlas-sepolia.graham-8a8.workers.dev"
  : "http://localhost:8893";
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--no-sandbox"],
});
try {
  const ctx = await browser.newContext({
    locale: "en-GB",
    viewport: { width: 390, height: 844 },
  });
  const page = await ctx.newPage(),
    cdp = await ctx.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  const post = async (button, route) => {
    const out = page.waitForResponse((r) => r.url().endsWith(route));
    await page.locator(button).click();
    const r = await out;
    assert.ok(r.ok(), "HTTP " + r.status() + " for " + route);
    return r.json();
  };
  await page.goto(base + "/finance");
  await page.locator("#credit").fill("Sepolia onboarding exercise");
  const created = await post("#start", "/finance/start");
  assert.ok(created.researchKey);
  await page.waitForFunction(
    () => document.getElementById("invite").value.length > 0,
  );
  const enrolled = await post("#enrol", "/passkey/verify");
  assert.ok(enrolled.recoveryCode);
  await page.locator("#desk").waitFor();
  const checked = await page.evaluate(async (key) => {
    const r = await fetch("/api/v1/finance/account", {
      credentials: "omit",
      headers: { authorization: "Bearer " + key },
    });
    return r.status;
  }, created.researchKey);
  assert.ok(checked >= 400);
  await page.selectOption("#currency", "GBP");
  await post("#save-currency", "/finance/preferences");
  await page.waitForFunction(() =>
    document.getElementById("cash-estimate").textContent.includes("£"),
  );
  await page.locator("summary").click();
  await page.locator("#recovery").fill(enrolled.recoveryCode);
  const replaced = await post("#recover", "/passkey/verify");
  assert.equal(replaced.owner, created.owner);
  assert.notEqual(replaced.recoveryCode, enrolled.recoveryCode);
  const reused = await page.evaluate(
    async (recovery) =>
      (
        await fetch("/api/v1/finance/passkey/options", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ recovery }),
        })
      ).status,
    enrolled.recoveryCode,
  );
  assert.ok(reused >= 400);
  console.log(
    "Self-service account, wallet-free passkey, GBP display, research-key isolation and single-use recovery verified",
    base,
  );
} finally {
  await browser.close();
}
