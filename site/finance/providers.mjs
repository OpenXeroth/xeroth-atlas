import { jwtVerify, createRemoteJWKSet } from "jose";
import { requireValue } from "./ledger.mjs";
import { sha } from "../record.mjs";
import {
  randomToken,
  cookie,
  setCookie,
  ownerCookie,
  newSession,
  validSession,
  fresh,
  audit,
  limit,
} from "./owner.mjs";

const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const json = (v, status = 200) =>
  Response.json(v, { status, headers: { "Cache-Control": "no-store" } });
const b64 = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const callback = (origin) =>
  origin + "/api/v1/finance/identity/google/callback";
export async function googleClaims(token, client, nonce, keys = googleKeys) {
  const { payload: p } = await jwtVerify(token, keys, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: client,
    requiredClaims: ["exp", "iat", "sub", "nonce"],
  });
  requireValue(
    p.nonce === nonce &&
      (!p.azp || p.azp === client) &&
      typeof p.sub === "string",
    "Invalid Google confirmation",
  );
  return { subject: p.sub, email: p.email_verified === true ? p.email : null };
}
function firebaseBase(env) {
  requireValue(env.FIREBASE_API_KEY, "Email sign-in has not been configured");
  return "https://identitytoolkit.googleapis.com/v1/";
}
async function firebase(env, action, body) {
  const url =
    firebaseBase(env) +
    "accounts:" +
    action +
    "?key=" +
    encodeURIComponent(env.FIREBASE_API_KEY || "atlas-local");
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error("Email authentication could not be completed");
  return r.json();
}
export async function emailIdentity(env, idToken) {
  // The provider validates its own token through authenticated accounts:lookup.
  const { users } = await firebase(env, "lookup", { idToken });
  const u = users?.[0];
  requireValue(
    u?.localId && u.emailVerified && !u.disabled,
    "Verify your email before signing in",
  );
  const p = JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(
        atob(idToken.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")),
        (x) => x.charCodeAt(0),
      ),
    ),
  );
  requireValue(
    p.iss === "https://securetoken.google.com/" + env.FIREBASE_PROJECT_ID &&
      p.aud === env.FIREBASE_PROJECT_ID &&
      p.sub === u.localId &&
      p.exp > Date.now() / 1000 &&
      Number(u.validSince || 0) <= p.auth_time,
    "Sign in again",
  );
  return { subject: u.localId, email: u.email };
}
async function bindIdentity(service, provider, profile, flow, idToken) {
  const { db } = service;
  const id = provider + ":" + profile.subject,
    existing = db.get("identity", id);
  if (flow.intent === "link") {
    const active = db.get("session", flow.digest);
    requireValue(
      validSession(db, active) && fresh(active) && active.owner === flow.owner,
      "Sign in with your passkey again",
    );
    await service.activeAccount(active.owner);
    service.atomic(() => {
      const current = db.get("session", flow.digest);
      requireValue(
        validSession(db, current) &&
          fresh(current) &&
          current.owner === flow.owner,
        "Session changed",
      );
      const prior = db.get("identity", id);
      requireValue(
        !prior || prior.owner === flow.owner,
        "This sign-in is linked to another Atlas account",
      );
      db.put("identity", id, {
        owner: flow.owner,
        provider,
        email: profile.email,
      });
      audit(db, flow.owner, "Linked " + provider);
    });
    return json({ linked: true });
  }
  let owner = existing?.owner;
  if (!owner) {
    requireValue(
      flow.intent === "create" && flow.credit,
      "Choose Create account, or sign in with your existing passkey to link this provider",
    );
    // Reserve a stable UUID before the D1 insert so concurrent signups and retries converge.
    const reservation = service.atomic(
      () =>
        db.get("new-provider", id) ||
        db.put("new-provider", id, {
          owner: crypto.randomUUID(),
          credit: flow.credit,
        }),
    );
    owner = reservation.owner;
    await service.env.DB.prepare(
      "INSERT INTO desk_accounts(id,credit,role,key_hash) VALUES(?,?,'contributor',?) ON CONFLICT(id) DO NOTHING",
    )
      .bind(owner, reservation.credit, await sha(randomToken()))
      .run();
  }
  await service.activeAccount(owner);
  const raw = randomToken(),
    digest = await sha(raw);
  service.atomic(() => {
    const other = db.get("identity", id);
    requireValue(
      existing ? other?.owner === owner : !other || other.owner === owner,
      "Sign-in link changed",
    );
    db.put("identity", id, { provider, owner, email: profile.email });
    db.put("new-provider", id, null);
    newSession(
      db,
      digest,
      owner,
      provider,
      idToken
        ? {
            idToken,
            subject: profile.subject,
            expires: Date.now() + 30 * 60000,
          }
        : {},
    );
    audit(db, owner, "Signed in with " + provider);
  });
  const r = json({ owner });
  r.headers.append("Set-Cookie", setCookie(ownerCookie, raw, 28800));
  return r;
}
export async function providerRoute(service, route, req, b, session, digest) {
  const { db, env } = service,
    origin = new URL(req.url).origin;
  if (route === "identity/options")
    return json({
      google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      email: !!(env.FIREBASE_PROJECT_ID && env.FIREBASE_API_KEY),
    });
  if (route === "identity/recovery-case") {
    requireValue(req.method === "POST", "POST required");
    const ip = await sha(req.headers.get("cf-connecting-ip") || "local");
    limit(db, "recovery-case:" + ip, 3, 3600000);
    const contact = String(b.contact || "").trim(),
      reference = String(b.reference || "").trim();
    requireValue(
      /^[^\s@]+@[^\s@]+$/.test(contact) &&
        contact.length <= 254 &&
        reference.length >= 5 &&
        reference.length <= 300,
      "Enter a contact email and a public reference",
    );
    const id = crypto.randomUUID();
    db.put("recovery-case", id, {
      contact,
      reference,
      opened: Date.now(),
      state: "open",
    });
    return json({ id });
  }
  if (route === "identity/google/callback") {
    const url = new URL(req.url),
      state = url.searchParams.get("state"),
      browser = cookie(req, "__Host-atlas_oauth");
    requireValue(
      req.method === "GET" && state && browser && state.length < 150,
      "Invalid Google return",
    );
    const hash = await sha(state),
      browserHash = await sha(browser);
    const flow = service.atomic(() => {
      const f = db.get("oauth", hash);
      requireValue(
        f?.expires > Date.now() &&
          f.browser === browserHash &&
          f.origin === origin,
        "Google sign-in expired",
      );
      db.put("oauth", hash, null);
      return f;
    });
    const code = url.searchParams.get("code");
    requireValue(code, "Google sign-in cancelled");
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callback(origin),
        code_verifier: flow.verifier,
        grant_type: "authorization_code",
      }),
    });
    requireValue(r.ok, "Google login could not be completed");
    const profile = await googleClaims(
      (await r.json()).id_token,
      env.GOOGLE_CLIENT_ID,
      flow.nonce,
    );
    const result = await bindIdentity(service, "google", profile, flow);
    const headers = new Headers(result.headers);
    headers.set("Location", "/account");
    headers.append("Set-Cookie", setCookie("__Host-atlas_oauth", "", 0, "Lax"));
    return new Response(null, { status: 303, headers });
  }
  requireValue(req.method === "POST", "POST required");
  const ip = await sha(req.headers.get("cf-connecting-ip") || "local");
  limit(db, "provider:" + ip, 45, 600000);
  const intent = b.intent || "login",
    credit = String(b.credit || "")
      .trim()
      .slice(0, 100);
  requireValue(["link", "create", "login"].includes(intent), "Invalid intent");
  if (intent === "link")
    requireValue(
      fresh(session),
      "Sign in with the financial passkey to link an identity",
    );
  if (intent === "create" && b.action !== "reset")
    requireValue(
      credit && !session,
      "Enter a public research name and sign out before creating an account",
    );
  const flow = { intent, credit, owner: session?.owner, digest };
  if (route === "identity/google/start") {
    requireValue(
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
      "Google sign-in has not been configured",
    );
    const state = randomToken(),
      browser = randomToken(),
      verifier = randomToken(),
      nonce = randomToken();
    db.put("oauth", await sha(state), {
      ...flow,
      browser: await sha(browser),
      origin,
      verifier,
      nonce,
      expires: Date.now() + 300000,
    });
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: callback(origin),
      scope: "openid email",
      response_type: "code",
      state,
      nonce,
      prompt: "select_account",
      code_challenge_method: "S256",
      code_challenge: b64(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(verifier),
        ),
      ),
    });
    const r = json({
      url: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
    });
    r.headers.append(
      "Set-Cookie",
      setCookie("__Host-atlas_oauth", browser, 300, "Lax"),
    );
    return r;
  }
  if (route === "identity/email-change") {
    requireValue(fresh(session), "Confirm your passkey before changing email");
    const next = String(b.newEmail || "").trim();
    requireValue(
      next.length <= 254 &&
        /^[^\s@]+@[^\s@]+$/.test(next) &&
        typeof b.password === "string",
      "Enter your current password and new email",
    );
    const prior = await firebase(env, "signInWithPassword", {
      email: b.email,
      password: b.password,
      returnSecureToken: true,
    });
    const profile = await emailIdentity(env, prior.idToken);
    requireValue(
      db.get("identity", "password:" + profile.subject)?.owner ===
        session.owner,
      "Confirm the linked password account",
    );
    await firebase(env, "sendOobCode", {
      requestType: "VERIFY_AND_CHANGE_EMAIL",
      idToken: prior.idToken,
      newEmail: next,
    });
    audit(db, session.owner, "Requested verified email change");
    return json({
      message:
        "Check the new address to confirm the change, then sign in again.",
    });
  }
  requireValue(route === "identity/email", "Unknown identity action");
  const email = String(b.email || "").trim();
  requireValue(email.length <= 254 && email.includes("@"), "Enter your email");
  limit(db, "mail:" + (await sha(email.toLowerCase())), 15, 900000);
  if (b.action === "reset") {
    try {
      await firebase(env, "sendOobCode", {
        requestType: "PASSWORD_RESET",
        email,
      });
    } catch (e) {
      if (!String(e.message).includes("authentication could not")) throw e;
    }
    return json({ message: "If this account can be reset, check your email." });
  }
  requireValue(
    typeof b.password === "string" && b.password.length <= 512,
    "Enter your password",
  );
  if (b.action === "register") {
    const u = await firebase(env, "signUp", {
      email,
      password: b.password,
      returnSecureToken: true,
    });
    await firebase(env, "sendOobCode", {
      requestType: "VERIFY_EMAIL",
      idToken: u.idToken,
    });
    return json({
      message: "Check your verification email, then complete account creation.",
    });
  }
  requireValue(b.action === "authenticate", "Unknown email action");
  const u = await firebase(env, "signInWithPassword", {
    email,
    password: b.password,
    returnSecureToken: true,
  });
  const profile = await emailIdentity(env, u.idToken);
  return bindIdentity(service, "password", profile, flow, u.idToken);
}
