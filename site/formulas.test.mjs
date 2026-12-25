import test from "node:test";
import assert from "node:assert/strict";
import {commandsDefined,commandsIn,inWordsOf,pieces} from "./formulas.mjs";
import {mathText} from "./views.mjs";

// A formula that could not be drawn stands on the page as its LaTeX.
const raw=html=>/\\[A-Za-z]|\$/.test(html.replace(/<annotation[^]*?<\/annotation>/g,""));

test("a paper's own commands are read from its LaTeX, and only those that a text uses are kept",()=>{
  const own=commandsDefined(String.raw`
\newcommand{\E}{\mathbb{E}}  \renewcommand{\P}[1][]{\mathbb{P}_{#1}}
\newcommand{\first}[2]{#1}   \def\brac#1{\left( #1 \right)}
\let\eps\varepsilon          \DeclareMathOperator*{\argmin}{arg\,min}
\DeclarePairedDelimiter{\norm}{\lVert}{\rVert}
\newcommand{\risk}{\E\brac{\ell}}
\renewcommand{\left}{\mathopen{}\mathclose\bgroup\originalleft}
\newcommand{\inner}{\@ifnextchar[{\a}{\b}}`);
  assert.deepEqual(own,{"\\E":"\\mathbb{E}","\\P":[1,"\\mathbb{P}_{#1}",""],"\\first":[2,"#1"],"\\brac":"\\left( #1 \\right)","\\eps":"\\varepsilon","\\argmin":"\\operatorname*{arg\\,min}",
    "\\norm":"\\left\\lVert#1\\right\\rVert","\\norm*":"\\left\\lVert#1\\right\\rVert","\\risk":"\\E\\brac{\\ell}"});
  assert.deepEqual(commandsIn("The risk $\\risk$ is small.",own),{"\\risk":own["\\risk"],"\\E":own["\\E"],"\\brac":own["\\brac"]});
  assert.equal(commandsIn("The risk is small.",own),undefined);assert.equal(commandsIn("$\\E$",undefined),undefined);
});

test("a formula is drawn with the commands of the paper whose words it stands in, and of no other",()=>{
  const theirs={"\\E":"\\mathbb{E}","\\prob":[1,"\\mathbb{P}_{#1}",""],"\\first":[2,"#1"],"\\norm":"\\left\\lVert#1\\right\\rVert","\\norm*":"\\left\\lVert#1\\right\\rVert","\\thetab":"\\boldsymbol{\\theta}",
    "\\size":[2,"\\IfEqCase{#1}{{a}{\\left(#2\\right)}{0}{(#2)}}[\\PackageError{size}{Unknown: #1}{}]","a"],"\\bars":[2,"\\IfEqCase{#1}{{a}{\\left\\vert#2\\right\\rvert}}","a"],"\\Exp":"\\mathop{\\mathbb E}\\displaylimits","\\EE":[1,"\\ifthenelse{\\equal{#1}{}}{\\mathbb{E}}{\\mathbb{E}\\left[#1\\right]}",""]};
  for(const text of ["$\\E[X]$","$\\prob[\\theta](A)$ and $\\prob(A)$","$\\first{a}{b}$","$\\norm*{x}\\le\\norm{y}$","$p_\\thetab$","$\\size{x}+\\size[0]{y}$","$\\EE=\\EE[X]$","$\\bars{S}$","$$\\Exp_{x\\sim p}f(x)$$"]){
    assert.ok(raw(mathText(text)),text);
    assert.ok(!raw(inWordsOf(theirs,()=>mathText(text))),text);
  }
  assert.match(inWordsOf(theirs,()=>mathText("$\\EE[X]$")),/<mo[^>]*>\[<\/mo>/);
  // Another paper's words on the same page, and an error on the way, leave nothing behind.
  assert.ok(raw(inWordsOf(theirs,()=>inWordsOf({"\\K":"\\mathcal{K}"},()=>mathText("$\\E[X]$")))));
  assert.throws(()=>inWordsOf(theirs,()=>{throw Error("stopped");}));assert.ok(raw(mathText("$\\E[X]$")));
  // A command that never ends is left as LaTeX, and the page still comes.
  assert.ok(raw(inWordsOf({"\\a":"\\b","\\b":"\\a"},()=>mathText("$\\a$"))));
});

test("commands of common packages, words inside a formula and lines of a set of equations are drawn",()=>{
  for(const text of ["$f(x)=0 \\mbox{ if $x>0$}$","$\\mathbbm{1}\\{x>0\\}$","$\\nicefrac{1}{2}$","$\\left\\llbracket 1,n\\right\\rrbracket$","$$a &= b \\\\ &\\le c$$","$\\SI{1.8}{\\metre}$","$x \\label{eq:x}$"])assert.ok(!raw(mathText(text)),text);
  assert.deepEqual(pieces("Let $f=\\text{$x$ or $y$}$ and \\$5."),[["Let "],["f=\\text{$x$ or $y$}","$"],[" and \\$5."]]);
  assert.equal(mathText("<b> costs $5"),"&lt;b&gt; costs $5");
});
