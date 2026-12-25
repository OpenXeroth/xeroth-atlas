import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {copiedAnswer,falseStatement,leftOut} from "./alter.mjs";

const many=(n,f)=>Array.from({length:n},f);
test("a changed number is contradicted by the output beside it",()=>{
  const finding="The largest gap is 0.0344 at n = 7. See arXiv 2009.02824 for the bound.",output="gap 0.034417\nother 0.51\n";
  for(const x of many(60,()=>falseStatement([finding,"The gap of 0.0344 is small."],[output]))){
    assert.equal(x.kind,"changed number");
    const said=x.swap(finding);
    assert.ok(!said.includes("0.0344") && said.includes("2009.02824"),said);
    assert.ok(!x.swap("The gap of 0.0344 is small.").includes("0.0344"));
    assert.ok(x.sentence.startsWith("The largest gap is") && finding.includes("The largest gap is"));
    const now=Number(/gap is ([\d.]+) at/.exec(said)[1]);
    assert.ok(Math.abs(now-0.0344)>=0.03*0.0344 && now>0,String(now));
  }
  // Nothing beside the text shows the number, so a change could not be found.
  assert.equal(falseStatement(["The largest gap is 0.0344."],["nothing here"]),null);
});

test("a comparison is turned round only where the evidence settles which way it goes",()=>{
  for(const x of many(20,()=>falseStatement(["The error is at most twice the noise level."],["\\|x-y\\| \\leq 2\\sigma"])))
    assert.deepEqual([x.kind,x.swap("The error is at most twice the noise level.")],["comparison turned round","The error is at least twice the noise level."]);
  assert.equal(falseStatement(["The error is at most twice the noise level."],["a \\leq b and c \\geq d"]),null);
});

test("a finite computation is claimed for every case",()=>{
  const said="The inequality holds for n = 3, 5 and 7. The proof of the general case is open.";
  assert.equal(falseStatement([said],["ok"]),null);
  const x=falseStatement([said],["ok"],{finite:true});
  assert.deepEqual([x.kind,x.sentence],["claim wider than its evidence","The inequality holds for every n."]);
  assert.match(x.because,/n = 3, 5 and 7/);
  assert.equal(falseStatement(["It holds for all $N \\le 200$ tested."],[],{finite:true}).swap("It holds for all $N \\le 200$ tested."),"It holds for every $N$ tested.");
});

test("only a condition that the passage itself states is left out",()=>{
  const x=leftOut("The loss is monotone in the threshold. The data are exchangeable.",["Assume that the loss is monotone in the threshold and bounded."]);
  assert.deepEqual([x.kind,x.sentence,x.conditions],["condition left out","The loss is monotone in the threshold.","The data are exchangeable."]);
  assert.equal(leftOut("The data are exchangeable. The model is fixed.",["Something else entirely."]),null);
  assert.equal(leftOut("The loss is monotone.",["The loss is monotone."]),null);
});

test("a program with the answer written into it prints exactly the same output",()=>{
  for(const output of ["a\t1.5\nb\t\"x\" \\frac é 😀\n","one line","tail\n\n"]){
    const code=copiedAnswer(output);
    assert.equal(execFileSync("python3",["-c",code],{encoding:"utf8"}),output);
  }
  assert.equal(copiedAnswer("  \n"),null);
});
