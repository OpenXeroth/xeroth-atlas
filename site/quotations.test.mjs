import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {printed,quotationReport,readQuotations,requireSources} from "./quotations.mjs";

const tex=String.raw`\documentclass{article}\begin{document}
% a comment that is not printed: independent vectors with i.i.d. entries
Let $x_1,\dots,x_n$ be \emph{independent random vectors} with
i.i.d.\ entries, as in \cite{ma2021}. Multiplying $S$ by $B$ replaces $g_S$ by $B\cdot g_S$ in Proposition~\ref{p:six}.
The efficient estimator of Schr\"odinger's bound controls the FDR at level~$\alpha$ for end-to-end learning.
\end{document}`;

test("a quotation is found through typesetting, and one changed word is not",()=>{
  for(const quote of ["independent random vectors with i.i.d. entries","independent ran-\ndom vectors with i.i.d. entries","The eﬃcient estimator of Schrödinger’s bound controls the FDR at level α",
    "for end-to-end learning","independent random vectors … controls the FDR","Multiplying S by B replaces"])assert.equal(printed(quote,tex),"found",quote);
  for(const quote of ["independent vectors with i.i.d. entries","Multiplying S by B replaces the gain","The efficient estimator of Schrödinger’s bound controls the FWER at level α",
    "controls the FDR … independent random vectors"])assert.equal(printed(quote,tex),"not found",quote);
  for(const quote of ["P(Λ̂ = ∅ ∨ R(λ̂) ≤ α) ≥ 1 − δ.","0.1234567890123","|f(1) - 2| <= 0.001"])assert.equal(printed(quote,tex),"formulas only",quote);
});

test("each quotation names its version and place, and is checked once",async()=>{
  const db=new DatabaseSync(":memory:"),env={DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a),all:()=>({results:db.prepare(q).all(...a)})})})}};
  let opened=0;const fetcher=async url=>{opened++;return url.endsWith("2102.03297v1")?new Response(tex):new Response("gone",{status:404});};
  const line=(quote,source="https://arxiv.org/abs/2102.03297v1")=>quote+" | "+source+" | Section 1",read=text=>readQuotations(env,text,fetcher),code=c=>({code:c});
  const held=await read(line("“independent random vectors with i.i.d. entries”")+"\n"+line("a sentence from a book that is not online","https://example.org/book"));
  assert.deepEqual(held.map(q=>[q.text,q.locator,q.check]),[["independent random vectors with i.i.d. entries","Section 1","found"],["a sentence from a book that is not online","Section 1","source text not available"]]);
  await read(line("independent random vectors with i.i.d. entries"));
  assert.equal(opened,1,"the result is kept");
  await assert.rejects(read(line("independent vectors with i.i.d. entries")),code("quotation_not_found"));
  assert.equal((await read(line("independent random vectors","https://arxiv.org/abs/2102.03299v1")))[0].check,"source text not available","a paper that does not open is never reported as a match");
  await assert.rejects(read("independent random vectors with i.i.d. entries"),code("quotation_invalid"));
  await assert.rejects(read(Array(21).fill(line("independent random vectors")).join("\n")),code("quotations_too_many"));
  const text="Ma and Yang take “independent random vectors with i.i.d. entries” throughout.";
  requireSources([text],held);
  requireSources(["They call it “sharp”, and the code prints \"ok\"."],[]);
  assert.throws(()=>requireSources([text.replace("random ","")],held),code("quotation_without_source"));
  assert.match(quotationReport(held).join("\n"),/found in the source[^]*not available to Atlas/);
  db.close();
});
