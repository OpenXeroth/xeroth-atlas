import { getAddress } from "ethers";
import { awardHash, key } from "./chain.mjs";
export function requireValue(test, message) {
  if (!test) throw Error(message);
}
export const units = (x) => {
  requireValue(
    typeof x === "string" && /^[1-9][0-9]{0,29}$/.test(x),
    "Expected positive atomic units",
  );
  return BigInt(x);
};
const payable = (units, price) => (units * price) / 100000000000000n;
const validId = (s) => typeof s === "string" && /^[\w:-]{1,160}$/.test(s);
export class Ledger {
  constructor(sql) {
    this.sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS objects(kind TEXT,id TEXT,value TEXT,PRIMARY KEY(kind,id));
      CREATE TABLE IF NOT EXISTS accounts(owner TEXT,asset TEXT,bucket TEXT,amount TEXT,PRIMARY KEY(owner,asset,bucket));
      CREATE TABLE IF NOT EXISTS journal(seq INTEGER PRIMARY KEY,owner TEXT,asset TEXT,bucket TEXT,delta TEXT,event TEXT);
      CREATE TABLE IF NOT EXISTS orders(seq INTEGER PRIMARY KEY,id TEXT UNIQUE,owner TEXT,price TEXT,quantity TEXT,filled TEXT,expires INTEGER,open INTEGER);
      CREATE TABLE IF NOT EXISTS fills(seq INTEGER PRIMARY KEY,owner TEXT,buyer TEXT,bid TEXT,units TEXT,usdc TEXT,event TEXT,time INTEGER);
      CREATE INDEX IF NOT EXISTS objects_owner ON objects(kind,json_extract(value,'$.owner'));
      CREATE INDEX IF NOT EXISTS objects_status ON objects(kind,json_extract(value,'$.status'));
      CREATE INDEX IF NOT EXISTS journal_owner ON journal(owner,seq);
      CREATE INDEX IF NOT EXISTS order_expiry ON orders(open,expires);
      CREATE INDEX IF NOT EXISTS order_book ON orders(open,length(price) DESC,price DESC,seq);`);
  }
  get(kind, id) {
    const r = this.sql
      .exec("SELECT value FROM objects WHERE kind=? AND id=?", kind, id)
      .toArray()[0];
    return r ? JSON.parse(r.value) : null;
  }
  put(kind, id, obj) {
    this.sql.exec(
      "INSERT INTO objects VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value",
      kind,
      id,
      JSON.stringify(obj),
    );
    return obj;
  }
  once(kind, id, obj) {
    requireValue(!this.get(kind, id), "Already recorded");
    return this.put(kind, id, obj);
  }
  balance(owner, asset, bucket = "available") {
    return BigInt(
      this.sql
        .exec(
          "SELECT amount FROM accounts WHERE owner=? AND asset=? AND bucket=?",
          owner,
          asset,
          bucket,
        )
        .toArray()[0]?.amount || "0",
    );
  }
  move(asset, amount, from, to, event) {
    requireValue(amount > 0n, "Zero transfer");
    for (const [[owner, bucket], delta] of [
      [from, -amount],
      [to, amount],
    ]) {
      const n = this.balance(owner, asset, bucket) + delta;
      requireValue(
        owner === "@vault" || n >= 0n,
        "Insufficient " + asset + " in " + bucket,
      );
      this.sql.exec(
        "INSERT INTO accounts VALUES(?,?,?,?) ON CONFLICT(owner,asset,bucket) DO UPDATE SET amount=excluded.amount",
        owner,
        asset,
        bucket,
        String(n),
      );
      this.sql.exec(
        "INSERT INTO journal(owner,asset,bucket,delta,event) VALUES(?,?,?,?,?)",
        owner,
        asset,
        bucket,
        String(delta),
        event,
      );
    }
  }
  recordCredit(asset, owner, amount, event, receipt) {
    this.once("chain", receipt.hash + ":" + receipt.index, {
      event,
      block: receipt.block,
    });
    this.move(
      asset,
      units(amount),
      ["@vault", "backing"],
      [owner, "available"],
      event,
    );
  }
  reserveOffer(offer, period) {
    const existing = this.get("offer", offer.slot);
    if (existing) {
      requireValue(
        [
          "owner",
          "target",
          "revision",
          "role",
          "units",
          "reviewReason",
          "study",
          "doi",
        ].every((k) => existing[k] === offer[k]),
        "Slot terms differ",
      );
      return existing;
    }
    const core = [361000n, 1064000n, 3524500n, 10564000n, 35207000n].map(
      (n) => n * 100000000n,
    );
    requireValue(
      Number.isInteger(period) && period >= 0 && period < 5,
      "No active release period",
    );
    const booked = Array(5).fill(0n),
      bonuses = Array(5).fill(0n);
    for (const row of this.sql
      .exec("SELECT value FROM objects WHERE kind='offer'")
      .toArray()) {
      const previous = JSON.parse(row.value);
      if (previous.status === "expired") continue;
      const y = previous.period ?? 0;
      booked[y] += BigInt(previous.units);
      if (previous.role === "publication") bonuses[y] += BigInt(previous.units);
    }
    booked[period] += units(offer.units);
    requireValue(
      booked[period] <= core[period] + 1000000n * 100000000n,
      "Year release allowance exhausted",
    );
    const shared = booked.reduce(
      (a, n, y) => a + (n > core[y] ? n - core[y] : 0n),
      0n,
    );
    requireValue(
      shared <= 2669500n * 100000000n,
      "Shared release reserve exhausted",
    );
    if (offer.role === "publication")
      requireValue(
        bonuses[period] + units(offer.units) <= core[period] / 100n,
        "Publication bonus cap reached",
      );
    return this.once("offer", offer.slot, { ...offer, period });
  }
  commission(draft, owner, revision, role, amount) {
    units(amount);
    requireValue(
      validId(draft) &&
        validId(owner) &&
        /^[a-f0-9]{64}$/.test(revision) &&
        [
          "reader",
          "referee",
          "second-referee",
          "design",
          "milestone",
          "publication",
        ].includes(role),
      "Invalid commission",
    );
    const id = draft + ":" + role;
    const award = {
      id,
      owner,
      revision,
      role,
      units: amount,
      status: "reserved",
    };
    return this.once("award", id, { ...award, batch: awardHash(award) });
  }
  expire(now) {
    for (const b of this.sql
      .exec("SELECT * FROM orders WHERE open=1 AND expires<=?", now)
      .toArray())
      this.close(b, "expiry:" + b.id);
  }
  close(b, id) {
    const remainder =
      payable(BigInt(b.quantity), BigInt(b.price)) -
      payable(BigInt(b.filled), BigInt(b.price));
    if (remainder)
      this.move(
        "USDC",
        remainder,
        [b.owner, "reserved"],
        [b.owner, "available"],
        id,
      );
    this.sql.exec("UPDATE orders SET open=0 WHERE id=?", b.id);
  }
  orders() {
    return this.sql
      .exec(
        "SELECT * FROM orders WHERE open=1 ORDER BY length(price) DESC,price DESC,seq",
      )
      .toArray();
  }
  plan(owner, n, now) {
    this.expire(now);
    const legs = [];
    for (const b of this.orders()) {
      if (b.owner === owner) continue;
      const left = BigInt(b.quantity) - BigInt(b.filled),
        qty = n < left ? n : left,
        price = BigInt(b.price);
      const proceeds =
        payable(BigInt(b.filled) + qty, price) -
        payable(BigInt(b.filled), price);
      if (!proceeds) continue;
      legs.push({
        bid: b.id,
        buyer: b.owner,
        prior: b.filled,
        quantity: b.quantity,
        units: String(qty),
        usdc: String(proceeds),
      });
      n -= qty;
      if (n === 0n) break;
    }
    return {
      legs,
      unfilled: String(n),
      net: String(legs.reduce((v, l) => v + BigInt(l.usdc), 0n)),
    };
  }
  command(owner, action, b, id, now = Date.now()) {
    requireValue(validId(id) && validId(owner), "Missing owner or request ID");
    const token = owner + ":" + id,
      body = JSON.stringify([action, b]);
    const old = this.get("response", token);
    if (old) {
      requireValue(old.body === body, "Request ID reused with different terms");
      return old.result;
    }
    const result = this.apply(owner, action, b, token, now);
    this.put("response", token, { body, result });
    return result;
  }
  apply(owner, action, b, id, now) {
    switch (action) {
      case "preferences": {
        requireValue(
          Intl.supportedValuesOf("currency").includes(b.currency),
          "Unknown currency",
        );
        if (b.locale)
          this.put("locale", owner, Intl.getCanonicalLocales(b.locale)[0]);
        return this.put("currency", owner, b.currency);
      }
      case "deposit-intents": {
        const intent = {
          id: key(id),
          owner,
          payer: getAddress(b.payer),
          units: String(units(b.units)),
          expires: now + 86400000,
          status: "open",
        };
        return this.once("deposit", intent.id, intent);
      }
      case "bids": {
        const price = units(b.price),
          qty = units(b.units),
          funds = payable(qty, price);
        requireValue(
          Number.isSafeInteger(b.expires) &&
            b.expires > now &&
            b.expires <= now + 30 * 86400000,
          "Choose an expiry within 30 days",
        );
        this.move("USDC", funds, [owner, "available"], [owner, "reserved"], id);
        this.sql.exec(
          "INSERT INTO orders(id,owner,price,quantity,filled,expires,open) VALUES(?,?,?,?,'0',?,1)",
          id,
          owner,
          b.price,
          b.units,
          b.expires,
        );
        return { bid: id, reserved: String(funds) };
      }
      case "cancel": {
        const bid = this.sql
          .exec(
            "SELECT * FROM orders WHERE id=? AND owner=? AND open=1",
            b.bid,
            owner,
          )
          .toArray()[0];
        requireValue(bid, "No open bid");
        this.close(bid, id);
        return { cancelled: bid.id };
      }
      case "sell-quotes": {
        const n = units(b.units);
        requireValue(n <= this.balance(owner, "XER"), "Insufficient Xeroth");
        const plan = this.plan(owner, n, now);
        requireValue(plan.legs.length, "No funded bid");
        const quote = {
          id,
          owner,
          ...plan,
          units: b.units,
          expires: now + 30000,
        };
        return this.once("quote", id, quote);
      }
      case "fills": {
        const q = this.get("quote", b.quote);
        requireValue(
          q && !q.used && q.owner === owner && q.expires > now,
          "Quote unavailable",
        );
        const p = this.plan(owner, BigInt(q.units), now);
        requireValue(
          JSON.stringify(p.legs) === JSON.stringify(q.legs),
          "Offers changed; request a fresh quote",
        );
        requireValue(
          p.unfilled === "0" || b.partial === true,
          "Explicit partial fill required",
        );
        for (const l of p.legs) {
          this.move(
            "XER",
            BigInt(l.units),
            [owner, "available"],
            [l.buyer, "available"],
            id,
          );
          this.move(
            "USDC",
            BigInt(l.usdc),
            [l.buyer, "reserved"],
            [owner, "available"],
            id,
          );
          const total = BigInt(l.prior) + BigInt(l.units);
          this.sql.exec(
            "UPDATE orders SET filled=?,open=? WHERE id=?",
            String(total),
            Number(total < BigInt(l.quantity)),
            l.bid,
          );
          this.sql.exec(
            "INSERT INTO fills(owner,buyer,bid,units,usdc,event,time) VALUES(?,?,?,?,?,?,?)",
            owner,
            l.buyer,
            l.bid,
            l.units,
            l.usdc,
            id,
            now,
          );
        }
        this.put("quote", q.id, { ...q, used: true });
        return {
          net: q.net,
          unfilled: q.unfilled,
          valuation: this.get("quote-fx", q.id),
          event: id,
        };
      }
      case "withdrawals": {
        const wallet = this.get("wallet", owner);
        requireValue(
          wallet && wallet.available <= now,
          "Verify an available destination",
        );
        requireValue(["XER", "USDC"].includes(b.asset), "Wrong asset");
        const last = this.get("last-withdrawal", owner);
        requireValue(
          !last || now - last >= 7 * 86400000,
          "Weekly sponsored withdrawal already requested",
        );
        this.move(
          b.asset,
          units(b.units),
          [owner, "available"],
          [owner, "pending"],
          id,
        );
        this.put("last-withdrawal", owner, now);
        return this.once("withdrawal", key(id), {
          id: key(id),
          owner,
          asset: b.asset,
          units: b.units,
          destination: wallet.address,
          status: "pending",
        });
      }
      default:
        throw Error("Unknown financial operation");
    }
  }
  liabilities() {
    const totals = { XER: 0n, USDC: 0n };
    for (const row of this.sql
      .exec("SELECT asset,amount FROM accounts WHERE owner != '@vault'")
      .toArray()) {
      const amount = BigInt(row.amount);
      requireValue(amount >= 0n && row.asset in totals, "Invalid user balance");
      totals[row.asset] += amount;
    }
    for (const asset of Object.keys(totals))
      requireValue(
        totals[asset] === -this.balance("@vault", asset, "backing"),
        "Ledger liability mismatch for " + asset,
      );
    return { XER: String(totals.XER), USDC: String(totals.USDC) };
  }
  account(owner) {
    return {
      owner,
      currency: this.get("currency", owner),
      wallet: this.get("wallet", owner),
      balances: Object.fromEntries(
        ["XER", "USDC"].map((asset) => [
          asset,
          Object.fromEntries(
            ["available", "reserved", "pending"].map((b) => [
              b,
              String(this.balance(owner, asset, b)),
            ]),
          ),
        ]),
      ),
      journal: this.sql
        .exec(
          "SELECT * FROM journal WHERE owner=? ORDER BY seq DESC LIMIT 100",
          owner,
        )
        .toArray(),
    };
  }
}
