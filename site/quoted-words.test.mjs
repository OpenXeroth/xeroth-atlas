import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {quotedLines,quotedWords} from "./quoted-words.mjs";

const tex=String.raw`\documentclass{article}\begin{document}
Let $x_1$ be \emph{independent random vectors} with i.i.d.\ entries, and let the noise be bounded. We use Layer 12 as the standard baseline.
See Table~\ref{t} for the accuracy of each method.
\end{document}`;
function desk(){
  const db=new DatabaseSync(":memory:"),objects=new Map(),opened=[];
  db.exec("CREATE TABLE drafts(id TEXT,owner TEXT);INSERT INTO drafts VALUES('d','author');CREATE TABLE revisions(id TEXT,revision TEXT,body TEXT)");
  db.prepare("INSERT INTO revisions VALUES('q','r',?)").run(JSON.stringify({content:{title:"A question",body:"Is the bound that the paper prints in Section 2 the best possible one?",source:"https://arxiv.org/abs/2102.03297v1"}}));
  const env={STAGING:{get:async k=>objects.get(k)||null},DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a),all:()=>({results:db.prepare(q).all(...a)})})})}};
  const fetcher=async url=>{opened.push(url.split("/").at(-1));return url.endsWith("2102.03297v1")?new Response(tex):url.endsWith("2102.03298v1")?new Response("busy",{status:503}):new Response("gone",{status:404});};
  return {db,env,objects,opened,look:(p,revision="n")=>quotedWords(env,{id:"d",nonce:revision},{title:"An answer",target:{id:"q",revision:"r"},artifacts:[],...p},fetcher)};
}

test("words in quotation marks are looked for in the arXiv versions that the work names",async()=>{
  const {db,env,objects,opened,look}=desk(),file=new TextEncoder().encode("The program printed this line about the bound."),sha=createHash("sha256").update(file).digest("hex");
  objects.set("drafts/author/"+sha,{arrayBuffer:async()=>file.buffer});
  const p={body:"The paper takes “independent random vectors with i.i.d. entries” and says that “the noise is Gaussian in every run”.",
    method:"The task asks “Is the bound that the paper prints in Section 2 the best possible one?” The output is “The program printed this line about the bound.” They call it \"sharp\".",
    artifacts:[{sha256:sha,bytes:file.length}]};
  const words=await look(p);
  assert.deepEqual(words,[{text:"independent random vectors with i.i.d. entries",check:"found",source:"https://arxiv.org/abs/2102.03297v1"},{text:"the noise is Gaussian in every run",check:"not found",looked_in:["2102.03297v1"]}],
    "the question's own words, the author's own files and short words are no quotation from a paper");
  assert.deepEqual(await look(p),words);
  assert.equal(opened.length,1,"one look for each revision");
  assert.match(quotedLines(words).join("\n"),/i\.i\.d\. entries”: printed in https:\/\/arxiv\.org\/abs\/2102\.03297v1\.\n2\. “the noise is Gaussian in every run”: NOT FOUND in arXiv 2102\.03297v1\. Find the work that prints them/);
  assert.deepEqual(quotedLines(await look({body:"No quotation here."},"plain")),[]);

  // A changed number is a misquotation, also of the task's own words. A number that the source sets by a reference is left to the reader.
  const numbers=await look({body:"It says “We use Layer 21 as the standard baseline” and “See Table 3 for the accuracy of each method”.",method:"The task asks “Is the bound that the paper prints in Section 3 the best possible one?”"},"numbers");
  assert.deepEqual(numbers.map(w=>[w.check,w.changed||w.apart||null]),[["changed",[{says:"21",prints:"12"}]],["found",["3"]],["not found",null]]);
  assert.match(quotedLines(numbers).join("\n"),/NOT PRINTED LIKE THIS\. https:\/\/arxiv\.org\/abs\/2102\.03297v1 has 12 where the quotation has 21\.[^]*printed in https:\/\/arxiv\.org\/abs\/2102\.03297v1\. Not found at that place: “3”/);

  const short=await look({body:"It says “We use Layer as the standard baseline”."},"short");
  assert.deepEqual([short[0].check,short[0].left_out],["found",["12"]]);
  assert.match(quotedLines(short).join("\n"),/printed in [^ ]+\. The source also prints “12” there/);

  // A paper that did not answer is asked again. One that is not there is not.
  const later={body:"It says “every step is bounded by the same constant”.",source:"https://arxiv.org/abs/2102.03298v1"};
  assert.equal((await look(later,"busy"))[0].check,"source text not available");
  assert.equal(db.prepare("SELECT count(*) n FROM quoted_words WHERE revision='busy'").get().n,0);
  const gone=await look({body:"It says “every step is bounded by the same constant”.",source:"https://arxiv.org/abs/2102.03299v1"},"gone");
  assert.deepEqual([gone[0].check,gone[0].looked_in],["source text not available",["2102.03299v1"]]);
  assert.equal(db.prepare("SELECT count(*) n FROM quoted_words WHERE revision='gone'").get().n,1);

  // Atlas does not ask arXiv more often than it may.
  env.INTAKE_LIMIT={limit:async()=>({success:false})};
  assert.equal((await look(p,"limited"))[0].check,"not compared yet");
  delete env.INTAKE_LIMIT;
  const before=opened.length;
  for(const other of [{mode:"mission"},{quotations:[]},{job:{kind:"number"}},{milestone:{evidence_kind:"lean_proof",pack:{body:{fixed_theorem:{}}}}}])assert.deepEqual(await look({...p,...other},JSON.stringify(other)),[]);
  assert.equal(opened.length,before,"their quotations are compared elsewhere, or nobody reads them");
  db.close();
});
