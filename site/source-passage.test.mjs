import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyPassage, makePassage } from "./assets/source-checks/passage.mjs";
const H = (...buffers) => {
  const h = createHash("sha256");
  for (const b of buffers) h.update(b);
  return h.digest();
};
test("a crossing passage binds bytes, position, source and the final short block", async () => {
  const file = Buffer.from(
    "first 16 bytes! and a second line with π and a tail.",
  );
  const digest = H(file).toString("hex");
  let level = [];
  for (let i = 0; i < file.length; i += 16)
    level.push(H(Buffer.from([0]), file.subarray(i, i + 16)));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2)
      next.push(H(Buffer.from([1]), level[i], level[i + 1] || level[i]));
    level = next;
  }
  const registry = {
    [digest]: { size: file.length, root: level[0].toString("hex") },
  };
  const w = await makePassage(registry, file, "with π and a tail.");
  assert.deepEqual(await verifyPassage(registry, w), registry[digest]);
  for (const bad of [
    { ...w, offset: w.offset - 1 },
    { ...w, quote: "with π and a sail." },
    { ...w, file_sha256: "1".repeat(64) },
    { ...w, chunks: w.chunks.slice(1) },
  ])
    await assert.rejects(verifyPassage(registry, bad));
  await assert.rejects(makePassage(registry, file, "a"), /more than once/);
});

test("a signed ResNet passage binds the version, file identity and quotation", async () => {
  const {readFile} = await import("node:fs/promises");
  const {checkSourcePassage} = await import("./source-passage.mjs");
  const w=JSON.parse(await readFile(new URL("../tests/fixtures/publisher-resnet-passage.json",import.meta.url)));
  assert.equal((await checkSourcePassage(w)).paper,"1512.03385v1");
  const swapped=structuredClone(w);
  swapped.attestation.source.paper="1512.03385v2";
  swapped.attestation.source.source="https://arxiv.org/src/1512.03385v2";
  await assert.rejects(checkSourcePassage(swapped));
  await assert.rejects(checkSourcePassage({...w,offset:w.offset+1}));
});

test("the issuer refuses changed publisher bytes at the same version before signing", async () => {
  const {fetchPassage} = await import("./admit-paper.mjs");
  const input={paper:"1234.00001v1",quote:"A changed sentence."};
  const original=new TextEncoder().encode("\\documentclass{article}\nA changed sentence.\n");
  const store={async get() {return new Response("0".repeat(64));}};
  await assert.rejects(fetchPassage({STAGING:store},input,async()=>new Response(original)),
    e=>e.status===409 && e.message.includes("archive has changed"));
});


test("a recovered writer rejects changed publisher bytes with an empty staging bucket",async()=>{
  const {DatabaseSync}=await import("node:sqlite");
  const {pinArchive}=await import("./admit-paper.mjs");
  const writer=()=>new DatabaseSync(":memory:");
  const bucket=()=>{
    const objects=new Map();
    return {get:key=>objects.has(key)?new Response(objects.get(key)):null,
      put(key,value){if(objects.has(key))return null;objects.set(key,value);return {};},objects};
  };
  const bind=(db,staging)=>({STAGING:staging,DB:{prepare:q=>({bind:(...a)=>({q,a})}),
    batch:statements=>statements.map(({q,a})=>({results:db.prepare(q).all(...a)}))}});
  const db=writer(),store=bucket(),paper="1234.00001v1",hash="a".repeat(64);
  await pinArchive(bind(db,store),paper,hash);
  const restored=writer();
  restored.exec(db.prepare("SELECT sql FROM sqlite_master WHERE name='publisher_source_versions'").get().sql);
  const row=db.prepare("SELECT * FROM publisher_source_versions").get();
  restored.prepare("INSERT INTO publisher_source_versions VALUES(?,?)").run(row.paper,row.archive_sha256);
  const empty=bucket();
  await assert.rejects(pinArchive(bind(restored,empty),paper,"b".repeat(64)),{status:409});
  assert.equal(empty.objects.size,0);
  await pinArchive(bind(restored,empty),paper,hash);
  assert.equal(empty.objects.get("source-admission/versions/"+paper+".sha256"),hash);
  db.close();restored.close();
});

test("a referee's assistant can search and read the original text of a cited paper",async()=>{
  const {readPaper}=await import("./admit-paper.mjs");
  const tar=files=>{
    const blocks=[];
    for(const [name,body] of files) {
      const data=Buffer.from(body),head=Buffer.alloc(512);
      head.write(name,0);head.write("0000644\0",100);head.write("0000000\0",108);head.write("0000000\0",116);
      head.write(data.length.toString(8).padStart(11,"0")+"\0",124);head.write("00000000000\0",136);
      head.write("        ",148);head.write("0",156);head.write("ustar\0"+"00",257);
      head.write([...head].reduce((a,b)=>a+b,0).toString(8).padStart(6,"0")+"\0 ",148);
      blocks.push(head,data,Buffer.alloc((512-data.length%512)%512));
    }
    return Buffer.concat([...blocks,Buffer.alloc(1024)]);
  };
  const {gzipSync}=await import("node:zlib");
  const long="\\section{Long} "+"π".repeat(20000);
  const asked=[],serve=body=>async(url,options)=>{asked.push([url,options.redirect]);return new Response(body);};
  const paper="1234.00001v2",packed=gzipSync(tar([["main.tex","\\documentclass{article}\nThe İ bound holds\n  only for symmetric views."],["sections/long.tex",long],["figure.png","find me"]]));
  for(const wrap of [data=>data,data=>gzipSync(tar([["main.tex",data]]))]){
    for(const bom of ["","\ufeff"]){
      const bytes=Buffer.from(bom+"\\documentclass{article} π 🐝 sample");
      const {matches:[hit]}=await readPaper({paper,find:"sample"},serve(wrap(bytes)));
      assert.equal(hit.offset,bytes.indexOf("sample"));
      const reopened=await readPaper({paper,file:hit.file,offset:hit.offset},serve(wrap(bytes)));
      assert.equal(reopened.text,"sample");
      assert.equal((await readPaper({paper},serve(wrap(bytes)))).text,bytes.toString());
    }
    const bad=Buffer.concat([Buffer.from("\\section{A} "),Buffer.from([0xff]),Buffer.from(" sample")]);
    for(const ask of [{},{find:"sample"}])
      await assert.rejects(readPaper({paper,...ask},serve(wrap(bad))),/UTF-8/);
  }
  for(const names of [["main.tex","main.tex"],["main.tex","./main.tex"]]) {
    const repeated=gzipSync(tar([[names[0],"first finding"],["other.tex","x"],[names[1],"opposite finding"]]));
    for(const ask of [{},{file:"main.tex"},{file:"other.tex"},{find:"finding"}])
      await assert.rejects(readPaper({paper,...ask},serve(repeated)),/more than one file named main\.tex/);
  }
  for(const page of ["<html>Maintenance</html>","\n<!DOCTYPE html><p>\\textbf</p>","<!-- x -->\n<html>\\section</html>","Service unavailable",""])
    for(const ask of [{},{find:"a"}])
      await assert.rejects(readPaper({paper,...ask},serve(page)),/other than the paper/);
  assert.match((await readPaper({paper},serve("\\magnification=1200\nPlain TeX."))).text,/Plain TeX/);
  asked.length=0;
  const index=await readPaper({paper},serve(packed));
  assert.deepEqual(index.files.map(f=>f.name),["main.tex","sections/long.tex"]);
  assert.deepEqual(asked,[["https://arxiv.org/src/"+paper,"manual"]]);
  const hit=await readPaper({paper,find:"holds only FOR symmetric"},serve(packed));
  assert.equal(hit.matches.length,1);
  assert.equal(hit.matches[0].file,"main.tex");
  const section=await readPaper({paper,file:"main.tex",offset:hit.matches[0].offset},serve(packed));
  assert.ok(section.text.startsWith("holds\n  only"));
  assert.equal(section.next_offset,null);
  let text="",offset=0;
  while(offset!==null){const part=await readPaper({paper,file:"sections/long.tex",offset},serve(packed));text+=part.text;offset=part.next_offset;}
  assert.equal(text,long,"consecutive sections rebuild the file");
  const many=await readPaper({paper,find:"π"},serve(packed));
  assert.equal(many.matches.length,8);assert.ok(many.more);
  const single=await readPaper({paper},serve(gzipSync("\\documentclass{article} One file.")));
  assert.match(single.text,/One file/);
  await assert.rejects(readPaper({paper},serve("%PDF-1.5 ...")),/cannot read this PDF/);
  await assert.rejects(readPaper({paper,file:"figure.png"},serve(packed)),/a filename from files/);
  // A large figure passes by, and so does a folder with a strange name. The fingerprint is that of the whole download.
  const heavy=gzipSync(tar([["\\OT1/ptm/b.fd","x"],["figures/scan.pdf",Buffer.alloc(41_000_000,7)],["main.tex","\\documentclass{article} The scan shows it."]])),big=await readPaper({paper},serve(heavy));
  assert.deepEqual([big.text,big.files.map(f=>f.name),big.archive_sha256],["\\documentclass{article} The scan shows it.",["main.tex"],createHash("sha256").update(heavy).digest("hex")]);
  await assert.rejects(readPaper({paper,file:"absent.tex"},serve(packed)),/No such file/);
  for(const bad of ["1234.00001","../1234.00001v1","https://example.org/1v1"])
    await assert.rejects(readPaper({paper:bad},()=>assert.fail("no request for a malformed identifier")),/including its version/);
});
