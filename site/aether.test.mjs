import { appointField, prepareCertificates } from "./contribution-certificates.mjs";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { action } from "./desk.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { corpus, aetherRecord, filePart, replacementClaim, syncCorpus } from "./aether.mjs";
import { paperPage } from "./public.mjs";
import { publicSources, recordPins, sourceNotices } from "./missions.mjs";
import { sha } from "./record.mjs";
import { showRecord } from "./views.mjs";

async function fixture(sourceProject, replacements=[], files=null, listed=true) {
  const objects = new Map();
  const env = {
    PROOF_FEED_KEY: "test",
    ARCHIVE: {
      head: async (k) => objects.get(k),
      get: async (k) => {
        const o = objects.get(k);
        return (
          o && {
            ...o,
            body: new Response(o.bytes).body,
            json: () => new Response(o.bytes).json(),
            arrayBuffer: () => new Response(o.bytes).arrayBuffer(),
          }
        );
      },
      put: async (k, bytes, opts) => {
        const old = objects.get(k);
        if (old && opts.onlyIf.etagDoesNotMatch === "*") return null;
        if (opts.onlyIf.etagMatches && old?.etag !== opts.onlyIf.etagMatches)
          return null;
        const o = {
          bytes,
          etag: await sha(bytes),
          customMetadata: opts.customMetadata,
        };
        objects.set(k, o);
        return o;
      },
    },
  };
  async function put(path, b, base = "") {
    return syncCorpus(
      new Request("https://atlas.test/internal/aether/" + path, {
        method: "PUT",
        headers: { authorization: "Bearer test", "x-atlas-base": base },
        body: b,
      }),
      env,
      path,
      async () => {},
    );
  }
  const keys = [];
  async function pack(data) {
    const bytes = gzipSync(JSON.stringify(data));
    const hash = await sha(bytes);
    keys.push(hash);
    await put("objects/" + hash, bytes);
    return hash;
  }
  const key = "claims/c003",
    suffix = (await sha(key)).slice(0, 8);
  const row = {
    key,
    suffix,
    path: "aether2/records/1234.56789/claims/c003.txt",
    kind: "claim",
    blob: "b".repeat(40),
    ...(sourceProject ? { source_project: sourceProject } : {}),
    title: "Equal intensity",
    fields: {
      withdrawal: "superseded by claims/c004",
      statement: "Mean intensity is insufficient.",
    },
  };
  const rows=[row];
  for(const [key,withdrawal] of replacements)
    rows.push({...row,key,suffix:(await sha(key)).slice(0,8),fields:{withdrawal}});
  const texts=files && await pack(Object.fromEntries(Object.entries(files).map(([key,f])=>[key,f.text])));
  for(const [key,{text,...file}] of Object.entries(files || {}))
    rows.push({key,suffix:(await sha(key)).slice(0,8),path:"aether2/records/1234.56789/"+key,kind:"paper artifact",blob:"b".repeat(40),
      title:key,fields:{},file:{...file,license:"Apache-2.0",sha256:await sha(text),object:texts}});
  if(files)rows.push({key:"tex/main.tex",suffix:(await sha("tex/main.tex")).slice(0,8),path:"aether2/records/1234.56789/tex/main.tex",
    kind:"paper artifact",blob:"b".repeat(40),title:"tex/main.tex",fields:{},withheld:"It comes from the paper's own source."});
  rows.sort((a,b)=>a.suffix<b.suffix?-1:1);
  const group = {
    slug: "1234.56789",
    identity: (await sha("1234.56789")).slice(0, 24),
    title: "Optics",
    family: "Papers",
    counts: { claim: 1 },
    count: 1,
    withdrawn: 1,
    parts: [[rows.map(r=>r.suffix).sort().at(-1), await pack(rows), rows.length]],
    ...(texts && listed ? {files:[texts]} : {}),
  };
  const index = {
    [(await sha("intensity")).slice(0, 2)]: await pack({ intensity: [0] }),
  };
  const manifest = {
    version: 1,
    groups: [group],
    commit: "a".repeat(40),
    archive: "c".repeat(40),
    exporter: "d".repeat(64),
    counts: { claims_files: 1, results_files: 1 },
    index,
  };
  const snapshot = await pack(manifest);
  const head = JSON.stringify({
    snapshot,
    exporter: manifest.exporter,
    commit: manifest.commit,
    objects: keys,
  });
  await put("head", head);
  // A later collection in which the paper's records are changed, or in which the paper is missing.
  const publish = async (change) => {
    keys.length = 0;
    const next = structuredClone(manifest);
    await change(next, structuredClone(rows), pack);
    next.index = { [Object.keys(index)[0]]: await pack({ intensity: next.groups.length ? [0] : [] }) };
    const after = await pack(next);
    await put("head", JSON.stringify({ snapshot: after, exporter: next.exporter, commit: next.commit, objects: keys }), published.at(-1));
    published.push(after);
    return after;
  };
  const published = [snapshot];
  return { env, snapshot, put, head, publish, part: group.parts[0][1], suffix };
}
test("word search, paper record, native citation and historical snapshot agree", async () => {
  const { env, snapshot } = await fixture();
  const search = await corpus(env, new URLSearchParams({ q: "intensity" }));
  assert.equal(search.total, 1);
  const page = await corpus(
    env,
    new URLSearchParams({ kind: "claim", state: "withdrawn" }),
    "1234.56789",
  );
  const row = page.results[0];
  const result = await corpus(
    env,
    new URLSearchParams({ record: row.key, snapshot }),
    "1234.56789",
  );
  assert.match(result.record.fields.statement, /insufficient/);
  const imported = await aetherRecord(env, row.id, null, snapshot);
  assert.equal(imported.status.review, "superseded");
  const html = await (await paperPage(env,"1234.56789",new URLSearchParams({record:row.key}))).text();
  assert.ok(html.includes("/contribute?task_type=18&amp;record=" + encodeURIComponent(row.id) +
    "&amp;revision=" + imported.record.revision));
  assert.ok(html.includes("claims%2Fc003&amp;snapshot=" + snapshot));
  assert.equal(
    (await aetherRecord(env, row.id, imported.record.revision)).record.revision,
    imported.record.revision,
  );
  assert.equal(await aetherRecord(env, row.id, "d".repeat(64)), null);
});
test("stale refresh and incorrect content address cannot change the public head", async () => {
  const { env, put, head, snapshot } = await fixture();
  await assert.rejects(put("head", head), /changed during refresh/);
  await assert.rejects(put("objects/" + snapshot, "different"), /digest/);
  assert.equal((await corpus(env, new URLSearchParams())).snapshot, snapshot);
});
test("new research belongs to Atlas and historical records keep their original attribution", async () => {
  for (const [project, origin, author] of [
    [undefined, "migrated_aether", "Aether"],
    ["atlas", "native_atlas", "Xeroth Atlas research"],
  ]) {
    const { env, snapshot } = await fixture(project);
    const { record: row } = await corpus(
      env,
      new URLSearchParams({ record: "claims/c003", snapshot }),
      "1234.56789",
    );
    const { record, status } = await aetherRecord(env, row.id, null, snapshot);
    assert.equal(record.content.authors[0].name, author);
    assert.equal(record.content.provenance.origin, origin);
    assert.equal(status.review, "superseded");
  }
});

test("review publishes work on a migrated record and on a new source with portable revision pins", async () => {
  const { env, publish, part, suffix, snapshot } = await fixture(),
    db = new DatabaseSync(":memory:");
  for (const name of ["public", "desk", "library"])
    db.exec(
      readFileSync(
        new URL("../migrations/" + name + ".sql", import.meta.url),
        "utf8",
      ),
    );
  env.SOFTWARE_COMMIT = "a".repeat(40);
  env.DB = {
    prepare(query) {
      return {
        bind(...values) {
          const statement = db.prepare(query);
          return {
            first: () => statement.get(...values),
            all: () => ({ results: statement.all(...values) }),
            run: () => ({results:statement.all(...values),meta:{changes:db.prepare("SELECT changes() AS n").get().n}}),
          };
        },
      };
    },
    batch(statements) {
      db.exec("BEGIN");
      try {
        const r = statements.map((s) => s.run());
        db.exec("COMMIT");
        return r;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const waits = [];
  const act = async (path, d, key = "") =>
    (
      await action(
        new Request("https://atlas.test/actions/" + path, {
          headers: { Authorization: "Bearer " + key },
        }),
        env,
        path,
        d,
        { waitUntil: (p) => waits.push(p) },
      )
    ).data;
  try {
    env.STAGING=env.ARCHIVE;
    const writer = (await act("register", { credit: "Fixture contributor" }))
      .personal_key;
    const reviewer = (await act("register", { credit: "Fixture reviewer" }))
      .personal_key;
    db.prepare("UPDATE desk_accounts SET role='editor' WHERE key_hash=?").run(
      await sha(reviewer),
    );
    env.PREVIEW_KEY = "private fixture";
    env.STRIPE_IDENTITY_MODE = "test";
    await prepareCertificates(env);
    const independent = [];
    for(const credit of ["Referee A","Referee B"]) {
      const {personal_key:key} = await act("register",{credit});
      const digest = await sha(key);
      db.prepare("UPDATE desk_accounts SET role='reviewer' WHERE key_hash=?").run(digest);
      const {id} = db.prepare("SELECT id FROM desk_accounts WHERE key_hash=?").get(digest);
      db.prepare("INSERT INTO referee_identity(account,mode,attempt,verified_at) VALUES (?,'test',?,'2020')").run(id,id);
      independent.push({id,key});
    }
    const page = await corpus(env, new URLSearchParams(), "1234.56789");
    const existing = (await aetherRecord(env, page.results[0].id)).record;
    for (const target of [
      { target: existing.id, revision: existing.revision, field: "Physics" },
      { target: "new", field: "Optics" },
    ]) {
      const d = {
        ...target,
        ...(target.target==="new" ? {numeric_method:"fisher-exact/v1",numeric_counts:"3 1\n1 3",
          numeric_rule:"greater",numeric_reported:"0.243",numeric_expected:"compatible"} : {}),
        title: "Finite gain calculation",
        finding: "The two gains differ.",
        method: "Compare the two column means.",
        limits: "Two pixels.",
        next: "Check the unequal gain case.",
        assistance: "Local integration fixture.",
        evidence: "https://example.org/fixture",
        locator: "Equation 2, revision 1",
      };
      const preview = await act("preview", d, writer);
      const draft = await act(
        "submit",
        { ...d, preview: preview.preview, attest: "yes" },
        writer,
      );
      // While reviewers read the work, Atlas begins to set the record out differently.
      if (target.target !== "new")
        await publish(async (m, rows, pack) => {
          rows[0].title = "Equal intensity, set out anew";
          m.groups[0].parts = [[suffix, await pack(rows), 1]];
          m.groups[0].earlier = await pack({ [suffix]: [[part, snapshot, true]] });
          m.former = [];
        });
      await act(
        "assess",
        {
          draft: draft.id,
          reason: "The arithmetic agrees.",
          inspected: d.locator,
        },
        reviewer,
      );
      const accept = {draft:draft.id,decision:"accepted",proposal_sha:preview.preview,reason:"Accept for two pixels."};
      await assert.rejects(act("decide",accept,reviewer),{status:409});
      for (const referee of independent)
        await appointField(env,{reviewer:referee.id,field:d.field || existing.content.field,standing:"Fixture appointment"});
      for (const referee of independent)
        await act("assess",{draft:draft.id,proposal_sha:preview.preview,verdict:"accept",basis:"independent_person",
          independence:"yes",disclosure:"Independent test account",reason:"The arithmetic agrees.",inspected:d.locator},referee.key);
      const decision = await act(
        "decide",
        {
          draft: draft.id,
          decision: "accepted",
          proposal_sha: preview.preview,
          reason: "Accept for two pixels.",
        },
        reviewer,
      );
      await Promise.all(waits);
      const manifest = await (
        await env.ARCHIVE.get(
          "releases/" + decision.publication + "/manifest.json",
        )
      ).json();
      assert.ok(manifest);
      const stored = db.prepare("SELECT r.status FROM revisions r JOIN heads USING(id,revision) WHERE r.id=?").get(decision.record.id);
      assert.equal(JSON.parse(stored.status).review, "editorially_reviewed");
      assert.equal(manifest.acceptances.length,1);
      const accepted=await (await env.ARCHIVE.get(manifest.acceptances[0].path)).json();
      assert.equal(new Set(accepted.referee_commitments).size,2);
      if(target.target==="new"){
        assert.match(accepted.numerical_receipt,/^[a-f0-9]{64}$/);
        const h=accepted.numerical_receipt;
        const result=await (await env.ARCHIVE.get("objects/sha256/"+h.slice(0,2)+"/"+h)).json();
        assert.deepEqual(result.output.p_exact,{numerator:"17",denominator:"70"});
      }
      const pinned = preview.public_fields.target;
      assert.equal(
        db
          .prepare("SELECT consumed FROM relations WHERE id=? AND target=?")
          .get(decision.record.id, pinned.id).consumed,
        pinned.revision,
      );
      const archive = await env.ARCHIVE.get(
        "records/" +
          encodeURIComponent(pinned.id) +
          "/" +
          pinned.revision +
          ".json",
      );
      assert.equal((await archive.json()).revision, pinned.revision);
    }
    // Once the record itself has changed, a mission that names it takes it as it stands now.
    assert.deepEqual(await recordPins(env, existing.id, "related record"), [{ id: existing.id, revision: existing.revision }]);
    await publish(async (m, rows, pack) => {
      rows[0].blob = "e".repeat(40);
      m.groups[0].parts = [[suffix, await pack(rows), 1]];
      m.groups[0].earlier = await pack({ [suffix]: [[part, snapshot]] });
      m.former = [];
    });
    const [now] = await recordPins(env, existing.id, "related record");
    assert.notEqual(now.revision, existing.revision);
    assert.equal(now.revision, (await aetherRecord(env, existing.id)).record.revision);
  } finally {
    db.close();
  }
});

test("a restored corpus opens from its pointer bytes without R2 custom metadata", async () => {
  const { env, snapshot } = await fixture();
  const original = env.ARCHIVE.head;
  env.ARCHIVE.head = async (key) => ((await original(key)) ? {} : null);
  assert.equal((await corpus(env, new URLSearchParams())).snapshot, snapshot);
});

test("a mission's private repository source link opens the public Atlas record at the cited version", async () => {
  const { env, snapshot } = await fixture();
  const page = await corpus(env, new URLSearchParams({ kind: "claim", state: "withdrawn" }), "1234.56789");
  const imported = (await aetherRecord(env, page.results[0].id, null, snapshot)).record;
  const blob = imported.content.sources[0];
  assert.match(blob.url, /^https:\/\/api\.github\.com\//);
  const mission = (relations) => ({ id: "urn:xeroth-atlas:question:11111111-2222-4333-8444-555555555555", revision: "b".repeat(64),
    content: { sources: [{ ...blob }, { url: "https://arxiv.org/abs/1904.10695v1", locator: "Sec. 1", version: "v1" }],
      relations } });
  const linked = await publicSources(env, mission([{ id: imported.id, revision: imported.revision, role: "start", type: "explores" }]));
  assert.equal(linked[0].url, "https://atlas.xeroth.ai/records/" + encodeURIComponent(imported.id) + "/revisions/" + imported.revision);
  assert.equal(linked[1].url, "https://arxiv.org/abs/1904.10695v1");
  const unrelated = await publicSources(env, mission([]));
  assert.match(unrelated[0].url, /^https:\/\/atlas\.xeroth\.ai\/records\/urn%3Axeroth-atlas%3Aquestion%3A.*\/revisions\/b{64}$/);
});

test("mission source resolution reads cited public revisions together without consulting newer heads", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,kind,body)");
  const source = {url:"https://api.github.com/repos/example/archive/git/blobs/abc"};
  const refs = ["first","second"].map(key => ({id:"urn:xeroth-atlas:source:"+key, revision:"v1"}));
  const add = db.prepare("INSERT INTO revisions VALUES(?,?,'source',?)");
  const body = sources => JSON.stringify({content:{sources}});
  add.run(refs[0].id,"v1",body([source]));
  add.run(refs[1].id,"v1",body([]));
  add.run(refs[1].id,"v2",body([source]));
  let reads = 0;
  const env = {DB:{prepare(sql) {
    reads++;
    return {bind:(...args)=>({all:()=>({results:db.prepare(sql).all(...args)})})};
  }}};
  const [cited] = await publicSources(env, {content:{sources:[source],relations:refs}});
  assert.equal(reads,1);
  assert.equal(cited.url,"https://atlas.xeroth.ai/records/"+encodeURIComponent(refs[0].id)+"/revisions/v1");
  db.close();
});

test("a replacement link follows the same paper to a current claim and stops on cycles",async()=>{
  for(const cycle of [false,true]){
    const {env,snapshot}=await fixture(null,[["claims/c004","superseded by 1234.56789/claims/c005"],
      ["claims/c005",cycle?"superseded by claims/c003":null]]);
    const {record}=await corpus(env,new URLSearchParams({record:"claims/c003",snapshot}),"1234.56789");
    const link=await replacementClaim(env,record.id,snapshot);
    if(cycle)assert.equal(link,null);
    else assert.equal(link,"/collections/1234.56789?record=claims%2Fc005&snapshot="+snapshot);
  }
});

test("an exact link opens a record as it stood, after the record and its paper have changed",async()=>{
  const {env,snapshot,publish,part,suffix}=await fixture();
  const {record}=await corpus(env,new URLSearchParams({record:"claims/c003",snapshot}),"1234.56789"),id=record.id;
  const before=(await aetherRecord(env,id)).record.revision,href="https://atlas.xeroth.ai/records/"+id+"/revisions/"+before;
  const reworded=async(m,rows,pack)=>{
    Object.assign(rows[0].fields,{statement:"Mean intensity is not enough."});delete rows[0].fields.withdrawal;
    m.groups[0].parts=[[suffix,await pack(rows),1]];m.groups[0].earlier=await pack({[suffix]:[[part,snapshot]]});m.former=[];
  };
  const second=await publish(reworded),now=await aetherRecord(env,id),was=await aetherRecord(env,id,before);
  assert.notEqual(now.record.revision,before);
  assert.deepEqual([was.record.revision,was.corpus_snapshot,was.status.review,was.changed_since],[before,snapshot,"superseded",{revision:now.record.revision,url:"/papers/1234.56789?record=claims%2Fc003"}]);
  assert.match(was.record.content.body,/insufficient/);
  assert.equal(now.changed_since,undefined);
  assert.equal((await aetherRecord(env,id,now.record.revision)).changed_since,undefined);
  assert.equal(await aetherRecord(env,id,"0".repeat(64)),null);
  assert.match(showRecord(was),/Atlas has changed this record since\.<\/strong> <a href="?\/papers\/1234\.56789\?record=claims%2Fc003"?>Read it as it stands now/);
  assert.equal((await corpus(env,new URLSearchParams(),"1234.56789")).group.earlier,undefined,"the notes are not part of the paper's description");
  // A text that names the earlier revision is told of the change, and that the record stands today.
  env.DB={prepare:()=>({bind:()=>({all:()=>({results:[]})})})};
  assert.deepEqual(await sourceNotices(env,{opportunity:{known_results:[href]}}),["Newer catalogue revision for "+href]);
  // The paper is read again from the start, and for a time no collection lists it.
  await publish(async(m,rows,pack)=>{m.former=[{identity:m.groups[0].identity,slug:"1234.56789",family:"Papers",earlier:await pack({[suffix]:[[part,snapshot]]})}];m.groups=[{...m.groups[0],slug:"9999.00001",identity:"f".repeat(24),parts:[[suffix,await pack(rows),1]]}];});
  assert.equal(await aetherRecord(env,id),null);
  const gone=await aetherRecord(env,id,before);
  assert.deepEqual([gone.record.revision,gone.changed_since],[before,{revision:null,url:null}]);
  assert.match(showRecord(gone),/It is not in the collection now\./);
  // The link opens, but the record is no evidence today: a reader and a referee are told, and new work can't rest on it.
  assert.deepEqual(await sourceNotices(env,{opportunity:{known_results:[href]}}),["No longer in the collections of Atlas: "+href+". The link opens the record as it last stood."]);
  await assert.rejects(sourceNotices(env,{related:[{id,revision:before}]},true),{status:422,message:/^No longer in the collections of Atlas: /});
  assert.notEqual(second,snapshot);
});

test("a record keeps its revision while Atlas only sets it out differently",async()=>{
  const {env,snapshot,publish,part,suffix}=await fixture();
  const {record}=await corpus(env,new URLSearchParams({record:"claims/c003",snapshot}),"1234.56789"),id=record.id;
  const first=(await aetherRecord(env,id)).record,anew=rows=>{rows[0].title="Mean intensity";rows[0].fields={...rows[0].fields,statement:"Mean intensity",comment:"is insufficient."};return rows;};
  assert.equal(first.revision,"dd9b27c20b61cf76f74656a1146d68a6ac6d9750be73016757d4a2440a7ed4f8","with another value here every exact link to a record of a paper would close");
  let shown;
  const second=await publish(async(m,rows,pack)=>{m.groups[0].parts=[[suffix,shown=await pack(anew(rows)),1]];});
  const other=(await aetherRecord(env,id)).record.revision;
  assert.notEqual(other,first.revision,"nothing yet says that this is the same record");
  const third=await publish(async(m,rows,pack)=>{m.groups[0].parts=[[suffix,await pack(anew(rows)),1]];m.groups[0].earlier=await pack({[suffix]:[[part,snapshot,true]]});m.former=[];});
  const now=await aetherRecord(env,id);
  assert.deepEqual([now.record,now.corpus_snapshot,now.status.review,now.same_as,now.changed_since],[first,third,"superseded",undefined,undefined]);
  assert.match(now.corpus_url,new RegExp("record=claims%2Fc003&snapshot="+third));
  // The revision keeps its bytes. A reader sees the claim and the reader's remark apart, as Atlas sets them out today.
  assert.match(now.record.content.body,/statement: Mean intensity is insufficient\./);
  assert.deepEqual([now.today.title,/statement: Mean intensity\n\n/.test(now.today.body),/comment: is insufficient\./.test(now.today.body)],["Mean intensity",true,true]);
  assert.match(showRecord(now),/<h1[^>]*>Mean intensity<\/h1>[^]*This is how Atlas sets the record out today\./);
  assert.ok((await (await paperPage(env,"1234.56789",new URLSearchParams({record:"claims/c003"}))).text()).includes("&amp;revision="+first.revision),"a report names that revision");
  // The form that was published in between stays open and says which revision stands for the same record.
  const between=await aetherRecord(env,id,other);
  assert.deepEqual([between.record.revision,between.record.content.title,between.same_as,between.changed_since],[other,"Mean intensity",first.revision,undefined]);
  assert.doesNotMatch(showRecord(between),/changed this record since/);
  env.DB={prepare:()=>({bind:()=>({all:()=>({results:[]})})})};
  for(const revision of [first.revision,other])
    assert.deepEqual((await sourceNotices(env,{opportunity:{known_results:["https://atlas.xeroth.ai/records/"+id+"/revisions/"+revision]}})).map(n=>n.slice(0,18)),["Superseded source:"]);
  // A new file is a new revision, and both earlier ones have changed since.
  await publish(async(m,rows,pack)=>{anew(rows)[0].blob="e".repeat(40);m.groups[0].parts=[[suffix,await pack(rows),1]];m.groups[0].earlier=await pack({[suffix]:[[shown,second],[part,snapshot]]});m.former=[];});
  const last=(await aetherRecord(env,id)).record.revision;
  assert.ok(![first.revision,other].includes(last));
  for(const revision of [first.revision,other])assert.equal((await aetherRecord(env,id,revision)).changed_since.revision,last);
});

test("a reported error and a table are Atlas's own records, with a source that opens and a version of their own",async()=>{
  const {env,snapshot,publish,suffix}=await fixture();
  const {record:valid}=createRequire(import.meta.url)("./.generated/validators.cjs"),{record}=await corpus(env,new URLSearchParams({record:"claims/c003",snapshot}),"1234.56789");
  let part;
  const report=(fields,note)=>publish(async(m,rows,pack)=>{
    m.groups[0].parts=[[suffix,part=await pack([{key:"claims/c003",suffix,kind:"error",title:"The bound fails.",fields}]),1]];
    if(note){m.groups[0].earlier=await pack({[suffix]:[note]});m.former=[];}
  });
  const versions=[];
  for(const truth of ["It is false.","It is false.","It holds for n > 1."]){
    await report({headline:"The bound fails.",truth});
    const {record:made}=await aetherRecord(env,record.id),[source]=made.content.sources;
    assert.ok(valid(made),JSON.stringify(valid.errors));
    assert.deepEqual([source.url,source.version,made.content.authors[0].name],["https://atlas.xeroth.ai/papers/1234.56789?record=claims%2Fc003",made.content.version,"Xeroth Atlas research"]);
    versions.push(source.version);
  }
  assert.equal(versions[0],versions[1]);
  assert.notEqual(versions[1],versions[2],"a corrected report has another version");
  // Until 26 December 2026 such a record had another form, with this revision. A link to that form opens it, also after a correction.
  const old="b1bd3d24cdedc56f3e31d095235953dbe8f9c2fb19240264dd63b068e017a8be",changed={revision:(await aetherRecord(env,record.id)).record.revision,url:"/papers/1234.56789?record=claims%2Fc003"};
  const wrong=await report({headline:"The bound fails.",truth:"It is false."}),same=await aetherRecord(env,record.id,old);
  assert.deepEqual([same.record.revision,same.same_as,same.changed_since],[old,(await aetherRecord(env,record.id)).record.revision,undefined]);
  await report({headline:"The bound fails.",truth:"It holds for n > 1."},[part,wrong]);
  const was=await aetherRecord(env,record.id,old);
  assert.deepEqual([was.record.revision,was.same_as,was.changed_since],[old,undefined,changed]);
  assert.match(was.record.content.body,/It is false\./);
  await report({headline:"The bound fails.",paper_says:"r <= B",checks:[{kind:"two_ai_sessions",detail:"Both found the gap."}],corrections:[{date:"2026-12-25",why:"The page did not say who had seen it.\n\nIt does now."}]});
  const now=await aetherRecord(env,record.id),html=showRecord(now);
  assert.match(now.record.content.body,/checks: two AI readings: Both found the gap\.\n\ncorrections: 2026-12-25: The page did not say who had seen it\./);
  assert.match(html,/Papers · Reported error<\/div>[^]*<dt>What the paper says<\/dt><dd>r &lt;= B<\/dd>[^]*<dt>Corrections to this report<\/dt><dd>2026-12-25: The page did not say who had seen it\.<br>It does now\.<\/dd>/);
});

test("a collection is refused when the notes on earlier states are not in it",async()=>{
  const {publish,part,snapshot,suffix}=await fixture();
  await assert.rejects(publish(async m=>{m.groups[0].earlier="e".repeat(64);m.former=[];}),/Corpus inventory mismatch/);
  assert.ok(await publish(async(m,rows,pack)=>{m.groups[0].parts=[[suffix,await pack(rows),1]];m.groups[0].earlier=await pack({[suffix]:[[part,snapshot]]});m.former=[];}));
});

test("a source that a text names is judged by what Atlas says of it today",async()=>{
  const {env,snapshot}=await fixture();
  const {record}=await corpus(env,new URLSearchParams({record:"claims/c003",snapshot}),"1234.56789");
  const {id,revision}=(await aetherRecord(env,record.id,null,snapshot)).record;
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,status)");
  env.DB={prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)})})})};
  for(const pin of [revision,"0".repeat(64)]){
    db.prepare("INSERT INTO revisions VALUES(?,?,?)").run(id,pin,JSON.stringify({review:"superseded"}));
    const url="https://atlas.xeroth.ai/records/"+id+"/revisions/"+pin;
    const [notice]=await sourceNotices(env,{opportunity:{known_results:[url]}});
    assert.ok(notice.includes(url));
    assert.ok(notice.includes("superseded by claims/c004"));
  }
  db.close();
});

test("withdrawn support is caught even without a URL and historical criticism stays possible",async()=>{
  const {env,snapshot}=await fixture();
  const {record}=await corpus(env,new URLSearchParams({record:"claims/c003",snapshot}),"1234.56789");
  const {id,revision}=(await aetherRecord(env,record.id,null,snapshot)).record;
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE revisions(id,revision,status)");
  env.DB={prepare:q=>({bind:(...args)=>({all:()=>({results:db.prepare(q).all(...args)})})})};
  const ref={id,revision};
  for(const input of [{related:[ref]},{builds_on:[ref]},{milestones:[{links:[ref]}]}])
    await assert.rejects(sourceNotices(env,input,true),/Superseded source/);
  const published={mission:{milestones:[{links:[{...ref,type:"equivalent_to"}]}]}};
  const notices=await sourceNotices(env,published);
  assert.equal(notices.length,1);
  assert.match(notices[0],/Superseded source: .*superseded by claims\/c004/);
  assert.deepEqual(await sourceNotices(env,{mission:{milestones:[{task:"Check c003"}]}}),[]);
  assert.match((await sourceNotices(env,{target:ref},true))[0],/Superseded source/);
  await assert.rejects(sourceNotices(env,{related:[{id,revision:"0".repeat(64)}]},true),/catalogue revision/);
  const missing=await sourceNotices(env,{body:"arXiv:2011.03506v2 and https://arxiv.org/abs/1234.56789"});
  assert.match(missing.join(" "),/not a version that Atlas has read.*Unversioned/);
  db.close();
});

test("a program or proof opens with its whole text, its author and its licence",async()=>{
  const long="𝕜 ".repeat(30000),proof="theorem t : 1 + 1 = 2 := rfl\n";
  const {env}=await fixture("atlas",[],{"replay/p001/Solution.lean":{text:proof,author:"Secousses"},"lean/Long.lean":{text:long},"results/o009.py":{text:"open('aether2/queue')",original_sha256:"b".repeat(64)}});
  const open=async p=>paperPage(env,"1234.56789",new URLSearchParams(p));
  const html=await (await open({record:"replay/p001/Solution.lean"})).text();
  assert.ok(html.includes("theorem t : 1 + 1 = 2 := rfl") && html.includes("Written by Secousses") && html.includes("Apache-2.0"));
  assert.equal(await (await open({record:"replay/p001/Solution.lean",download:"1"})).text(),proof);
  assert.doesNotMatch(html,/machine’s folder names/);
  assert.match(await (await open({record:"results/o009.py"})).text(),/taken its own machine’s folder names out of this copy\. The file it ran has SHA-256 <code>b{64}/);
  assert.match(await (await open({record:"tex/main.tex"})).text(),/does not publish the text of this file. It comes from the paper&#39;s own source/);
  await assert.rejects(open({record:"tex/main.tex",download:"1"}),{status:404});
  const {record}=await corpus(env,new URLSearchParams({record:"lean/Long.lean"}),"1234.56789");
  assert.equal(record.file.text,long);
  assert.equal(record.file.object,undefined);
  // A long proof reaches an assistant in parts that join up exactly.
  let joined="",at=0;
  while(at!==null){
    const part=filePart(record.file,at);
    assert.ok(part.text.length<=40000 && part.text.isWellFormed());
    joined+=part.text;at=part.next_offset;
  }
  assert.equal(joined,long);
});
test("a release that leaves out a file object is refused",async()=>{
  await assert.rejects(fixture("atlas",[],{"lean/A.lean":{text:"def a := 1"}},false),/inventory mismatch/);
});
