import { DurableObject } from "cloudflare:workers";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { getAddress, hexlify, getBytes } from "ethers";
import { Store, requireValue } from "./store.mjs";
import { network } from "./chain.mjs";
import { sha } from "../record.mjs";
import { action as deskAction } from "../desk.mjs";
import {
  ownedRows,
  audit,
  fresh,
  validSession,
  newSession,
  ownerCookie,
  setCookie,
  sessionDigest,
  limit,
} from "./owner.mjs";
import { providerRoute, emailIdentity } from "./providers.mjs";
import { accountStatus, available } from "./incidents.mjs";
import {
  walletPair,
  walletMessage,
  verifyWallet,
  saveDestination,
} from "./wallet-pair.mjs";
import { settings } from "./settings.mjs";
import {
  declare,
  eligibility,
  postTask,
  openTasks,
  take,
  withdraw,
  submit,
  approve,
  deliverApproval,
  reject,
  settle,
  statement,
} from "./payments.mjs";
import { refreshSanctions } from "./screening.mjs";

const json = (value, status = 200, headers = {}) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const random = () => crypto.randomUUID();
export class AtlasFinance extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = new Store(ctx.storage.sql);
  }
  atomic(fn) {
    return this.ctx.storage.transactionSync(fn);
  }
  /// Ask for settlement soon. Called inside transactions, so the alarm is set afterwards.
  kick() {
    this.kicked = true;
  }
  async armed() {
    if (!this.kicked) return;
    this.kicked = false;
    const at = await this.ctx.storage.getAlarm();
    if (!at || at > Date.now() + 2000)
      await this.ctx.storage.setAlarm(Date.now() + 1000);
  }
  async alarm() {
    let again = false;
    try {
      again = await settle(this);
      this.db.put("settlement", "error", null);
    } catch (e) {
      this.db.put("settlement", "error", { message: e.message, at: Date.now() });
      again = true;
    }
    if (again) await this.ctx.storage.setAlarm(Date.now() + 20000);
  }
  async refreshScreening() {
    return refreshSanctions(this.env);
  }
  async fetch(req) {
    try {
      return await this.route(req);
    } catch (e) {
      return json({ error: e.message }, 409);
    } finally {
      await this.armed();
    }
  }
  async route(req) {
    const { pathname, origin, hostname } = new URL(req.url);
    const route = pathname.replace(/^\/api\/v1\/finance\//, "");
    const db = this.db,
      now = Date.now(),
      net = network(this.env);
    const b = req.method === "POST" ? await req.json() : {};
    const digest = await sessionDigest(req);
    if (route === "status")
      return json({
        chainId: net.chainId,
        network: net.name,
        token: net.token,
        explorer: net.explorer,
        payer: this.env.PAYER_ADDRESS || null,
        testnet: net.chainId !== 8453,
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
    if (route.startsWith("wallet-pair/"))
      return json(
        await walletPair(this, route.slice(12), req, b, session, digest),
      );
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
    if (route === "tasks") return json(openTasks(db));
    requireValue(owner, "Sign in to your Atlas account");
    const identity = await this.activeAccount(owner);
    if (route === "settings" || route.startsWith("settings/")) {
      requireValue(
        route === "settings" || req.method === "POST",
        "POST required",
      );
      return json(await settings(this, route, b, session, digest, origin));
    }
    if (route === "account")
      return json({
        owner,
        credit: identity.credit,
        network: net.name,
        token: net.token,
        explorer: net.explorer,
        wallet: db.get("wallet", owner),
        declaration: db.get("declaration", owner),
        eligibility: eligibility(this, owner),
        tasks: openTasks(db),
        claims: ownedRows(db, "claim", owner).sort(
          (x, y) => y.created - x.created,
        ),
      });
    if (route === "statement")
      return json({ network: net.name, token: net.token, owner, payments: statement(db, owner) });
    requireValue(req.method === "POST", "POST required");
    if (route === "declaration") return json(await declare(this, owner, b));
    if (route === "claims/take") return json(await take(this, owner, b));
    if (route === "claims/withdraw") return json(withdraw(this, owner, b));
    if (route === "claims/submit") return json(await submit(this, owner, b));
    if (route === "sample-report") {
      const claim = db.get("claim", b.claim);
      const task = claim && db.get("task", claim.task);
      requireValue(
        claim?.owner === owner &&
          task.reviewReason === "sample" &&
          claim.status === "submitted",
        "No commissioned published-paper review",
      );
      const draft = await this.env.DB.prepare(
        "SELECT publication,nonce FROM drafts WHERE id=?",
      )
        .bind(claim.draft)
        .first();
      requireValue(
        draft?.publication &&
          typeof b.report === "string" &&
          b.report.trim().length >= 20 &&
          b.report.length <= 8000,
        "Record the independent review of the pinned publication",
      );
      const report = {
        id: claim.id,
        owner,
        publication: draft.publication,
        revision: draft.nonce,
        report: b.report.trim(),
      };
      const previous = db.get("sample-report", claim.id);
      requireValue(
        !previous || previous.report === report.report,
        "Report already submitted",
      );
      return json(db.put("sample-report", claim.id, report));
    }
    // Binding a payout wallet needs a recent passkey sign-in.
    requireValue(fresh(session), "Sign in with your passkey again");
    if (route === "wallet-challenge") {
      const address = getAddress(b.address);
      const expires = now + 300000;
      const message = walletMessage(
        origin,
        owner,
        address,
        random().replaceAll("-", ""),
        expires,
        net,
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
      await verifyWallet(this.env, c, b.signature);
      return json(
        this.atomic(() => {
          requireValue(
            db.get("wallet-challenge", owner)?.message === c.message &&
              c.expires > Date.now() &&
              validSession(db, db.get("session", digest)) &&
              fresh(session),
            "Challenge consumed",
          );
          db.put("wallet-challenge", owner, null);
          db.put("owner-pair", owner, null);
          return saveDestination(db, owner, c.address);
        }),
      );
    }
    throw Error("Unknown account operation");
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
    if (route === "operator/task") return postTask(this, b);
    if (route === "operator/close-task")
      return this.atomic(() => {
        const t = db.get("task", b.task);
        requireValue(t, "Unknown task");
        return db.put("task", t.id, { ...t, status: "closed" });
      });
    if (route === "operator/claims")
      return db.all(
        "claim",
        "AND json_extract(value,'$.status') IN ('submitted','held')",
      );
    if (route === "operator/approve") return approve(this, b);
    if (route === "operator/reject") return reject(this, b);
    if (route === "operator/screening") {
      requireValue(
        ["clear", "confirmed"].includes(b.decision) &&
          typeof b.note === "string" &&
          b.note.trim().length >= 8,
        "Record the screening decision and its basis",
      );
      return this.atomic(() => {
        const d = db.get("declaration", b.owner);
        requireValue(d, "No declaration");
        audit(db, b.owner, "Screening decision: " + b.decision);
        for (const c of ownedRows(db, "claim", b.owner))
          if (c.status === "held" && b.decision === "clear") {
            db.put("claim", c.id, { ...c, status: "approved", hold: null });
            this.kick();
          }
        return db.put("declaration", b.owner, {
          ...d,
          screening: { ...d.screening, decision: b.decision, note: b.note.trim() },
        });
      });
    }
    if (route === "operator/release-held")
      return this.atomic(() => {
        const c = db.get("claim", b.claim);
        requireValue(c?.status === "held", "Not held");
        this.kick();
        return db.put("claim", c.id, { ...c, status: "approved", hold: null });
      });
    if (route === "operator/settlement") {
      if (b.resume) {
        db.put("settlement", "halt", null);
        this.kick();
      }
      if (b.run) this.kick();
      return {
        halt: db.get("settlement", "halt"),
        current: (({ kind, ids, hash, nonce, sent } = {}) =>
          hash ? { kind, ids, hash, nonce, sent } : null)(
          db.get("settlement", "current") || undefined,
        ),
        awaitingFinality: db
          .all("settlement-mined")
          .map(({ kind, ids, hash, nonce }) => ({ kind, ids, hash, nonce })),
        blocked: db.get("settlement", "blocked"),
        error: db.get("settlement", "error"),
        pendingApprovals: (
          await this.env.DB.prepare(
            "SELECT award FROM research_award_outbox WHERE delivered=0 LIMIT 50",
          ).all()
        ).results.length,
      };
    }
    if (route === "operator/deliver-approvals") {
      const { results } = await this.env.DB.prepare(
        "SELECT award FROM research_award_outbox WHERE delivered=0 LIMIT 50",
      ).all();
      for (const row of results) await deliverApproval(this, row.award);
      return { delivered: results.length };
    }
    if (route === "operator/refresh-screening") return this.refreshScreening();
    throw Error("Unknown operator command");
  }
}
