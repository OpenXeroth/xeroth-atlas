import { DurableObject } from "cloudflare:workers";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import {
  getAddress,
  hexlify,
  getBytes,
  verifyMessage,
  Interface,
  hashMessage,
} from "ethers";
import { Ledger, requireValue, units } from "./ledger.mjs";
import { CHAIN, USDC, finalizedEvent, rpc, key } from "./chain.mjs";
import { sha } from "../record.mjs";
import { action as deskAction } from "../desk.mjs";
import { fiatDisplay } from "./valuation.mjs";

import {
  ownedRows,
  audit,
  fresh,
  financial,
  validSession,
  newSession,
  ownerCookie,
  setCookie,
  sessionDigest,
  limit,
} from "./owner.mjs";
import { providerRoute, emailIdentity } from "./providers.mjs";
import { deliverAward, approveAward } from "./approvals.mjs";
import { accountStatus, available } from "./incidents.mjs";
import { settings } from "./settings.mjs";

const json = (value, status = 200, headers = {}) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const random = () => crypto.randomUUID();
const walletMessage = (origin, owner, address, nonce, expires) =>
  [
    new URL(origin).host +
      " wants you to link this Ethereum address to your Atlas testnet account:",
    address,
    "",
    "Verify your withdrawal destination.",
    "",
    "URI: " + origin,
    "Version: 1",
    "Chain ID: 84532",
    "Nonce: " + nonce,
    "Expiration Time: " + new Date(expires).toISOString(),
    "Request ID: " + owner,
  ].join("\n");
export class AtlasFinance extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = new Ledger(ctx.storage.sql);
  }
  atomic(fn) {
    return this.ctx.storage.transactionSync(fn);
  }
  async fetch(req) {
    try {
      return await this.route(req);
    } catch (e) {
      return json({ error: e.message }, 409);
    }
  }
  async route(req) {
    const { pathname, origin, hostname } = new URL(req.url);
    const route = pathname.replace(/^\/api\/v1\/finance\//, "");
    const db = this.db,
      now = Date.now();
    requireValue(
      this.env.FINANCE_NETWORK === "base-sepolia",
      "Sepolia finance disabled",
    );
    const b = req.method === "POST" ? await req.json() : {};
    const digest = await sessionDigest(req);
    if (route === "status")
      return json({
        chainId: CHAIN,
        usdc: USDC,
        token: this.env.XEROTH_TOKEN || null,
        cash: this.env.USDC_VAULT || null,
        awards: this.env.XEROTH_VAULT || null,
        testnet: true,
      });
    if (route.startsWith("operator/")) {
      requireValue(
        this.env.FINANCE_OPERATOR &&
          req.headers.get("authorization") ===
            "Bearer " + this.env.FINANCE_OPERATOR,
        "Operator credential required",
      );
      return json(await this.operator(route, b));
    }
    if (req.method === "POST")
      requireValue(
        req.headers.get("origin") === origin,
        "Same-origin request required",
      );
    if (route === "logout" && req.method === "POST") {
      if (digest) db.put("session", digest, null);
      const response = json({ signedOut: true });
      response.headers.append("Set-Cookie", setCookie(ownerCookie, "", 0));
      response.headers.append(
        "Set-Cookie",
        "atlas_fin=; Path=/api/v1/finance; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      );
      response.headers.append(
        "Set-Cookie",
        "atlas_key=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      );
      return response;
    }
    const session = await this.sessionFor(digest);
    const owner = session?.owner;
    if (route.startsWith("identity/")) {
      if (route !== "identity/google/callback")
        return providerRoute(this, route, req, b, session, digest);
      try {
        return await providerRoute(this, route, req, b, session, digest);
      } catch {
        return new Response(null, {
          status: 303,
          headers: {
            Location: "/account?google=retry",
            "Cache-Control": "no-store",
            "Set-Cookie": setCookie("__Host-atlas_oauth", "", 0, "Lax"),
          },
        });
      }
    }
    if (route === "start" && req.method === "POST") {
      requireValue(!owner, "Sign out before creating another account");
      const result = await deskAction(
        new Request(req.url),
        this.env,
        "register",
        {
          credit: b.credit,
        },
      );
      const identity = await this.env.DB.prepare(
        "SELECT id FROM desk_accounts WHERE key_hash=?",
      )
        .bind(await sha(result.data.personal_key))
        .first();
      const invite = random() + random();
      db.put("invite", await sha(invite), {
        origin,
        owner: identity.id,
        expires: now + 600000,
      });
      return json(
        { owner: identity.id, invite, researchKey: result.data.personal_key },
        201,
      );
    }
    if (req.method === "POST" && route.startsWith("passkey/")) {
      limit(
        db,
        "passkey:" +
          (await sha(req.headers.get("cf-connecting-ip") || "local")),
        120,
        600000,
      );
      return await this.passkey(
        route,
        b,
        origin,
        hostname,
        session ? digest : null,
      );
    }
    if (route === "last-sale") {
      const fill = db.sql
        .exec(
          "SELECT f.units,f.usdc,f.time,o.price FROM fills f JOIN orders o ON f.bid=o.id ORDER BY f.seq DESC LIMIT 1",
        )
        .toArray()[0];
      return json(fill || null);
    }
    if (route === "market")
      return json(
        this.atomic(() => {
          db.expire(now);
          return db.orders().map(({ price, quantity, filled, expires }) => ({
            price,
            available: String(BigInt(quantity) - BigInt(filled)),
            expires,
          }));
        }),
      );
    requireValue(owner, "Sign in with the financial passkey");
    const identity = await this.activeAccount(owner);
    if (route === "settings" || route.startsWith("settings/")) {
      requireValue(
        route === "settings" || req.method === "POST",
        "POST required",
      );
      return json(await settings(this, route, b, session, digest, origin));
    }
    if (route === "sample-report" && req.method === "POST") {
      const award = db.get("award", b.award);
      requireValue(
        award?.owner === owner &&
          award.samplePublication &&
          award.status === "reserved",
        "No commissioned published-paper review",
      );
      requireValue(
        b.publication === award.samplePublication &&
          b.revision === award.revision &&
          typeof b.report === "string" &&
          b.report.trim().length >= 20 &&
          b.report.length <= 8000,
        "Identify the pinned publication and record the independent review",
      );
      const report = {
        id: award.id,
        owner,
        publication: b.publication,
        revision: b.revision,
        report: b.report.trim(),
      };
      const previous = db.get("sample-report", award.id);
      requireValue(
        !previous || previous.report === report.report,
        "Report already submitted",
      );
      return json(db.put("sample-report", award.id, report));
    }
    if (req.method === "POST" && route !== "preferences") {
      requireValue(
        financial(session),
        "Confirm your passkey for financial actions",
      );
      if (["wallet-challenge", "wallet-link", "withdrawals"].includes(route))
        requireValue(fresh(session), "Sign in with your passkey again");
    }
    if (route === "statement") {
      const rows = db.sql
        .exec(
          "SELECT value FROM objects WHERE kind='response' AND id>=? AND id<? ORDER BY rowid",
          owner + ":",
          owner + ";",
        )
        .toArray();
      const sales = rows
        .map((r) => JSON.parse(r.value))
        .filter((v) => JSON.parse(v.body)[0] === "fills")
        .map((v) => v.result);
      return json({
        network: "Base Sepolia",
        owner,
        sales,
        journal: db.sql
          .exec("SELECT * FROM journal WHERE owner=? ORDER BY seq", owner)
          .toArray(),
      });
    }
    if (route === "account") {
      const a = this.atomic(() => {
        db.expire(now);
        return db.account(owner);
      });
      const sellable = this.atomic(() =>
        db.plan(owner, BigInt(a.balances.XER.available), now),
      );
      a.credit = identity.credit;
      a.depth = { net: sellable.net, unfilled: sellable.unfilled };
      const locale = db.get("locale", owner) || "en";
      const one = await this.value("1000000", a.currency, locale);
      const estimate = (amount) =>
        one.rate
          ? {
              ...one,
              display: fiatDisplay(amount, one.rate, a.currency, locale),
            }
          : one;
      a.valuation = estimate(a.balances.USDC.available);
      a.depth.valuation = estimate(a.depth.net);
      a.orders = db.orders().filter((b) => b.owner === owner);
      a.offers = db.sql
        .exec(
          "SELECT value FROM objects WHERE kind='offer' AND json_extract(value,'$.owner')=? AND json_extract(value,'$.status')='offered' ORDER BY rowid DESC LIMIT 50",
          owner,
        )
        .toArray()
        .map((row) => JSON.parse(row.value));
      a.awards = db.sql
        .exec(
          "SELECT value FROM objects WHERE kind='award' AND json_extract(value,'$.owner')=? ORDER BY rowid DESC LIMIT 50",
          owner,
        )
        .toArray()
        .map((r) => JSON.parse(r.value));
      a.withdrawals = db.sql
        .exec(
          "SELECT value FROM objects WHERE kind='withdrawal' AND json_extract(value,'$.owner')=? ORDER BY rowid DESC LIMIT 50",
          owner,
        )
        .toArray()
        .map((r) => JSON.parse(r.value));
      return json(a);
    }
    requireValue(req.method === "POST", "POST required");
    if (route === "wallet-challenge") {
      const address = getAddress(b.address);
      const expires = now + 300000;
      const message = walletMessage(
        origin,
        owner,
        address,
        random().replaceAll("-", ""),
        expires,
      );
      return json(
        db.put("wallet-challenge", owner, {
          message,
          address,
          expires,
          origin,
        }),
      );
    }
    if (route === "wallet-link") {
      const c = db.get("wallet-challenge", owner);
      requireValue(
        c && c.expires > now && c.origin === origin,
        "Wallet challenge expired",
      );
      let ok = false;
      try {
        ok = getAddress(verifyMessage(c.message, b.signature)) === c.address;
      } catch {}
      if (!ok) {
        const abi = new Interface([
          "function isValidSignature(bytes32,bytes) view returns(bytes4)",
        ]);
        requireValue(
          BigInt(await rpc(this.env.SEPOLIA_RPC, "eth_chainId", [])) === 84532n,
          "Wrong chain",
        );
        const result = await rpc(this.env.SEPOLIA_RPC, "eth_call", [
          {
            to: c.address,
            data: abi.encodeFunctionData("isValidSignature", [
              hashMessage(c.message),
              b.signature,
            ]),
          },
          "latest",
        ]);
        ok = result.startsWith("0x1626ba7e");
      }
      requireValue(ok, "Signature does not prove wallet ownership");
      return json(
        this.atomic(() => {
          requireValue(
            db.get("wallet-challenge", owner)?.message === c.message,
            "Challenge consumed",
          );
          db.put("wallet-challenge", owner, null);
          const old = db.get("wallet", owner);
          return db.put("wallet", owner, {
            address: c.address,
            available:
              old?.address === c.address
                ? old.available
                : old
                  ? now + 48 * 3600000
                  : now,
          });
        }),
      );
    }
    if (route === "deposit-intents" || route === "deposit-calldata")
      requireValue(this.env.USDC_VAULT, "Testnet vault not deployed");
    if (route === "deposit-calldata") {
      const intent = db.get("deposit", b.intent);
      requireValue(
        intent?.owner === owner && intent.expires > now,
        "Invalid deposit intent",
      );
      const abi = new Interface([
        "function approve(address,uint256)",
        "function deposit(bytes32,uint256)",
      ]);
      return json([
        {
          to: USDC,
          data: abi.encodeFunctionData("approve", [
            this.env.USDC_VAULT,
            intent.units,
          ]),
        },
        {
          to: this.env.USDC_VAULT,
          data: abi.encodeFunctionData("deposit", [intent.id, intent.units]),
        },
      ]);
    }
    if (route === "confirm-deposit") {
      const intent = db.get("deposit", b.intent);
      requireValue(intent?.owner === owner, "Unknown deposit intent");
      if (intent.status === "credited") return json(intent);
      const r = await finalizedEvent(
        this.env,
        b.hash,
        this.env.USDC_VAULT,
        "Deposited",
        intent.id,
      );
      requireValue(
        getAddress(r.data[1]) === intent.payer &&
          String(r.data[2]) === intent.units,
        "Deposit terms differ",
      );
      const block = await rpc(this.env.SEPOLIA_RPC, "eth_getBlockByHash", [
        r.block,
        false,
      ]);
      requireValue(
        Number(BigInt(block.timestamp)) * 1000 <= intent.expires,
        "Deposit needs late-payment review",
      );
      return json(
        this.atomic(() => {
          const current = db.get("deposit", intent.id);
          if (current.status === "credited") return current;
          db.recordCredit("USDC", owner, intent.units, intent.id, r);
          return db.put("deposit", intent.id, {
            ...intent,
            status: "credited",
            hash: b.hash,
          });
        }),
      );
    }
    if (route === "withdrawals")
      requireValue(
        now - session.created < 300000 &&
          now >= (db.get("recovery-hold", owner) || 0),
        "Sign in again before withdrawal",
      );
    const id = req.headers.get("idempotency-key");
    const result = this.atomic(() => db.command(owner, route, b, id, now));
    if (route === "sell-quotes") {
      const previous = db.get("quote-fx", result.id);
      if (previous) return json({ ...result, valuation: previous });
      const valuation = await this.value(
        result.net,
        db.get("currency", owner),
        db.get("locale", owner) || "en",
      );
      db.put("quote-fx", result.id, valuation);
      return json({ ...result, valuation });
    }
    return json(result);
  }
  async value(micro, currency, locale) {
    if (!currency) return { currency: null, display: null };
    try {
      // A test asset has no redeemable fiat value. Translate a reference mainnet USDC price.
      const url =
        "https://api.coinbase.com/v2/prices/USDC-" + currency + "/spot";
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
      const observed = Date.parse(r.headers.get("date"));
      const quote = (await r.json()).data;
      requireValue(
        r.ok &&
          Number.isFinite(observed) &&
          Math.abs(Date.now() - observed) < 900000 &&
          quote.base === "USDC" &&
          quote.currency === currency &&
          Number(quote.amount) > 0,
        "Unavailable FX",
      );
      return {
        currency,
        rate: quote.amount,
        observed: new Date(observed).toISOString(),
        source: url,
        display: fiatDisplay(micro, quote.amount, currency, locale),
        testnetEstimate: true,
      };
    } catch {
      return { currency, display: null, reason: "Reference rate unavailable" };
    }
  }
  async sessionFor(digest) {
    if (!digest) return null;
    const s = this.db.get("session", digest);
    if (!validSession(this.db, s) || !available(this.db, s.owner)) return null;
    if (s.method === "password") {
      try {
        const p = await emailIdentity(this.env, s.idToken);
        if (p.subject !== s.subject) return null;
      } catch {
        return null;
      }
    }
    if (!validSession(this.db, this.db.get("session", digest))) return null;
    if (s.idleUntil && s.idleUntil - Date.now() < 25 * 60000)
      this.db.put("session", digest, { ...s, idleUntil: Date.now() + 1800000 });
    return s;
  }
  async researchOwner(digest) {
    const s = await this.sessionFor(digest);
    return s
      ? await this.env.DB.prepare(
          "SELECT id,credit,role FROM desk_accounts WHERE id=? AND disabled=0",
        )
          .bind(s.owner)
          .first()
      : null;
  }
  async linkedCase(digest) {
    const owner = await this.researchOwner(digest);
    return owner && this.db.get("owner-case", owner.id)?.id;
  }
  async researchAgent(digest) {
    const key = this.db.get("agent", digest);
    if (!key || !available(this.db, key.owner)) return null;
    const owner = await this.env.DB.prepare(
      "SELECT id,credit FROM desk_accounts WHERE id=? AND disabled=0",
    )
      .bind(key.owner)
      .first();
    return owner && { ...owner, role: "contributor", agentTarget: key.target };
  }
  async activeAccount(owner) {
    requireValue(available(this.db, owner), "Atlas account unavailable");
    const account = await this.env.DB.prepare(
      "SELECT credit FROM desk_accounts WHERE id=? AND disabled=0",
    )
      .bind(owner)
      .first();
    requireValue(account, "Atlas account unavailable");
    return account;
  }
  async passkey(route, b, origin, rpID, sessionId) {
    const db = this.db,
      now = Date.now();
    if (route === "passkey/options") {
      const recovery = typeof b.recovery === "string";
      const enroll = recovery || typeof b.invite === "string";
      let invited;
      if (enroll) {
        invited = db.get(
          recovery ? "recovery" : "invite",
          await sha(recovery ? b.recovery : b.invite),
        );
        requireValue(
          invited &&
            (!sessionId ||
              db.get("session", sessionId)?.owner === invited.owner) &&
            !invited.used &&
            (!invited.origin || invited.origin === origin) &&
            (recovery || invited.expires > now),
          "Invalid owner invitation",
        );
      }
      const options = enroll
        ? await generateRegistrationOptions({
            rpName: "Xeroth Atlas Sepolia",
            rpID,
            userName: invited.owner,
            userID: new TextEncoder().encode(invited.owner),
            attestationType: "none",
            authenticatorSelection: {
              residentKey: "required",
              userVerification: "required",
            },
          })
        : await generateAuthenticationOptions({
            rpID,
            userVerification: "required",
          });
      const id = random();
      db.put("challenge", id, {
        challenge: options.challenge,
        expires: now + 120000,
        enroll,
        origin,
        owner:
          invited?.owner ?? (sessionId && db.get("session", sessionId)?.owner),
        recovery,
        additional: invited?.additional || false,
        label: invited?.label || "Original passkey",
        invite: enroll ? await sha(recovery ? b.recovery : b.invite) : null,
      });
      return json({ id, options });
    }
    requireValue(route === "passkey/verify", "Unknown passkey operation");
    const c = db.get("challenge", b.id);
    requireValue(
      c && c.expires > now && c.origin === origin,
      "Expired passkey challenge",
    );
    const expected = {
      expectedChallenge: c.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    };
    let owner, credential, counter;
    if (c.enroll) {
      const v = await verifyRegistrationResponse({
        ...expected,
        response: b.response,
      });
      requireValue(v.verified, "Passkey enrolment failed");
      const k = v.registrationInfo.credential;
      owner = c.owner;
      credential = {
        owner,
        id: k.id,
        publicKey: hexlify(k.publicKey),
        counter: k.counter,
      };
    } else {
      credential = db.get("credential", b.response.id);
      requireValue(credential, "Unknown credential");
      const v = await verifyAuthenticationResponse({
        ...expected,
        response: b.response,
        credential: {
          ...credential,
          publicKey: getBytes(credential.publicKey),
        },
      });
      requireValue(v.verified, "Passkey verification failed");
      owner = credential.owner;
      requireValue(
        !c.owner || c.owner === owner,
        "Use a passkey for the signed-in account",
      );
      counter = v.authenticationInfo.newCounter;
    }
    await this.activeAccount(owner);
    const token = random() + random(),
      digest = await sha(token);
    const recoveryCode = c.enroll && !c.additional ? random() + random() : null;
    const recoveryDigest = recoveryCode ? await sha(recoveryCode) : null;
    this.atomic(() => {
      requireValue(
        db.get("challenge", b.id)?.challenge === c.challenge,
        "Challenge consumed",
      );
      db.put("challenge", b.id, null);
      if (c.enroll) {
        const kind = c.recovery ? "recovery" : "invite";
        const invite = db.get(kind, c.invite);
        requireValue(
          invite &&
            !invite.used &&
            (c.recovery || invite.expires > now) &&
            (!invite.origin || invite.origin === origin) &&
            (!invite.transferSession ||
              (validSession(db, db.get("session", invite.transferSession)) &&
                db.get("session", invite.transferSession).owner === owner)) &&
            (!invite.grant ||
              (sessionId === invite.grant &&
                validSession(db, db.get("session", sessionId)))) &&
            (c.recovery || c.additional || !db.get("enrolled", owner)),
          "Already enrolled",
        );
        db.put(kind, c.invite, { ...invite, used: true });
        if (recoveryDigest) db.put("recovery", recoveryDigest, { owner });
        if (c.recovery) {
          for (const k of ownedRows(db, "credential", owner))
            db.put("credential", k.id, null);
          for (const invite of ownedRows(db, "invite", owner))
            db.put("invite", invite.id, null);
          for (const r of ownedRows(db, "recovery", owner))
            if (r.id !== recoveryDigest) db.put("recovery", r.id, null);
          db.put("revoked-before", owner, now);
          db.put(
            "session-epoch",
            owner,
            (db.get("session-epoch", owner) || 0) + 1,
          );
          db.put("recovery-hold", owner, now + 48 * 3600000);
        }
        db.put("active-credential", owner, credential.id);
        db.put("enrolled", owner, true);
        db.once("credential", credential.id, {
          ...credential,
          label: c.label,
          lastUsed: now,
        });
        audit(db, owner, c.recovery ? "Recovered account" : "Enrolled passkey");
      } else {
        const k = db.get("credential", credential.id);
        requireValue(
          k && (!k.counter || counter > k.counter),
          "Stale passkey assertion",
        );
        db.put("credential", k.id, { ...k, counter, lastUsed: now });
      }
      if (sessionId) db.put("session", sessionId, null);
      newSession(db, digest, owner, "passkey");
    });
    const response = json({ owner, ...(recoveryCode ? { recoveryCode } : {}) });
    response.headers.append("Set-Cookie", setCookie(ownerCookie, token, 28800));
    response.headers.append(
      "Set-Cookie",
      "atlas_fin=; Path=/api/v1/finance; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
    );
    return response;
  }
  async operator(route, b) {
    const db = this.db;
    if (route === "operator/account-status")
      return this.ctx.blockConcurrencyWhile(() => accountStatus(this, b));
    if (route === "operator/recovery-cases")
      return db.sql
        .exec(
          "SELECT id,value FROM objects WHERE kind='recovery-case' AND json_extract(value,'$.state')='open' ORDER BY rowid LIMIT 100",
        )
        .toArray()
        .map((row) => ({ id: row.id, ...JSON.parse(row.value) }));
    if (route === "operator/resolve-case") {
      const record = db.get("recovery-case", b.id);
      requireValue(
        record &&
          typeof b.note === "string" &&
          b.note.trim().length >= 8 &&
          b.note.length <= 500,
        "Record the reviewed disposition",
      );
      return db.put("recovery-case", b.id, {
        ...record,
        state: "closed",
        note: b.note,
        closed: Date.now(),
      });
    }
    if (route === "operator/can-settle") {
      const item = db.get(b.kind === "award" ? "award" : "withdrawal", b.id);
      requireValue(item, "Unknown instruction");
      return {
        period:
          b.kind === "award" ? (db.get("offer", item.slot)?.period ?? 0) : null,
        allowed:
          available(db, item.owner) &&
          item.status === (b.kind === "award" ? "approved" : "pending"),
      };
    }
    if (route === "operator/invite") {
      requireValue(
        await this.env.DB.prepare(
          "SELECT id FROM desk_accounts WHERE id=? AND disabled=0",
        )
          .bind(b.owner)
          .first(),
        "Unknown Atlas contributor",
      );
      requireValue(!db.get("enrolled", b.owner), "Owner already enrolled");
      const invite = random() + random();
      db.put("invite", await sha(invite), {
        owner: b.owner,
        expires: Date.now() + 86400000,
      });
      return { invite };
    }
    if (route === "operator/offer") {
      requireValue(
        typeof b.slot === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(b.slot),
        "Invalid assignment slot",
      );
      requireValue(
        [
          "reader",
          "referee",
          "second-referee",
          "design",
          "milestone",
          "publication",
        ].includes(b.role),
        "Unknown reward role",
      );
      const target = await this.env.DB.prepare(
        "SELECT revision FROM heads WHERE id=?",
      )
        .bind(b.target)
        .first();
      requireValue(
        target && target.revision === b.revision,
        "Unknown approved target revision",
      );
      requireValue(
        await this.env.DB.prepare(
          "SELECT id FROM desk_accounts WHERE id=? AND disabled=0",
        )
          .bind(b.owner)
          .first(),
        "Unknown payee",
      );
      if (b.role === "second-referee")
        requireValue(
          ["consequential", "disagreement", "sample"].includes(b.reviewReason),
          "Record the reason for a second referee",
        );
      let publication;
      if (b.role === "publication") {
        const study = await this.env.DB.prepare(
          "SELECT id FROM drafts WHERE id=? AND owner=? AND status='accepted' AND publication IS NOT NULL",
        )
          .bind(String(b.study || ""), b.owner)
          .first();
        const doi = String(b.doi || "")
          .trim()
          .toLowerCase();
        requireValue(
          study &&
            /^10\.\d{4,9}\/[^\s]{1,200}$/.test(doi) &&
            b.peerReviewed === true,
          "Confirm the journal peer review, DOI and accepted originating Atlas study",
        );
        publication = { study: study.id, doi };
      }
      const offer = {
        ...publication,
        ...(b.role === "second-referee"
          ? { reviewReason: b.reviewReason }
          : {}),
        slot: b.slot,
        owner: b.owner,
        target: b.target,
        revision: b.revision,
        role: b.role,
        units: String(units(b.units)),
        status: "offered",
      };
      const old = db.get("offer", b.slot);
      const abi = new Interface([
        "function boundaries(uint256) view returns(uint256)",
      ]);
      requireValue(
        this.env.XEROTH_TOKEN || old,
        "Awaiting testnet treasury deployment",
      );
      let period = old?.period ?? 0;
      if (!old) {
        requireValue(
          BigInt(await rpc(this.env.SEPOLIA_RPC, "eth_chainId", [])) === 84532n,
          "Wrong chain",
        );
        const boundaries = await Promise.all(
          Array.from({ length: 6 }, (_, i) =>
            rpc(this.env.SEPOLIA_RPC, "eth_call", [
              {
                to: this.env.XEROTH_TOKEN,
                data: abi.encodeFunctionData("boundaries", [i]),
              },
              "latest",
            ]).then((n) => Number(BigInt(n)) * 1000),
          ),
        );
        const now = Date.now();
        period = boundaries.findIndex(
          (v, i) => i < 5 && v <= now && now < boundaries[i + 1],
        );
      }
      return this.atomic(() => {
        if (publication)
          for (const value of [publication.study, publication.doi]) {
            const previous = db.get("publication-slot", value);
            requireValue(
              !previous || previous === offer.slot,
              "This study or publication already has a bonus",
            );
            db.put("publication-slot", value, offer.slot);
          }
        return db.reserveOffer(offer, period);
      });
    }
    if (route === "operator/commission" || route === "operator/approve") {
      const draft = await this.env.DB.prepare(
        "SELECT id,owner,nonce,status,publication,proposal FROM drafts WHERE id=?",
      )
        .bind(b.draft)
        .first();
      requireValue(draft, "Unknown research draft");
      const referee = b.role === "referee" || b.role === "second-referee";
      if (route.endsWith("/commission")) {
        const sample =
          draft.status === "accepted" &&
          draft.publication &&
          b.role === "second-referee" &&
          db.get("offer", b.slot)?.reviewReason === "sample";
        const bonus =
          draft.status === "accepted" &&
          b.role === "publication" &&
          db.get("offer", b.slot)?.study === draft.id;
        if (b.role === "publication")
          requireValue(
            bonus,
            "Publication bonus must name this accepted originating study",
          );
        requireValue(
          sample ||
            bonus ||
            !["accepted", "closed", "withdrawn"].includes(draft.status),
          "Commission before acceptance",
        );
        const proposal = JSON.parse(draft.proposal),
          offer = db.get("offer", b.slot);
        requireValue(
          offer &&
            (referee
              ? offer.owner !== draft.owner
              : offer.owner === draft.owner) &&
            offer.role === b.role &&
            offer.target === proposal.target.id &&
            offer.revision === proposal.target.revision,
          "No matching precommissioned assignment",
        );
        return this.atomic(() => {
          const old = db.get("award", draft.id + ":" + b.role);
          if (old) {
            requireValue(old.slot === b.slot, "Already assigned");
            return old;
          }
          requireValue(
            db.get("offer", b.slot).status === "offered",
            "Assignment already used",
          );
          if (referee) {
            const other = db.get(
              "award",
              draft.id +
                ":" +
                (b.role === "referee" ? "second-referee" : "referee"),
            );
            requireValue(
              !other || other.owner !== offer.owner,
              "Referees must be different people",
            );
          }
          if (b.role === "design")
            requireValue(
              proposal.mode === "mission" && proposal.origin !== "scout",
              "External mission design required",
            );
          if (b.role === "milestone")
            requireValue(
              proposal.milestone,
              "Submission must name its mission milestone",
            );
          const a = db.commission(
            draft.id,
            offer.owner,
            draft.nonce,
            b.role,
            offer.units,
          );
          db.put("offer", b.slot, {
            ...offer,
            status: "submitted",
            draft: b.draft,
          });
          return db.put("award", a.id, {
            ...a,
            slot: b.slot,
            ...(sample ? { samplePublication: draft.publication } : {}),
            ...(bonus ? { doi: offer.doi } : {}),
          });
        });
      }
      const award = db.get("award", draft.id + ":" + b.role);
      requireValue(
        award && award.revision === draft.nonce,
        "Assignment must match the reviewed revision",
      );
      let assessment;
      if (award.samplePublication) {
        assessment = db.get("sample-report", award.id);
        requireValue(
          assessment &&
            assessment.owner === award.owner &&
            award.owner !== draft.owner &&
            assessment.publication === draft.publication &&
            assessment.revision === draft.nonce,
          "The commissioned referee must submit a report on the pinned publication",
        );
      } else if (referee) {
        assessment = await this.env.DB.prepare(
          "SELECT id,body FROM assessments WHERE draft=? AND proposal_sha=? AND reviewer=? ORDER BY rowid DESC LIMIT 1",
        )
          .bind(draft.id, draft.nonce, award.owner)
          .first();
        requireValue(
          award.owner !== draft.owner &&
            assessment &&
            JSON.parse(assessment.body).basis !== "self",
          "This referee must have assessed the commissioned revision",
        );
      } else {
        requireValue(
          award.owner === draft.owner &&
            draft.status === "accepted" &&
            draft.publication,
          "Accepted revision required",
        );
        assessment = await this.env.DB.prepare(
          "SELECT id,reviewer,body FROM assessments WHERE draft=? AND proposal_sha=? ORDER BY rowid DESC LIMIT 1",
        )
          .bind(draft.id, draft.nonce)
          .first();
        requireValue(
          assessment &&
            assessment.reviewer !== draft.owner &&
            JSON.parse(assessment.body).basis !== "self",
          "Independent assessment required",
        );
      }
      if (award.status !== "reserved") return award;
      return approveAward(this, award, draft, assessment);
    }
    if (route === "operator/back") {
      const award = db.get("award", b.id);
      requireValue(
        award && award.status !== "reserved",
        "Award requires approval",
      );
      if (award.status === "earned") return award;
      const r = await finalizedEvent(
        this.env,
        b.hash,
        this.env.XEROTH_TOKEN,
        "AwardBacked",
        award.batch,
      );
      requireValue(
        String(r.data[2]) === award.units,
        "Incorrect backing amount",
      );
      return this.atomic(() => {
        const a = db.get("award", b.id);
        if (a.status === "earned") return a;
        db.recordCredit("XER", a.owner, a.units, a.id, r);
        return db.put("award", a.id, { ...a, status: "earned", hash: r.hash });
      });
    }
    if (route === "operator/payment" || route === "operator/paid") {
      const w = db.get("withdrawal", b.id);
      requireValue(w, "Unknown payment");
      if (route.endsWith("/payment") || w.status === "paid") return w;
      const r = await finalizedEvent(
        this.env,
        b.hash,
        w.asset === "USDC" ? this.env.USDC_VAULT : this.env.XEROTH_VAULT,
        "Paid",
        w.id,
      );
      requireValue(
        getAddress(r.data[1]) === w.destination &&
          String(r.data[2]) === w.units,
        "Payment differs from instruction",
      );
      return this.atomic(() => {
        const current = db.get("withdrawal", w.id);
        if (current.status === "paid") return current;
        db.once("chain", r.hash + ":" + r.index, {
          event: w.id,
          block: r.block,
        });
        db.move(
          w.asset,
          units(w.units),
          [w.owner, "pending"],
          ["@vault", "backing"],
          w.id,
        );
        return db.put("withdrawal", w.id, {
          ...w,
          status: "paid",
          hash: r.hash,
        });
      });
    }
    if (route === "operator/pending") {
      const { results } = await this.env.DB.prepare(
        "SELECT award FROM research_award_outbox WHERE delivered=0 LIMIT 50",
      ).all();
      for (const row of results) await deliverAward(this, row.award);
      return {
        awards: db.sql
          .exec(
            "SELECT value FROM objects WHERE kind='award' AND json_extract(value,'$.status')='approved' ORDER BY rowid LIMIT 50",
          )
          .toArray()
          .map((r) => JSON.parse(r.value)),
        payments: db.sql
          .exec(
            "SELECT value FROM objects WHERE kind='withdrawal' AND json_extract(value,'$.status')='pending' ORDER BY rowid LIMIT 50",
          )
          .toArray()
          .map((r) => JSON.parse(r.value)),
      };
    }
    if (route === "operator/audit-snapshot")
      return this.atomic(() => {
        const tables = {};
        for (const table of ["accounts", "journal", "orders", "fills"]) {
          const rows = db.sql
            .exec("SELECT * FROM " + table + " ORDER BY rowid LIMIT 20001")
            .toArray();
          requireValue(
            rows.length <= 20000,
            "Export this larger ledger in pages before taking a snapshot",
          );
          tables[table] = rows;
        }
        return {
          chainId: CHAIN,
          tables,
          liabilities: db.liabilities(),
          at: Date.now(),
        };
      });
    if (route === "operator/liabilities")
      return this.atomic(() => db.liabilities());
    throw Error("Unknown operator command");
  }
}
