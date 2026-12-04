import pack from "../schemas/calculation-review-pack-v1.json" with {type:"json"};
import {canonical, insist, sha, words} from "./record.mjs";
import {assigned} from "./referee-round.mjs";
import {stagedAttachment} from "./attachments.mjs";
import {accrueService, codeStore, publishServiceCredits, sealedServiceManifest} from "./review-service-store.mjs";
export const calculationReviewPack = async () => ({body:pack,sha256:await sha(canonical(pack))});
export async function codeReviewInput(env,account,draft,p,d) {
  if (!p.printed_number || (!p.code_review_version && !d.review_code_sha256)) return null;
  const programs=p.artifacts.filter(f=>f.purpose==="calculation");
  insist(programs.length===1 && programs[0].sha256===d.review_code_sha256,"Select the complete program from this draft revision",409);
  insist(await assigned(env,draft.id,draft.nonce,account.id),"This revision is not assigned to you",403);
  const file=programs[0],raw=await stagedAttachment(env,draft.owner,file);
  const lines=new TextDecoder("utf-8",{fatal:true}).decode(raw).split(/\r?\n/);
  const line=Number(d.review_code_line), quote=String(d.review_code_quote??"").trim();
  insist(Number.isInteger(line) && line>0 && line<=lines.length && quote && lines[line-1].trim()===quote,
    "Quote the complete numbered source line that you inspected",409);
  insist(["computed","hard_coded","inconclusive"].includes(d.code_conclusion),"Classify how the program obtains its result");
  insist(d.verdict!=="accept" || d.code_conclusion==="computed","Accepting a reproduction requires code that computes the cited quantity",409);
  insist(["executed","source_inspection"].includes(d.code_check_method),"Identify how the changed-input check was performed");
  const subject=await sha(canonical([pack.version,p.target,file.sha256]));
  const test={subject,program:file.sha256,line,line_sha256:await sha(lines[line-1]),conclusion:d.code_conclusion,method:d.code_check_method,
    input:words(d.code_changed_input,"changed input and units",1200),expected:words(d.code_expected,"independently expected output",1200),
    observation:words(d.code_observed,"observed output or exact source-level consequence",2400)};
  return {test,source:{subject,target:p.target,program:file.sha256,field:p.field}};
}
export const accrueCodeReview=(env,draft,account,s,seal)=>accrueService(env,codeStore,draft,account,s,seal,s.subject,s.subject);
const edge=s=>({...s.target,type:"cites",role:"scientific claim examined in calculation code review"});
export const publishCodeReviews=(env,draft=null)=>publishServiceCredits(env,codeStore,draft,(s,a)=>{
  const t=a.code_review_test;
  insist(t?.subject===s.subject && t.program===s.program && t.line>0 && t.line_sha256 && t.input && t.expected && t.observation,
    "The sealed code review has different source evidence",503);
},async(row,a,s)=>{
  const service={task_type:15,target:s.target,program:s.program,scope:await sha(canonical([pack.version,row.reviewer,s.subject])),
    field:row.field,assessment:row.commitment,submitted_at:row.granted_at,pack_sha256:(await calculationReviewPack()).sha256};
  const content={title:pack.title,body:"The assigned referee examined the calculation and checked how its output depends on the stated inputs.",
    authors:[{name:a.credit,role:"calculation referee"}],contributors:[],created_at:row.granted_at,sources:[],relations:[edge(s)],artifacts:[],
    supersedes:[],licensing:"CC-BY-4.0",field:row.field,provenance:{origin:"native_atlas",snapshot:row.commitment,locator:"Sealed calculation code review",
    tool_version:pack.version,assistance:"Recorded from the assigned referee's sealed report."},method:pack.requirements[0],outcome:"The referee completed a code review.",
    limits:"The calculation and any resulting scientific decision have separate records.",next_inference:"Check the source claim and its accepted reproductions.",calculation_review:service};
  return {content,contribution:await sha(canonical([pack.version,row.commitment]))};
});
export async function codeServiceManifest(row,record) {
  const s=record.content.calculation_review;
  return sealedServiceManifest(row,record,pack,s,"calculation referee",[edge(s)]);
}
