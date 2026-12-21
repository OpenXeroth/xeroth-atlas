import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPair, SignJWT } from "jose";
import { sha } from "./record.mjs";
import { integrityResponse, writerIntegrity } from "./writer-integrity.mjs";

test("writer fingerprint covers private changes without returning rows and rejects broken checkpoint history", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE publications(seq INTEGER PRIMARY KEY,id TEXT,payload TEXT,archived INTEGER);
    CREATE TABLE drafts(body TEXT,publication INTEGER REFERENCES publications(seq));
    INSERT INTO drafts VALUES ('private fixture',NULL)`);
  const sql = {exec(query) {
    const s = db.prepare(query);
    return {next: () => s.iterate().next(), toArray: () => s.all(),
      raw() { s.setReturnArrays(true); return s.iterate(); }, [Symbol.iterator]: () => s.iterate()};
  }};
  const put = async (parent, saved) => {
    const payload = JSON.stringify({parent}), id = await sha(payload);
    db.prepare("INSERT INTO publications VALUES(NULL,?,?,?)").run(id,payload,saved);
    return id;
  };
  assert.throws(() => writerIntegrity(sql));
  const first = await put(null, 1), second = await put(first, 0);
  const receipt = writerIntegrity(sql);
  assert.deepEqual(receipt, {publication:{seq:2,id:second}, archived:{seq:1,id:first}, sha256:receipt.sha256});
  assert.match(receipt.sha256, /^[a-f0-9]{64}$/);
  db.exec("UPDATE drafts SET body='changed'");
  assert.notEqual(writerIntegrity(sql).sha256, receipt.sha256);
  db.exec("UPDATE drafts SET body='private fixture'");
  assert.deepEqual(writerIntegrity(sql), receipt);
  db.exec("PRAGMA foreign_keys=OFF; UPDATE drafts SET publication=99");
  assert.throws(() => writerIntegrity(sql));
  db.exec("UPDATE drafts SET publication=NULL; UPDATE publications SET payload='{}' WHERE seq=1");
  assert.throws(() => writerIntegrity(sql));
  db.close();
});

test("only a dedicated Google identity and audience can request a writer check", async () => {
  const {privateKey,publicKey} = await generateKeyPair("RS256");
  const origin = "https://test.example", path = origin + "/internal/integrity";
  let reads = 0;
  const env = {NATIVE_ORIGIN:origin, NATIVE_STATE:"active", INTEGRITY_GOOGLE_SUB:"reader",
    PRIVATE_RECOVERY_GOOGLE_SUB:"backup", NATIVE_WRITER:{getByName:() => ({integrity() {reads++; return {ok:true};}})}};
  const token = (sub, aud) => new SignJWT({}).setProtectedHeader({alg:"RS256"})
    .setSubject(sub).setAudience(aud).setIssuer("https://accounts.google.com").setExpirationTime("1m").sign(privateKey);
  const call = (access, options={}, target=path, overrides={}) =>
    integrityResponse(new Request(target,{headers:{authorization:"Bearer "+access},...options}),{...env,...overrides},publicKey);
  const valid = await token("reader",path);
  for (const refused of [() => call("invalid"), () => call(valid,{method:"POST"}), () => call(valid,{},path+"?query=1"),
      () => call(valid,{},path,{NATIVE_STATE:"frozen"}), () => call(valid,{},path,{INTEGRITY_GOOGLE_SUB:undefined}),
      () => call(valid,{},path,{PRIVATE_RECOVERY_GOOGLE_SUB:"reader"}),
      async () => call(await token("backup",path)), async () => call(await token("reader",origin+"/internal/recovery"))])
    await assert.rejects(refused, {status:403});
  assert.equal(reads,0);
  const result = await call(valid);
  assert.equal(result.headers.get("cache-control"),"private,no-store");
  assert.deepEqual(await result.json(),{ok:true});
  assert.equal(reads,1);
});
