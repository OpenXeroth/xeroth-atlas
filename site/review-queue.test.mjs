import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { reviewQueue, missionReader } from "./review-queue.mjs";
import { privateFile } from "./attachments.mjs";

test("HTML and API expose only the reader's assessment and omit author metadata", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE drafts(id,owner,nonce,status,proposal,feedback);
    CREATE TABLE desk_accounts(id,credit,role);
    CREATE TABLE assessments(id,draft,proposal_sha,reviewer,body);
    INSERT INTO desk_accounts VALUES('author','Author Name','contributor'),('reviewer','Reviewer','reviewer');
    INSERT INTO assessments VALUES('own','m','n','reviewer','{}'),('other','m','n','second','{"reason":"second opinion"}');
  `);
  const env = { DB: { prepare(q) { const stmt = db.prepare(q); return {
    bind(...args) { return { all: () => ({results: stmt.all(...args)}), first: () => stmt.get(...args) }; }
  }; } }, STAGING: {get: () => ({body: "evidence"})} };
  const reviewer = {id:"reviewer", role:"reviewer"};
  const reader = {id:"machine", role:"mission_reader"};
  const proposal = {mode:"mission",credit:"Author Name",proposed_by:{name:"Author Name"},artifacts:[{sha256:"h"}]};
  const add = (id, owner, status, proposal) => db.prepare("INSERT INTO drafts VALUES(?,?,'n',?,?, 'operator notes')").run(id,owner,status,JSON.stringify(proposal));
  add("m","author","received",proposal);
  add("own","reviewer","received",{mode:"correction"});
  add("closed","author","closed",proposal);
  add("milestone","author","review",{mode:"investigation",milestone:{id:"m1"}});
  for (const desk of [true,false]) {
    const rows = await reviewQueue(env,reviewer,desk);
    assert.deepEqual(rows.map(x => x.id),["m","milestone"]);
    assert.equal(rows[0].assessment.id,"own");
    assert.doesNotMatch(JSON.stringify(rows),/Author Name|second opinion|operator notes/);
  }
  const advisory = await reviewQueue(env, reader);
  assert.deepEqual(advisory.map(x => x.id), ["m","milestone"]);
  assert.doesNotMatch(JSON.stringify(advisory),/Author Name|second opinion|operator notes/);
  assert.equal(advisory[0].assessment,null);
  assert.equal(await (await privateFile(env,reader,"m","h")).text(),"evidence");
  await assert.rejects(privateFile(env,reader,"closed","h"),{status:404});
  const editor = await reviewQueue(env,{id:"editor",role:"editor"});
  assert.equal(editor[0].assessment.id,"other");
  assert.equal(editor[0].owner_credit,"Author Name");
  await assert.rejects(reviewQueue(env,reader,true),{status:403});
});

test("machine credential is read-only even when its legacy account was an editor", () => {
  const account = {id:"machine",role:"editor"};
  const req = (path,method="GET") => new Request("https://atlas.xeroth.ai"+path,{method});
  assert.equal(missionReader(req("/api/v1/desk/queue"),account,"machine").role,"mission_reader");
  for (const path of ["/actions/decide","/actions/assess","/actions/mission-submit","/review-desk","/api/v1/desk/mine"]) {
    assert.equal(missionReader(req(path),account,"machine"),null);
    assert.equal(missionReader(req(path,"POST"),account,"machine"),null);
  }
});
