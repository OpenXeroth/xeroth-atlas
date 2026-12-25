import assert from "node:assert/strict";
import {register} from "node:module";
import test from "node:test";
register("data:text/javascript,"+encodeURIComponent(`import {readFileSync} from "node:fs";
export async function load(u,c,n){return u.endsWith(".json")?{format:"module",source:"export default "+readFileSync(new URL(u),"utf8"),shortCircuit:true}:n(u,c);}`));
const {openPaper,readPaper}=await import("./admit-paper.mjs"),{marked,partsOf,shorthandsFor}=await import("./paper-parts.mjs"),{placeOf}=await import("./jobs.mjs"),{pdfName}=await import("./pdf-text.mjs");

// A small PDF, one line of text after another on each page.
function pdf(pages){
  const objects=["<</Type/Catalog/Pages 2 0 R>>","<</Type/Pages/Count "+pages.length+"/Kids["+pages.map((p,i)=>4+2*i+" 0 R").join(" ")+"]>>","<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  for(const [i,lines] of pages.entries()){
    const words="BT /F1 9 Tf 50 780 Td 11 TL "+lines.map(l=>"("+l.replace(/[\\()]/g,"\\$&")+") Tj T*").join(" ")+" ET";
    objects.push("<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</Font<</F1 3 0 R>>>>/Contents "+(5+2*i)+" 0 R>>","<</Length "+words.length+">>stream\n"+words+"\nendstream");
  }
  let out="%PDF-1.4\n";
  const at=objects.map((o,i)=>{const from=out.length;out+=(i+1)+" 0 obj"+o+"endobj\n";return from;}),table=out.length;
  out+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n"+at.map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer<</Size "+(objects.length+1)+"/Root 1 0 R>>\nstartxref\n"+table+"\n%%EOF";
  return new TextEncoder().encode(out);
}
const filler=Array.from({length:12},(_,i)=>"The detector counts every photon that reaches the plate in second "+(i+1)+" of the run.");
const paper=pdf([["A detector for faint light","1 Introduction",...filler,"The gain is 5% higher than in the earlier design, as Table 1 shows.","2 Theory","Theorem 1. The count grows linearly with the infor-","mation in the beam.","G = 4 N   (1)","as follows from (1) and","H = 2 G   (2)"],
  ["3 Measurements","Table 1. Counts at each setting.",...filler,"References","[1] A. Author, A paper with 7 (3)","Appendix A Calibration","The lamp was measured twice."]]);
const arxiv=async()=>new Response(paper);

test("a paper that arXiv holds only as a PDF is read from its text, with its numbered results in place",async()=>{
  const {members}=await openPaper("2601.00002v1",arxiv),{pdf:only,parts}=partsOf(members);
  assert.deepEqual([[...members.keys()],only,parts.length],[[pdfName],true,1]);
  assert.deepEqual(parts[0].items.map(i=>i.id+" "+i.what),["R1 Theorem 1","E1 Equation (1)","E2 Equation (2)","T1 Table 1"],"a number in the list of references is not an equation");
  const shown=marked(parts[0]);
  assert.match(shown,/⟦R1⟧Theorem 1\. The count.*⟦E2⟧H = 2 G.*⟦P2⟧\s*3 Measurements\s*⟦T1⟧Table 1\. Counts/s);
  assert.doesNotMatch(shown,/A\. Author/);
  assert.match(shown,/Appendix A Calibration/);
  // The words are compared as printed: a per cent sign begins no comment here, and a word may be split at the end of a line.
  assert.equal(placeOf("The gain is 5% higher than in the\nearlier design, as Table 1 shows.",members),pdfName);
  assert.equal(placeOf("The count grows linearly with the information in the beam.",members),pdfName);
  assert.equal(placeOf("The gain is 6% higher than in every other design.",members),null);
  const read=await readPaper({paper:"2601.00002v1",find:"faint light"},arxiv);
  assert.match(read.notice,/only a PDF of this paper.*https:\/\/arxiv\.org\/pdf\/2601\.00002v1/);
  assert.equal(read.matches[0].file,pdfName);
});

test("a part comes with the shorthands that it uses, and no others",()=>{
  const head=["\\documentclass{article}","\\newcommand{\\R}{\\mathbb{R}}","\\newcommand{\\norm}[1]{\\left\\|#1\\right\\|_{\\Hs}}","\\def\\Hs{\\mathcal{H}}","\\DeclareMathOperator*{\\argmin}{arg\\,min}",
    "\\newtheorem{thm}{Theorem}","\\newtheorem{ex}{Example}",...Array.from({length:300},(_,i)=>"\\def\\v"+"abcdefghij"[i%10]+"x".repeat(i)+"{\\bm{v}}")].join("\n");
  assert.equal(shorthandsFor(head,"\\begin{thm}For $x\\in\\R$ we have $\\norm{x}\\le 1$.\\end{thm}"),
    "\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\norm}[1]{\\left\\|#1\\right\\|_{\\Hs}}\n\\def\\Hs{\\mathcal{H}}\n\\newtheorem{thm}{Theorem}");
  assert.equal(shorthandsFor(head,"Plain words."),"");
});

test("a PDF without text is refused with the reason",async()=>{
  await assert.rejects(openPaper("2601.00003v1",async()=>new Response(pdf([["7"]]))),{status:422,message:/pictures of its pages and no text/});
});
