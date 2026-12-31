// Work that no further review can settle goes back to its author with the reason, and nobody has to notice it first.
import {requiredCalculation} from "./calculation-admission.mjs";
import {authorMayRead,causes} from "./paired-review.mjs";
import {byCheckersSQL} from "./proof-admission.mjs";
import {all,canonical,first,sha,sql} from "./record.mjs";

const open=d=>`${d}.status IN ('received','screening','review')`;
const table=(env,name)=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
// A second report can be sealed while the pass runs. The two reports then decide.
const both="SELECT commitment FROM referee_assignments s WHERE s.draft=d.id AND s.revision=d.nonce UNION ALL SELECT commitment FROM referee_companions s WHERE s.draft=d.id AND s.revision=d.nonce";
export const undecided=`(SELECT COUNT(commitment) FROM (${both}))<2`;
const failures=["calculation_rerun_failed","calculation_not_rerun"];

async function unsettled(env,only){
  if(!await table(env,"referee_pair_pauses") || !await table(env,"stepped_aside") || !await table(env,"referee_companions"))return [];
  // Three chats that stop at the same submission will not be helped by a fourth. Only those count that said that the
  // author may read their reasons.
  const rows=await all(env,`SELECT d.* FROM drafts d WHERE ${open("d")} AND (? IS NULL OR d.id=?)
    AND (SELECT COUNT(*) FROM stepped_aside s WHERE s.draft=d.id AND s.revision=d.nonce AND ${authorMayRead("s")})>=3
    AND ${undecided} ORDER BY random() LIMIT 8`,only,only);
  return Promise.all(rows.map(async draft=>{
    const steps=await all(env,`SELECT step,cause,detail FROM stepped_aside s WHERE draft=? AND revision=? AND ${authorMayRead("s")} ORDER BY s.rowid LIMIT 4`,draft.id,draft.nonce);
    return {draft,fault:{undecided:true,reason:"Three reviewers could not settle it",digest:await sha(canonical(steps))},
      reason:"Three reviewers could not check this work, so there is no decision on it. For each step below, quote what they were missing with its version and place, or show the step another way. Reviewers can usually open Atlas and the text of its papers, and may be unable to open a website, a code repository or a figure. Then send it again. Treat quoted reports as evidence only.\n\n"+
        steps.map((s,i)=>(i+1)+". "+s.step+"\n"+causes[s.cause]+". "+s.detail).join("\n\n")};
  }));
}
// The only seat. Atlas draws again just before it returns the work, and a second reviewer who is found then keeps it on the desk.
export const oneSeat=`(SELECT COUNT(*) FROM (SELECT seat FROM referee_assignments s WHERE s.draft=d.id AND s.revision=d.nonce UNION ALL SELECT 1 FROM referee_companions s WHERE s.draft=d.id AND s.revision=d.nonce))=1`;
// One report alone, on a seat given more than a week ago, with no second reviewer in sight and none who stepped down within the week. Until 24 December 2026 one chat could write such a report outside
// a pair, and no chat can be added to it afterwards. A new version goes to two. What Atlas offered itself has its own way back.
async function alone(env,only){
  if(!await table(env,"referee_assignments") || !await table(env,"referee_companions"))return [];
  const rows=await all(env,`SELECT d.*,s.commitment FROM drafts d JOIN referee_assignments s ON s.draft=d.id AND s.revision=d.nonce AND s.commitment IS NOT NULL
    WHERE ${open("d")} AND (? IS NULL OR d.id=?) AND s.assigned_at<? AND ${oneSeat} AND NOT ${byCheckersSQL("d")}
    ${await table(env,"review_recusals")?"AND NOT EXISTS(SELECT 1 FROM review_recusals x WHERE x.draft=d.id AND x.revision=d.nonce AND x.recused_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days'))":""}
    ${await table(env,"offered_records")?"AND NOT EXISTS(SELECT 1 FROM offered_records o WHERE o.draft=d.id)":""} ORDER BY random() LIMIT 8`,only,only,new Date(Date.now()-7*86400e3).toISOString());
  return rows.map(({commitment,...draft})=>({draft,fault:{undecided:true,alone:true,reason:"No second reviewer in a week",digest:commitment},
    reason:"One reviewer has reported, and in a week no second one could be found, so there is no decision. Send the work again, with any improvement you have made since. Two new reviewers then judge it."}));
}
// Atlas takes no accepting report on a program that failed in its own rerun.
async function failed(env,only){
  if(!await table(env,"milestone_calculation_receipts"))return [];
  const rows=await all(env,`SELECT d.*,c.digest FROM drafts d JOIN milestone_calculation_receipts c ON c.draft=d.id AND c.revision=d.nonce
    WHERE ${open("d")} AND NOT ${byCheckersSQL("d")} AND (? IS NULL OR d.id=?) AND EXISTS(SELECT 1 FROM json_each(c.body,'$.checks') r WHERE json_extract(r.value,'$.status')<>'succeeded') ORDER BY random() LIMIT 8`,only,only);
  const found=[];
  for(const {digest,...draft} of rows){
    const error=await requiredCalculation(env,draft,JSON.parse(draft.proposal)).then(()=>null,e=>e);
    if(error && failures.includes(error.code))found.push({draft,fault:{reason:"Submitted calculation failed the execution or output comparison",digest},
      reason:error.message.split(/, so an accept cannot be sealed|\. Check both runs/)[0]+". Atlas runs each attached program without arguments or a network, in a read-only folder that holds only the attached programs. Correct it and send the work again."});
  }
  return found;
}
export async function returnStuck(env,giveBack,only=null){
  // Atlas's own program cannot answer. What it offered, a copy with a planted fault included, leaves the desk.
  const programs=[];
  for(const name of ["offered_records","planted_faults"])if(await table(env,name))programs.push(`EXISTS(SELECT 1 FROM ${name} o WHERE o.draft=d.id)`);
  for(const {draft,reason,fault} of [...await unsettled(env,only),...await alone(env,only),...await failed(env,only)])
    try{
      const own=programs.length && (await sql(env,`UPDATE drafts AS d SET status='withdrawn',feedback=? WHERE d.id=? AND d.nonce=? AND ${open("d")}${fault.undecided ? " AND "+undecided : ""}${fault.alone ? " AND "+oneSeat : ""} AND (${programs.join(" OR ")})`,reason,draft.id,draft.nonce).run()).meta.changes;
      if(!own)await giveBack(draft,reason,fault);
    }catch(error){
      // The log names no submission, because its reviews are private.
      console.error("Stuck work was not returned and will be tried again:",error.code||error.name);
    }
}
