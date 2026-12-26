import test from "node:test";
import assert from "node:assert/strict";
import {automaticProof,blindText,codeOnly,disproofFiles,exampleFiles,readStatement,speaks} from "./lean-statement.mjs";
import {comparatorFor,fixedTheorem,passed,images} from "./mission-theorem.mjs";
import {checkedExample,checkedReading} from "./statement-checks.mjs";
import {checkerReport,statements} from "./lean-statement.fixture.mjs";
import {sha} from "./record.mjs";

test("the texts that Atlas makes from a statement are the ones that Lean and both checkers ran",async()=>{
  for(const [key,s] of Object.entries(statements)){
    const {source,profile,example,theorem}=s.formal_challenge;
    assert.equal(readStatement(source).theorem,theorem,key);
    assert.equal(await sha(automaticProof(source,profile)),s.check.candidate_sha256,key);
    if(s.blind)assert.equal(blindText(source),s.blind,key);
    if(s.check.worked_instance){
      const files=exampleFiles(source,example);
      assert.deepEqual([await sha(files.challenge),await sha(files.solution)],[s.check.worked_instance.challenge_sha256,s.check.worked_instance.solution_sha256],key);
    }
    if(s.disproof){
      const files=disproofFiles(source,s.disproof);
      assert.deepEqual([await sha(files.challenge),await sha(files.solution)],[s.disproof_receipt.challenge_sha256,s.disproof_receipt.solution_sha256],key);
    }
    if(s.proof)assert.ok(passed(s.proof_receipt,await comparatorFor(s.formal_challenge)),key);
  }
  assert.match(statements.means.formal_challenge.source,/ℝ/,"one of them is about real numbers");
});

test("a proof that nobody reads goes out without its comments, and every other sign keeps its place",()=>{
  const {code,quoted}=codeOnly(`import Mathlib
/-- Read this -- at "once" -/
theorem a' (h : 1 = 1) : True := by -- why
  /- one -/ have := h
  /- two
     lines -/ exact trivial
-- only a comment

/-! nested /- twice -/ here -/
def s := "kept -- /- -/ \\" too"  -- gone
def t := r#"raw " -- kept"#
def u := '"' -- gone
def h' := h'"x"
theorem «odd -- name» : '\\'' = '\\'' := rfl
`);
  assert.equal(code,`import Mathlib
theorem a' (h : 1 = 1) : True := by
            have := h
              exact trivial

def s := "kept -- /- -/ \\" too"
def t := r#"raw " -- kept"#
def u := '"'
def h' := h'"x"
theorem «odd -- name» : '\\'' = '\\'' := rfl
`);
  assert.deepEqual(quoted,['"kept -- /- -/ \\" too"','r#"raw " -- kept"#','"x"','«odd -- name»']);
  assert.throws(()=>codeOnly("theorem a : True := trivial /- open"),/does not end/);
});

test("a file that nobody reads says nothing to people",()=>{
  const said=text=>speaks(codeOnly(text)),long="this_is_a_sentence_that_somebody_wrote_as_one_name";
  for(const text of ["def x := \"https://a.b\"","def x := \"example.org/buy-now\"","def x := \"write to me at example.org\"","def x := \"forty characters are enough, and these are more\"",
    "theorem "+long+" : True := trivial","theorem t ("+long+" : Nat) : True := trivial","example : True := by\n  have "+long+" : 1 = 1 := rfl\n  trivial","def f := fun "+long+" => 1","namespace A."+long,
    "example (h : ∃ x, x = 1) : True := by\n  obtain ⟨a, "+long+"⟩ := h\n  trivial","example : ∀ "+long+" : Nat, True := fun _ => trivial","example (n : Nat) : True := by\n  cases n with\n  | zero => trivial\n  | succ "+long+" => trivial",
    "structure Note where\n  "+long+" : Nat","structure Note where\n  a : Nat\n  "+long+" := 1","def f : Nat := g 1\nwhere\n  "+long+" (n : Nat) {m : Nat} : Nat := n\n  g (n : Nat) : Nat := n","opaque "+long+" : Nat",
    "def f (n : Nat) : Nat :=\n  let rec "+long+" (k : Nat) : Nat := k\n  n","example : True := by\n  by_cases "+long+" : 1 = 1 <;> trivial"])
    assert.ok(said(text),text);
  // The library's own names can be long, and code holds dots and slashes.
  for(const text of ["theorem t (x : Nat) (h : x.val/2 = 1) : f x := MeasureTheory.lintegral_rpow_nnnorm_le_lintegral_mul_nnnorm_add_lintegral h","def a := \"3.5\"",
    "example : P := by\n  have := norm_add_sq_eq_norm_sq_add_norm_sq_iff_real_inner_eq_zero x y\n  simp [Nat.succ_le_iff]","def s : String := \"rfl\"",
    "example : P :=\n  norm_add_sq_eq_norm_sq_add_norm_sq_iff_real_inner_eq_zero (fun x : Nat => x) (y : Nat)","example : P := by\n  simp only [\n    norm_add_sq_eq_norm_sq_add_norm_sq_iff_real_inner_eq_zero, h]"])
    assert.ok(!said(text),text);
});

test("a blind reader sees neither comments nor the author's names, and every change of meaning shows",()=>{
  const source=statements.square.formal_challenge.source,blind=blindText(source);
  for(const hidden of ["Lemma","odd","OddSum","eq_square","--","/-"])assert.ok(!blind.includes(hidden),hidden);
  assert.match(blind,/theorem target \(n : Nat\) \(hn : 0 < n\) : d1 n = n \* n/);
  assert.equal(blindText(source.replaceAll("oddSum","anything")),blind);
  for(const [before,after] of [["0 < n","0 ≤ n"],["n * n","n * n + 1"],["2 * n + 1","2 * n"]])assert.notEqual(blindText(source.replace(before,after)),blind,before);
});

test("a statement can hold definitions and one open theorem, and nothing that changes its own meaning",()=>{
  const ok="theorem T (n : Nat) (h : 2 < n) : 0 < n * n := by sorry\n";
  assert.equal(readStatement(ok).theorem,"T");
  for(const [bad,why] of [
    ["axiom cheat : False\n"+ok,/axiom/],["notation x \" + \" y => 0\n"+ok,/quotation marks/],["macro foo : term => 0\n"+ok,/macro/],["#eval 1\n"+ok,/commands that begin with #/],
    ["set_option debug.skipKernelTC true\n"+ok,/autoImplicit/],[ok.replace("sorry","omega"),/exactly one sorry/],[ok+"theorem U : True := by sorry\n",/exactly one sorry/],
    [ok+"def after : Nat := 1\n",/end with the theorem/],["/- open\n"+ok,/does not end/],["end X\n"+ok,/did not open/]])
    assert.throws(()=>readStatement(bad),why,bad);
});

test("the worked example and the blind reading are bound to the exact statement",async()=>{
  const {formal_challenge:fixed}=statements.square,report=await checkerReport("square"),w=report.worked_instance,r=report.blind_readback;
  assert.equal((await checkedExample(w,fixed)).receipt.theorem,"AtlasExample.assumptions_hold");
  for(const change of [{challenge_sha256:"0".repeat(64)},{solution_sha256:"0".repeat(64)},{protocol:"another"},{receipt:{...w.receipt,config_sha256:"0".repeat(64)}},{receipt:{...w.receipt,kernels:["Lean"]}}])
    await assert.rejects(checkedExample({...w,...change},fixed),{status:409},JSON.stringify(change).slice(0,60));
  await assert.rejects(checkedExample(w,{...fixed,example:"fun h => h 2 (by decide)"}),{status:409});
  assert.deepEqual(await checkedExample({...w,status:"unverified",receipt:undefined,detail:"type mismatch"},fixed),
    {protocol:w.protocol,status:"unverified",challenge_sha256:w.challenge_sha256,solution_sha256:w.solution_sha256,build:w.build,result_sha256:w.result_sha256,detail:"type mismatch"});
  const reading=await checkedReading(r,fixed.source);
  assert.equal(reading.declaration,statements.square.blind);
  await assert.rejects(checkedReading(r,statements.double.formal_challenge.source),{status:409});
  await assert.rejects(checkedReading({...r,instructions_sha256:"0".repeat(64)},fixed.source),{status:409});
  await assert.rejects(checkedReading({...r,report:{reading:"Only a part"}},fixed.source),{status:409});
});

test("a fixed statement names its theorem, its environment and an example",async()=>{
  const {theorem,source,profile,example}=statements.means.formal_challenge;
  assert.deepEqual(await fixedTheorem(theorem,source,profile,example),{...statements.means.formal_challenge,toolchain_image:images[profile]});
  // A new statement takes the newest environment. One that was fixed before keeps its own.
  assert.notEqual(images[profile],statements.means.formal_challenge.toolchain_image);
  assert.equal((await comparatorFor(statements.means.formal_challenge)).toolchain_image,statements.means.formal_challenge.toolchain_image);
  await assert.rejects(fixedTheorem("Means.other",source,profile,example),/ends with Means\.harmonic_le_arithmetic/);
  await assert.rejects(fixedTheorem("a bad name",source,profile,example),/fully qualified/);
  await assert.rejects(fixedTheorem(theorem,source,"another",example),/environment/);
  await assert.rejects(fixedTheorem(theorem,source,profile,""),/worked example/);
  const bound=await comparatorFor(statements.square.formal_challenge);
  await assert.rejects(comparatorFor({...statements.square.formal_challenge,source:source+" "}),{status:409});
  await assert.rejects(comparatorFor({...statements.square.formal_challenge,toolchain_image:"untrusted"}),{status:409});
  assert.equal(bound.theorem,"OddSum.eq_square");
});
