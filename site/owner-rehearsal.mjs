// Separate entry point for a private installation with disposable identities on Base Sepolia.
import atlas from "./worker.mjs";
import { page, heading, link, esc } from "./views.mjs";
export { AtlasWriter } from "./native-store.mjs";
const names = {
  author: "Contributor",
  editor: "Editor",
  reviewer1: "First referee",
  reviewer2: "Second referee",
  senior: "Senior referee",
};
const enc = new TextEncoder();
const cookieName = "__Host-atlas_rehearsal";
const desk = "/owner-test";
async function key(env) {
  return crypto.subtle.importKey(
    "raw",
    enc.encode(env.OWNER_TEST_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
function sessionValue(req) {
  return (
    (req.headers.get("cookie") || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1) || ""
  );
}
async function roleOf(req, env) {
  const [role, until, sig] = sessionValue(req).split(".");
  if (
    (!Object.hasOwn(names, role) && role!=="participant") ||
    !/^\d{10}$/.test(until) ||
    Number(until) <= Date.now() / 1000 ||
    !/^[a-f0-9]{64}$/.test(sig)
  )
    return null;
  const bytes = Uint8Array.from(sig.match(/../g), (x) => parseInt(x, 16));
  return (await crypto.subtle.verify(
    "HMAC",
    await key(env),
    bytes,
    enc.encode(role + "." + until),
  ))
    ? role
    : null;
}
async function choose(env, role) {
  const value = role + "." + Math.floor(Date.now() / 1000 + 8 * 3600);
  const signature = Array.from(
    new Uint8Array(
      await crypto.subtle.sign("HMAC", await key(env), enc.encode(value)),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  return new Response(null, {
    status: 303,
    headers: {
      Location: desk,
      "cache-control": "no-store",
      "set-cookie":
        cookieName +
        "=" +
        value +
        "." +
        signature +
        "; Max-Age=28800; Path=/; Secure; HttpOnly; SameSite=Lax",
    },
  });
}
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (
      env.CERTIFICATE_CHAIN_ID !== "84532" ||
      env.STRIPE_IDENTITY_MODE !== "test" ||
      !env.PREVIEW_KEY ||
      !env.OWNER_TEST_SECRET ||
      !env.OWNER_TEST_ACCOUNTS ||
      env.NATIVE_ORIGIN !== u.origin
    )
      return new Response("Owner installation unavailable", { status: 503 });
    // This entry point only exists on the five-account test installation.
    env = { ...env, ownerRehearsalScreening: true };
    const role = await roleOf(req, env);
    if (u.pathname === desk + "/sign-in" && req.method === "POST") {
      const supplied = (await req.formData()).get("key");
      if (supplied !== env.OWNER_TEST_SECRET)
        return new Response("Private owner desk", { status: 403 });
      return choose(env, "author");
    }
    if (u.pathname === desk + "/role" && req.method === "POST") {
      if (!role || req.headers.get("origin") !== u.origin)
        return new Response(null, { status: 403 });
      const next = (await req.formData()).get("role");
      return (Object.hasOwn(names, next) || next==="participant")
        ? choose(env, next)
        : new Response(null, { status: 400 });
    }
    if (u.pathname === desk && req.method === "GET") {
      if (!role)
        return page(
          "Atlas owner test",
          heading("Atlas owner test") +
            "<p>Open the private owner launch file on your Mac to sign in.</p>",
          403,
          { "cache-control": "no-store" },
        );
      const buttons = Object.entries(names)
        .map(
          ([k, v]) =>
            '<button name="role" value="' + k + '">' + esc(v) + "</button>",
        )
        .join(" ");
      return page(
        "Atlas owner test",
        heading("Atlas owner test") +
          "<p>Current test account: <strong>" +
          esc(names[role] || "Participant sign-in") +
          "</strong>. All five roles belong to this private rehearsal.</p>" +
          '<form method="post" action="/owner-test/role">' +
          buttons + ' <button name="role" value="participant">Test participant sign-in</button>' +
          "</form><p>" +
          link("/contribute", "Contribution desk") + " · " + link("/account/passkeys","Passkeys") +
          " · " +
          link("/review-desk", "Review desk") +
          " · " +
          link("/missions", "Missions") +
          " · " +
          link("/certificates", "Certificate register") +
          " · " +
          link("/account/certificates", "Your certificates") +
          " · " +
          link("/checks/pooled-counts", "Check a numerical claim") +
          "</p><p>Return to this page to change role. Work you submit here stays in the owner installation. Certificates use Base Sepolia. Use the synthetic name Atlas Test Contributor to exercise a clear screening, or Atlas Test Hold to exercise a hold.</p>",
        200,
        { "cache-control": "no-store" },
      );
    }
    if (!role || u.pathname.startsWith("/internal/"))
      return atlas.fetch(req, env, ctx);
    const accounts = JSON.parse(env.OWNER_TEST_ACCOUNTS);
    const headers = new Headers(req.headers);
    headers.set("x-atlas-preview", env.PREVIEW_KEY);
    if(role!=="participant") headers.set("authorization", "Bearer " + accounts[role]);
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      req.headers.get("origin") !== u.origin
    )
      return new Response(null, { status: 403 });
    return atlas.fetch(new Request(req, { headers }), env, ctx);
  },
};
