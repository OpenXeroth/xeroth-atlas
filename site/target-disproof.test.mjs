import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {acceptDisproof} from "./target-disproof.mjs";

test("a disproof requires a fresh comparison of the refuting branch and can earn only once",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE publications(id TEXT PRIMARY KEY); INSERT INTO publications VALUES('first')");
  const env={DB:{prepare(q){return {bind(...v){return {run:()=>db.prepare(q).run(...v),first:()=>db.prepare(q).get(...v)}}}}}};
  const hash=c=>c.repeat(64);
  const d={target_disproof:{target:{formal_challenge:{sha256:hash("a")},source_fidelity:{sha256:hash("b")}}}};
  const c={challenge_sha256:hash("a"),fidelity_sha256:hash("b"),blind_readback:{declaration_sha256:hash("c")},
    worked_conclusion:{status:"refuted_at_input",receipt:{solution_sha256:hash("d")}}};
  const round={proof_opening:{sha256:hash("e"),checks:[c]},fidelity_confirmed:true,prior_search_confirmed:true};
  const yes={verdict:"accept",readback_comparison:{opening_sha256:hash("e"),counterexample_sha256:hash("d")},mission_review_test:{task_type:7}};
  await assert.rejects(acceptDisproof(env,d,round,[yes,{...yes,readback_comparison:{opening_sha256:hash("a")}}]),{status:409});
  c.worked_conclusion.status="holds";
  await assert.rejects(acceptDisproof(env,d,round,[yes,yes]),{status:409});
  c.worked_conclusion.status="refuted_at_input";
  const write=await acceptDisproof(env,d,round,[yes,{verdict:"reject"},yes]);
  assert.equal(round.counterexample_sha256,hash("d"));await write("first").run();
  await assert.rejects(acceptDisproof(env,d,round,[yes,yes]),{status:409});
  db.close();
});
