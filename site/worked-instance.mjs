import {checkSearch,existingNativeProof} from "./existing-proof.mjs";
import {canonical,first,hex,insist,sha} from "./record.mjs";
import {checkSourcePassage} from "./source-passage.mjs";
import {comparatorFor,fixedTheorem} from "./mission-theorem.mjs";
import standard from "../examples/benford-replay/receipt.json" with {type:"json"};

export async function sourceFidelity(raw) {
  if (!raw) return null;
  insist(typeof raw==="string" && raw.length<=20000,"Supply a source passage receipt of at most 20 KB");
  let receipt;
  try { receipt=JSON.parse(raw); } catch { insist(false,"The source passage receipt must be JSON"); }
  const match=await checkSourcePassage(receipt);
  return {paper:match.paper,file:match.file,offset:receipt.offset,quote:receipt.quote,receipt,sha256:await sha(canonical(receipt))};
}

function workedSources(declaration,values) {
  let remaining=declaration.slice("theorem anonymous_target ".length);
  const variables=[],conditions=[];
  while (remaining.startsWith("(")) {
    const m=/^\((v\d+(?: v\d+)*) : ([^()]+)\)\s*/.exec(remaining);
    if (!m) return null;
    if (["Nat","Int"].includes(m[2])) {
      for (const name of m[1].split(" ")) variables.push({name,type:m[2]});
    } else {
      if ((m[2].match(/\bv\d+\b/g)||[]).some(name=>!variables.some(v=>name===v.name))) return null;
      conditions.push("("+m[2]+")");
    }
    remaining=remaining.slice(m[0].length);
  }
  if (!remaining.startsWith(":") || !Array.isArray(values) || !values.length || values.length!==variables.length ||
      values.some((x,i)=>!Number.isSafeInteger(x)||Math.abs(x)>1000000||(variables[i].type==="Nat" && x<0))) return null;
  const binders=variables.map(v=>"("+v.name+" : "+v.type+")").join(" ");
  const header="import Std.Tactic\n\ntheorem AtlasWorked.assumptions : ∃ "+binders+", "+[...conditions,"True"].join(" ∧ ")+" := by\n";
  const witness="⟨"+[...values.map((x,i)=>"("+x+" : "+variables[i].type+")"),"by decide"].join(", ")+"⟩";
  const tactics=["rfl","assumption","decide","simp","omega","simp_all","grind"];
  const alternatives=tactics.map(t=>"    | ("+t+"; done)").join("\n");
  const body="  first\n"+alternatives+"\n    | (intros; first\n"+alternatives.replaceAll("    |","      |")+")";
  const test="    have candidate"+declaration.slice("theorem anonymous_target".length)+" := by\n"+body.split("\n").map(l=>"      "+l).join("\n");
  return {challenge:header+"  sorry\n",solution:header+"  fail_if_success\n"+test+"\n  exact "+witness+"\n"};
}

export async function checkedWorked(w,reading,values) {
  insist(w?.protocol==="atlas.arithmetic-instance/1","Unknown worked example format",409);
  if (w.status==="unsupported_values") return {protocol:w.protocol,status:w.status};
  insist(reading?.status==="read" && w.declaration_sha256===reading.declaration_sha256 &&
    ["verified","unverified"].includes(w.status) && hex(w.result_sha256) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(w.build),
    "Worked example is unbound",409);
  const expected=workedSources(reading.declaration,w.values);
  insist(expected && w.challenge===expected.challenge && w.solution===expected.solution &&
    (values ? canonical(values)===canonical(w.values) : w.values.every(x=>x===2)),"Worked example changed a premise, input or automation check",409);
  const result={protocol:w.protocol,status:w.status,declaration_sha256:w.declaration_sha256,values:w.values,...expected,build:w.build,result_sha256:w.result_sha256};
  if (w.status==="verified") {
    const r=w.receipt;
    const comparator=await comparatorFor(await fixedTheorem("AtlasWorked.assumptions",w.challenge));
    insist(r?.state==="checked" && r.theorem==="AtlasWorked.assumptions" && r.toolchain_image===standard.toolchain_image &&
      r.challenge_sha256===await sha(w.challenge) && r.solution_sha256===await sha(w.solution) &&
      hex(r.challenge_export_sha256) && hex(r.solution_export_sha256) && r.config_sha256===comparator.config_sha256 && (r.trusted_module_sha256??null)===null &&
      canonical(r.kernels)===canonical(["Lean","Nanoda"]),"Missing two-kernel worked example",409);
    result.receipt={state:r.state,theorem:r.theorem,kernels:r.kernels,toolchain_image:r.toolchain_image,challenge_sha256:r.challenge_sha256,solution_sha256:r.solution_sha256,challenge_export_sha256:r.challenge_export_sha256,solution_export_sha256:r.solution_export_sha256,config_sha256:r.config_sha256,trusted_module_sha256:null};
  }
  return result;
}

export async function priorQualification(env,proposal) {
  const p=proposal.target;
  const row=await first(env,`SELECT q.body AS question,d.body AS decision FROM revisions q JOIN revisions d ON d.seq=q.seq
    AND d.kind='review_decision' AND json_extract(d.body,'$.content.target.id')=q.id AND json_extract(d.body,'$.content.target.revision')=q.revision
    WHERE q.kind='question' AND q.id=? AND q.revision=?`,p.id,p.revision);
  if (!row) return null;
  const mission=JSON.parse(row.question).content.mission;
  const round=JSON.parse(row.decision).content.referee_round;
  const opening=round?.proof_opening;
  const item=mission?.milestones.find(m=>m.id===proposal.milestone.id);
  const c=opening?.checks.find(x=>x.milestone===item?.id);
  if (!item?.source_fidelity || item.formal_challenge?.profile!=="standard" || c?.worked_instance?.status!=="verified" ||
      c.blind_readback?.status!=="read" || c.status!=="closure_unestablished" ||
      c.challenge_sha256!==item.formal_challenge.sha256 || c.fidelity_sha256!==item.source_fidelity.sha256 ||
      !round.fidelity_confirmed || await sha(canonical(opening.checks))!==opening.sha256) return null;
  if (!c.prior_search || !round.prior_search_confirmed) return null;
  checkSearch(c.prior_search);
  insist(!await existingNativeProof(env,c),"A checked proof already exists in the Atlas register. Link that decision.",409);
  return {declaration_sha256:c.blind_readback.declaration_sha256,prior_search_sha256:await sha(canonical(c.prior_search)),mission:p,opening_sha256:opening.sha256,challenge_sha256:c.challenge_sha256,source_sha256:c.fidelity_sha256,
    worked_proof_sha256:c.worked_instance.receipt.solution_sha256};
}
