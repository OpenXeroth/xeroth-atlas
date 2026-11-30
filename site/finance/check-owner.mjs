// Exercise the deployed legacy origin, the new Atlas site and its isolated case desk.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { originalOrigin, accountOrigin } from "./owner.mjs";

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const open = async (origin) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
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
  await page.goto(origin + "/account");
  return { page, context, origin };
};
const finance = async (client, path, data) => {
  const url = client.origin + "/api/v1/finance/" + path;
  const r =
    data === undefined
      ? await client.context.request.get(url)
      : await client.context.request.post(url, {
          data,
          headers: { origin: client.origin },
        });
  const v = await r.json();
  assert.ok(r.ok(), path + ": " + (v.error || r.status()));
  return v;
};
const enroll = async (client, invite) => {
  await client.page.locator("#invite").fill(invite);
  const verified = client.page.waitForResponse((r) =>
    r.url().endsWith("/passkey/verify"),
  );
  await client.page.locator("#enrol").click();
  const response = await verified;
  assert.ok(response.ok(), "passkey registration");
  await client.page.locator("#desk").waitFor();
  return (await response.json()).owner;
};

try {
  const old = await open(originalOrigin);
  const owner = await finance(old, "start", {
    credit: "Sepolia origin-transfer exercise",
  });
  assert.equal(await enroll(old, owner.invite), owner.owner);
  const transfer = await finance(old, "settings/transfer", {});
  const site = await open(accountOrigin);
  assert.equal(await enroll(site, transfer.invite), owner.owner);
  const native = await site.context.request.get(
    accountOrigin + "/api/v1/account",
  );
  assert.equal((await native.json()).id, owner.owner);
  const settings = await finance(site, "settings");
  assert.equal(settings.devices.length, 2);
  const oldSession = settings.sessions.find((x) => !x.current);
  await finance(site, "settings/revoke-session", { id: oldSession.id });
  assert.ok(
    !(
      await old.context.request.get(originalOrigin + "/api/v1/finance/settings")
    ).ok(),
  );

  const req = site.context.request;
  const cases = await req.post(accountOrigin + "/history/review-desk/join", {
    headers: { origin: accountOrigin },
    form: { credit: "Sepolia historical contributor" },
  });
  assert.ok(cases.ok());
  const key = /<code>([a-f0-9]{64})<\/code>/.exec(await cases.text())?.[1];
  assert.ok(key, "case registration returned a legacy key");
  await finance(site, "settings/link-case", { key });
  await site.context.clearCookies({ name: "__Host-atlas_case_key" });
  const history = await req.get(accountOrigin + "/history/review-desk");
  assert.ok(history.ok());
  assert.match(await history.text(), /Sepolia historical contributor/);

  const question = (
    await (await req.get(accountOrigin + "/api/v1/questions")).json()
  ).results[0];
  const { researchKey } = await finance(site, "settings/agent", {
    target: question.id,
    label: "Sepolia exercise agent",
  });
  const agent = await browser.newContext({
    extraHTTPHeaders: {
      authorization: "Bearer " + researchKey,
      accept: "application/json",
    },
  });
  const form = {
    target: question.id,
    revision: question.revision,
    title: "Synthetic Sepolia owner account exercise",
    finding: "Two unit observations have an arithmetic mean of one.",
    method: "Add the two observations and divide by two.",
    limits: "Account integration exercise with two synthetic inputs.",
    next: "Repeat with unequal inputs.",
    assistance: "Automated Sepolia account qualification.",
    evidence: "https://arxiv.org/abs/1904.10695v1",
    locator: "Synthetic account test; no scientific result.",
  };
  const preview = await agent.request.post(accountOrigin + "/actions/preview", {
    form,
  });
  assert.ok(
    preview.ok(),
    "scoped preview: " +
      (preview.ok() ? "" : (await preview.text()).slice(0, 180)),
  );
  const submit = await agent.request.post(accountOrigin + "/actions/submit", {
    form: { ...form, preview: (await preview.json()).preview, attest: "yes" },
  });
  assert.ok(submit.ok(), "scoped submission");
  const draft = (await submit.json()).id;
  assert.ok(
    (
      await (await req.get(accountOrigin + "/api/v1/desk/mine")).json()
    ).results.some((x) => x.id === draft),
  );
  assert.ok(
    !(await agent.request.get(accountOrigin + "/api/v1/finance/account")).ok(),
  );
  const issued = (await finance(site, "settings")).agents[0];
  await finance(site, "settings/revoke-agent", { id: issued.id });
  assert.ok(
    !(
      await agent.request.post(accountOrigin + "/actions/preview", { form })
    ).ok(),
  );
  await finance(site, "settings/logout-all", {});
  assert.ok(!(await req.get(accountOrigin + "/api/v1/account")).ok());
  console.log(
    "Verified two-domain passkeys, same research owner, session revocation, historical case linking, scoped submission, agent revocation and global sign-out.",
  );
} finally {
  await browser.close();
}
