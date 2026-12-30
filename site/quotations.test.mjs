import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {compared,printed,quotationReport,readerOf,readQuotations,requireSources,saysOf} from "./quotations.mjs";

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

const runs=String.raw`We use Layer 12 as the standard single-depth baseline for all runs. The difference is most pronounced at 25 required planning steps,
where the shift is $-0.5$ and never 0.7. See Table~\ref{tab:x} for the accuracy of each run. It needs 16{,}000 samples and $1.2\times10^{-5}$ of the budget.
With \nruns runs the mean settles. We use Layer 7 as the shallow baseline. For all $n\ge 10$ we have the bound that was asked for. A run needs 5--10 days or 10 nights and
about $10^{5}$ evaluations.`;
test("a number in a quotation has to stand at its place in the source",()=>{
  const read=compared(runs);
  for(const quote of ["We use Layer 12 as the standard single-depth baseline","where the shift is −0.5 and never 0.7","It needs 16,000 samples and 1.2 × 10⁻⁵ of the budget","It needs 16{,}000 samples and $1.2\\times10^{-5}$ of the budget",
    "The difference is most pronounced at 25","We use Layer … as the shallow baseline","For all n ≥ 10 we have the bound","We use Layer 7 as the shallow baseline"])assert.deepEqual(read(quote),{check:"found",apart:[],left_out:[],changed:[]},quote);
  for(const [quote,says,prints] of [["We use Layer 21 as the standard single-depth baseline","21","12"],["The difference is most pronounced at 95 required planning steps","95","25"],["The difference is most pronounced at 52","52","25"],
    ["where the shift is 0.5 and never 0.7","0.5","-0.5"],["It needs 1600 samples and","1600","16000"],["For all n ≥ 12 we have the bound","12","10"],["It needs 16,000 samples and 1.2 × 10⁵ of the budget","5","1.2 10 -5"]])
    assert.deepEqual(read(quote),{check:"not found",apart:[],left_out:[],changed:[{says,prints}]},quote);
  // Where the source sets a number by a reference or a macro, or the words between two formulas differ, the reader is told which.
  for(const [quote,apart] of [["See Table 3 for the accuracy of each run",["3"]],["With 40 runs the mean settles",["40"]],["The difference is most pronounced at 95 rollouts",["95","rollouts"]]])
    assert.deepEqual(read(quote),{check:"found",apart,left_out:[],changed:[]},quote);
  // A number that the quotation leaves out changes what the paper says.
  for(const [quote,left_out] of [["We use Layer as the standard single-depth baseline",["12"]],["the bound that was asked for. A run needs 5",["10"]],["days or 10 nights and about 10",["5"]],["For all n we have the bound",["10"]]])
    assert.deepEqual(read(quote),{check:"found",apart:[],left_out,changed:[]},quote);
  assert.equal(read("We use Layer 12 as the best single-depth baseline").check,"not found");
  // A page loses the raised place of a power.
  assert.equal(printed("about 10⁵ samples in every run","about 105 samples in every run",false),"found");
  assert.equal(printed("about 10⁶ samples in every run","about 105 samples in every run",false),"not found");
  assert.equal(saysOf({check:"found",apart:["95","rollouts"]}),"found in the source. Not found at that place: “95”, “rollouts”. A reference or a formula can hide names and numbers, so compare them with the page");
  assert.equal(saysOf({check:"found",left_out:["12"]}),"found in the source. The source also prints “12” there. See whether the quotation leaves something out");
});

const citing=String.raw`\newcommand{\method}{\textit{CroCoMAE}} \newcommand\bound{\citet{wald}}
Very recently, \citet{klindt} proved the identifiability of the regularized world model, as in \Cref{sec:a} for bounded data. Earlier \citet{wald} and \citet[Section 2]{gruen} gave a weaker form.
Ground truth annotations remain scarce~\cite{second}, and \method{} consistently surpasses all baselines. After all $K$ arms are finished, we apply the procedure once. The estimator $\hat x$ \emph{never} converges to the true value of the parameter. If $a\neq 0$ and $b_1^2$ is small the claim is wrong.`;
const list=String.raw`\bibitem[{Klindt et~al.(2026)Klindt, O'Neill, and Reizinger}]{klindt} D. Klindt. \bibitem{second} A. Second. Scarce labels, 2020.
\bibitem[\protect\citeauthoryear{Wald}{1945}]{wald} A. Wald. \bibitem[Gr{\"u}nwald and de~Heide(2023)]{gruen} P. Gr{\"u}nwald.`;
test("a page's names, years and shorthands are found where the source holds a reference or a macro",()=>{
  const read=compared(citing,true,list),clean={check:"found",apart:[],left_out:[],changed:[]};
  for(const quote of ["Very recently, Klindt et al. (2026) proved the identifiability of the regularized world model","Earlier Wald (1945) and Grünwald and de Heide (2023, Section 2) gave a weaker form",
    "Ground truth annotations remain scarce [2], and CroCoMAE consistently surpasses all baselines","After all K arms are finished, we apply the procedure once","If a 6= 0 and b21 is small the claim is wrong"])
    assert.deepEqual(read(quote),clean,quote);
  // Another name, year or number is shown to the reader, and so is what a program cannot look up.
  for(const [quote,apart] of [["Very recently, Miller et al. (2026) proved the identifiability of the regularized","Miller et al. (2026)"],["Very recently, Klindt et al. (2023) proved the identifiability of the regularized","Klindt et al. (2023)"],
    ["identifiability of the regularized world model, as in section 3 for bounded data","section 3"]])assert.deepEqual(read(quote),{...clean,apart:[apart]},quote);
  assert.deepEqual(read("Ground truth annotations remain scarce [7], and CroCoMAE consistently surpasses").apart,["7"]);
  assert.deepEqual(compared(citing)("Very recently, Klindt et al. (2026) proved the identifiability").apart,["Klindt et al. (2026)"],"without the list of works nobody knows the name");
  assert.deepEqual(read("After all K are finished, we apply the procedure once").left_out,["arms"],"a word beside a formula can be left out too");
  assert.deepEqual(read("The estimator x̂ converges to the true value of the parameter").left_out,["never"]);
  for(const quote of ["Very recently, Klindt et al. (2026) disproved the identifiability of the regularized world model","Very recently, it was shown by nobody that this proved the identifiability of the regularized","CroMAE consistently surpasses all baselines"])
    assert.equal(read(quote).check,"not found",quote);
});

const turned=String.raw`Note that we do not assume that the noise has a finite variance in this section. We denote by $X$ not the input itself but the code that the encoder gives.
The bound detects a signal when the older inequality does not. The estimate can\-not be improved, and it does not converge to the value that the theory gives.
It learns the state of the world, thereby supporting accurate future prediction~\citep{klindt}. The estimator removes the noise level $s$. For all $K$ denoted by $L$ the procedure is applied once and only once.`;
test("a quotation that loses a \"not\", or a word beside a reference or a symbol, is refused or gets a remark",()=>{
  const read=compared(turned,true,list),clean={check:"found",apart:[],left_out:[],changed:[]};
  for(const quote of ["Note that we do not assume that the noise has a finite variance in this section.","We denote by X not the input itself but the code that the encoder gives","The bound detects a signal when the older inequality does not",
    "it does not converge to the value that the theory gives","thereby supporting accurate future prediction (Klindt et al., 2026)","The estimator removes the noise level s","The estimate cannot be improved"])
    assert.deepEqual(read(quote),clean,quote);
  assert.equal(read("Note that we do assume that the noise has a finite variance in this section.").check,"not found");
  for(const [quote,left_out] of [["We denote by X the input itself but the code that the encoder gives","not"],["The bound detects a signal when the older inequality does","not"],["converge to the value that the theory gives","not"],["The estimate can","not"],
    ["thereby supporting accurate future (Klindt et al., 2026)","prediction"],["The estimator removes the noise s","level"]])
    assert.deepEqual(read(quote),{...clean,left_out:[left_out]},quote);
  assert.deepEqual(read("For all K not L the procedure is applied once and only once").apart,["not"]);
});

test("a title can be quoted from the list of works, and nothing else that only the database of works holds",()=>{
  const title="Difficult examples hurt contrastive learning: a theoretical view",bbl=String.raw`\bibitem[Joshi(2025)]{j} S. Joshi. \newblock Difficult examples hurt contrastive learning: a theoretical view. \newblock In \emph{ICLR}, 2025. \end{thebibliography}`;
  const bib=String.raw`@inproceedings{j, title = {Difficult examples hurt {Contrastive} learning: a theoretical view}, abstract = {We show that examples near the boundary slow the learner down.}}`;
  for(const references of [bbl,bib]){
    const read=readerOf({text:"Harder pairs were studied before \\citep{j}.",tex:true,references});
    assert.equal(read(title).check,"found");
    assert.equal(read(title.replace("hurt","help")).check,"not found");
    assert.equal(read("We show that examples near the boundary slow the learner down").check,"not found");
  }
});

test("an accepted result can be quoted from its method, its limits and its next question",async()=>{
  const db=new DatabaseSync(":memory:"),env={DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a),all:()=>({results:db.prepare(q).all(...a)})})})}};
  const id="urn:xeroth-atlas:investigation:98a836ba-5964-4f20-96b4-74c4cd142687",revision="3".repeat(64),source="https://atlas.xeroth.ai/records/"+encodeURIComponent(id)+"/revisions/"+revision;
  const content={title:"Closure phases of four stations",body:"The distance is at most 0.0089.",method:"Equal signal-to-noise within each group is needed to combine the first-order terms.",limits:"Five stations are not covered.",
    next_inference:"Two extensions would make the result usable for real snapshots.",milestone:{id:"m2",pack:{body:{task:"Bound the distance for every array with one strong station."}}}};
  db.exec("CREATE TABLE revisions(id TEXT,revision TEXT,body TEXT)");
  db.prepare("INSERT INTO revisions VALUES(?,?,?)").run(id,revision,JSON.stringify({content}));
  const read=quote=>readQuotations(env,quote+" | "+source+" | the record",async()=>{throw new Error("no network");});
  for(const quote of [content.title,content.body,content.method,content.limits,content.next_inference,content.milestone.pack.body.task])
    assert.equal((await read(quote))[0].check,"found",quote);
  const wrong="Three extensions would make the result usable for simulated snapshots.";
  await assert.rejects(read(wrong),{code:"quotation_not_found"});
  // The end of one text and the start of the next make no quotation, whatever stands between them.
  const across=["The distance is at most 0.0089. Equal signal-to-noise within each group","Closure phases of four stations The distance is at most","Closure phases of four stations … Five stations are not covered"];
  for(const quote of across)await assert.rejects(read(quote),{code:"quotation_not_found"},quote);
  // No verdict on a record is kept, and one from another version of the site is not used.
  assert.equal(db.prepare("SELECT COUNT(*) n FROM quotation_checks").get().n,0);
  const verdict=db.prepare("INSERT INTO quotation_checks VALUES(?,?,?,'2026-12-29')"),sha=t=>createHash("sha256").update(t).digest("hex");
  verdict.run(source,sha(content.limits),JSON.stringify({check:"not found",apart:[],left_out:[],changed:[]}));
  verdict.run(source,sha(across[0]),JSON.stringify({check:"found",apart:[],left_out:[],changed:[]}));
  assert.equal((await read(content.limits))[0].check,"found");
  await assert.rejects(read(across[0]),{code:"quotation_not_found"});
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
  // What an earlier version kept as one word says nothing about numbers, so it is compared again.
  db.prepare("UPDATE quotation_checks SET result='found'").run();
  assert.equal((await read(line("independent random vectors with i.i.d. entries")))[0].check,"found");
  assert.equal(opened,3,"once more");
  const numbered=async url=>new Response(runs),report=await readQuotations(env,line("With 40 runs the mean settles"),numbered);
  assert.deepEqual([report[0].check,report[0].apart],["found",["40"]]);
  assert.match(quotationReport(report).join("\n"),/numbers with the source, but not formulas[^]*found in the source\. Not found at that place: “40”/);
  await assert.rejects(readQuotations(env,line("We use Layer 21 as the standard single-depth baseline"),numbered),{code:"quotation_not_found",message:/prints these words with 12 where the quotation has 21/});
  assert.equal((await read(line("independent random vectors","https://arxiv.org/abs/2102.03299v1")))[0].check,"source text not available","a paper that does not open is never reported as a match");
  await assert.rejects(read("independent random vectors with i.i.d. entries"),code("quotation_invalid"));
  await assert.rejects(read(Array(21).fill(line("independent random vectors")).join("\n")),code("quotations_too_many"));
  const text="Ma and Yang take “independent random vectors with i.i.d. entries” throughout.";
  requireSources([text],held);
  requireSources(["They call it “sharp”, and the code prints \"ok\"."],[]);
  assert.throws(()=>requireSources([text.replace("random ","")],held),code("quotation_without_source"));
  assert.throws(()=>requireSources(["It says “We use Layer 21 as the standard single-depth baseline”."],[{text:"We use Layer 12 as the standard single-depth baseline"}]),code("quotation_without_source"));
  assert.match(quotationReport(held).join("\n"),/found in the source[^]*not available to Atlas/);
  db.close();
});
