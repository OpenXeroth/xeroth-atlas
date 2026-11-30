// Test the public account entry points with a fresh, disposable browser profile.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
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
    const r = await out.catch(async (e) => {
      throw Error(
        e.message + " / " + (await page.locator("#message").innerText()),
      );
    });
    assert.ok(r.ok(), "HTTP " + r.status() + " for " + route);
    if (route === "/finance/logout") return; // The UI immediately navigates away.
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
  if (base === "http://localhost:8893") {
    assert.match(created.owner, /^[0-9a-f-]{36}$/);
    const directory = fileURLToPath(new URL("../", import.meta.url));
    const disable = (flag) =>
      execFileSync(
        "./node_modules/.bin/wrangler",
        [
          "d1",
          "execute",
          "DB",
          "--local",
          "--config",
          "wrangler.sepolia.json",
          "--command",
          "UPDATE desk_accounts SET disabled=" +
            flag +
            " WHERE id='" +
            created.owner +
            "'",
        ],
        { cwd: directory, stdio: "pipe" },
      );
    disable(1);
    try {
      assert.ok(
        !(await ctx.request.get(base + "/api/v1/finance/account")).ok(),
      );
    } finally {
      disable(0);
    }
    assert.ok((await ctx.request.get(base + "/api/v1/finance/account")).ok());
  }
  const previousSession = await ctx.cookies();
  await page.getByText("Recover a lost passkey", { exact: true }).click();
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
  const previous = await browser.newContext();
  await previous.addCookies(previousSession);
  assert.ok(
    !(await previous.request.get(base + "/api/v1/finance/account")).ok(),
  );
  await previous.close();
  const current = await ctx.cookies();
  await post("#logout", "/finance/logout");
  await page.waitForFunction(() => document.getElementById("desk").hidden);
  assert.ok(!(await ctx.request.get(base + "/api/v1/finance/account")).ok());
  assert.ok(
    !(await ctx.cookies()).some((c) =>
      ["atlas_key", "atlas_fin", "__Host-atlas_owner"].includes(c.name),
    ),
  );
  const retired = await browser.newContext();
  await retired.addCookies(current);
  assert.ok(
    !(await retired.request.get(base + "/api/v1/finance/account")).ok(),
  );
  await retired.close();
  console.log(
    "Self-service account, wallet-free passkey, GBP display, research-key isolation, single-use recovery, session revocation and sign-out verified",
    base,
  );
} finally {
  await browser.close();
}
