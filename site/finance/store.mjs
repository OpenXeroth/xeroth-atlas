// Private account and payment records held in the Atlas finance Durable Object.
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
export class Store {
  constructor(sql) {
    this.sql = sql;
    // The custodial ledger, order book and sale records were removed with direct payment.
    sql.exec(`DROP TABLE IF EXISTS accounts;
      DROP TABLE IF EXISTS journal;
      DROP TABLE IF EXISTS orders;
      DROP TABLE IF EXISTS fills;
      CREATE TABLE IF NOT EXISTS objects(kind TEXT,id TEXT,value TEXT,PRIMARY KEY(kind,id));
      CREATE INDEX IF NOT EXISTS objects_owner ON objects(kind,json_extract(value,'$.owner'));
      CREATE INDEX IF NOT EXISTS objects_status ON objects(kind,json_extract(value,'$.status'));`);
    for (const kind of [
      "award",
      "offer",
      "deposit",
      "withdrawal",
      "quote",
      "quote-fx",
      "response",
      "chain",
      "last-withdrawal",
      "currency",
      "locale",
      "recovery-hold",
      "publication-slot",
    ])
      sql.exec("DELETE FROM objects WHERE kind=?", kind);
  }
  get(kind, id) {
    const r = this.sql
      .exec("SELECT value FROM objects WHERE kind=? AND id=?", kind, id)
      .toArray()[0];
    return r ? JSON.parse(r.value) : null;
  }
  put(kind, id, obj) {
    if (obj === null) {
      this.sql.exec("DELETE FROM objects WHERE kind=? AND id=?", kind, id);
      return null;
    }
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
  all(kind, where = "", ...args) {
    return this.sql
      .exec(
        "SELECT id,value FROM objects WHERE kind=? " + where + " ORDER BY rowid",
        kind,
        ...args,
      )
      .toArray()
      .map((r) => JSON.parse(r.value));
  }
}
