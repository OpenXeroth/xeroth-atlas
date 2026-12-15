import {z} from "zod";
import {query} from "./api.mjs";
import {assistedInput,attachmentLimits,fieldLimits,milestoneConsent} from "./assisted-milestone.mjs";
import {circleTask,isCircleCalculation} from "./circle-replay.mjs";
import {claimStatuses} from "./certificate-claim.mjs";
import {myCertificates} from "./contribution-certificates.mjs";
import {action} from "./desk.mjs";
import {milestoneDependencies} from "./milestone-dependencies.mjs";
import {readMilestonePack} from "./milestone-pack.mjs";
import {evidenceKinds,missionView} from "./missions.mjs";
import {all,demand,Failure,first} from "./record.mjs";
import {checkResult} from "./submission-check.mjs";
import {submissionHistory} from "./submission-history.mjs";

const open=new Set(["available","being_investigated"]);
const mission=/^urn:xeroth-atlas:question:[a-f0-9-]{36}$/;

// The researcher's assistant follows these from the connector's start prompt.
export const startInstructions=[
  "The researcher has said start. Work on Atlas research as their assistant, in this order.",
  "1. Call next_milestone. It picks an open milestone and returns the whole task. Call get_task with the same record, revision and milestone if you need to read it again.",
  "2. Read the whole task before you begin: the mission, what is already known, the sources, the prescribed inputs and examples, the reference values and tolerance, what counts as done, and every field limit.",
  "3. Do the work. Open each source you rely on. Keep a list of the sources you actually opened and the models you actually used. Do not report a source you did not open.",
  "4. If the task prescribes inputs, run any calculation on exactly those inputs, never on a similar or simplified set. Compare your output with the reference values within the stated tolerance.",
  "5. Call submit once per evidence kind. Put the evidence kind's pack_sha256 from the task in the call. Describe your real assistance and prior exposure in assistance, within its limit. If submit refuses, it returns a code, the field and the limit. Fix that field and call submit again.",
  "6. Call get_submission with the receipt's submission_id and read the Gemini check. The check report is one block of text: read it whole, from the first line to the last, and go through every objection in it.",
  "7. For each objection, either fix the work and call revise with the submission_id and the corrected fields, or state in your report why the objection does not apply. Atlas keeps the revision beside the original, checks it again, and returns a new receipt. Call get_submission again and read the new check the same way.",
  "8. Report to the researcher once: what you did, what you found, which sources you opened, the receipt, and the check's verdict. Use my_work to list their submissions. Never ask for or show a password, key or token.",
].join("\n\n");

const text=value=>({content:[{type:"text",text:typeof value==="string"?value:JSON.stringify(value)}],...(typeof value==="string"?{}:{structuredContent:value})});
function refusal(e){
  if(!(e instanceof Failure) || e.status>=500)throw e;
  // A refusal always has a fixed code, the field and the limit. Failures without their own use the status.
  const value=e.code ? {code:e.code,field:e.field,limit:e.limit} :
    {code:({401:"sign_in_required",403:"not_permitted",404:"not_found",409:"conflict",413:"too_large"})[e.status]||"refused",field:null,limit:null};
  return {isError:true,content:[{type:"text",text:JSON.stringify(value)}],structuredContent:value};
}
const guarded=run=>async(...args)=>{try{return await run(...args);}catch(e){return refusal(e);}};

async function taskText(env,{record,revision,milestone}){
  demand(typeof milestone==="string" && milestone,"milestone_required","milestone",null);
  const m=await openedMission(env,record,revision);
  const step=m.milestones.find(m=>m.id===milestone);
  demand(step,"milestone_unknown","milestone",null,404);
  const packs=[];
  for(const kind of step.evidence)packs.push(await readMilestonePack(env,{record,revision,milestone,evidence_kind:kind}));
  const lines=[
    "MISSION: "+m.title,m.statement,"",
    "KNOWN RESULTS",...(m.opportunity?.known_results||[]).map(x=>"- "+x),"",
    "SOURCES (open each one you rely on and record that you opened it)",...m.sources.map(s=>"- "+[s.url,s.locator].filter(Boolean).join(" — ")),"",
    "MILESTONE "+step.id+": "+step.title,step.task,"",
    "DONE WHEN",step.done_when,"",
  ];
  if(step.depends_on?.length)lines.push("EARLIER MILESTONES NEEDED: "+step.depends_on.join(", "),"");
  lines.push("PRESCRIBED INPUTS, EXAMPLES, REFERENCE VALUES AND TOLERANCE");
  const given=[];
  if(step.formal_challenge)given.push("Fixed Lean statement "+step.formal_challenge.theorem+":\n"+step.formal_challenge.source+(step.formal_challenge.worked_values?"\nWorked values: "+step.formal_challenge.worked_values.join(", "):""));
  if(isCircleCalculation(m.record,milestone,"calculation")){
    const c=circleTask();
    given.push(packs.find(p=>p.calculation_interface)?.calculation_interface||"",
      "Run your calculation on these prescribed inputs and no others. Atlas checks it on the same two examples and on one changed input.",
      ...c.examples.map(e=>e.name+": angles "+e.angles.join(", ")+"\n  reference loss "+e.expected_loss),
      "Tolerance: each submitted loss must match the reference within "+c.tolerance+" absolute.");
  }
  lines.push(...(given.length?given:["None beyond the task and the sources above."]),"");
  lines.push("EVIDENCE KINDS (submit one kind per call to submit)");
  for(const p of packs)lines.push("- "+p.body.evidence_kind+": "+evidenceKinds[p.body.evidence_kind]+"\n  "+p.body.instructions+"\n  pack_sha256: "+p.sha256+"\n  Required fields: "+p.body.output_schema.required.join(", "));
  lines.push("","FIELDS AND LIMITS (characters unless stated)",
    ...Object.entries(fieldLimits).map(([k,v])=>"- "+k+": at most "+v+(k==="author_models"?" in total, one model per line, at most 8 lines":"")),
    "- evidence: a public https link to the source or archive",
    "- attachment1_purpose and attachment1_text up to attachment"+attachmentLimits.count+": at most "+attachmentLimits.count+" files of "+attachmentLimits.bytes+" bytes each; purpose is one of "+attachmentLimits.purposes.join(", ")+"; put each file's exact text in its text field",
    "- Numerical collections and datasets are not accepted in any field. Keep them at an external archive and cite them.","",
    "PIN FOR submit: target "+m.id+", revision "+m.revision+", milestone "+step.id);
  return lines.join("\n");
}
async function openedMission(env,record,revision){
  demand(mission.test(record||""),"record_invalid","record",null);
  demand(/^[a-f0-9]{64}$/.test(revision||""),"revision_invalid","revision",64);
  const view=await query(env,"questions/"+encodeURIComponent(record)+"/revisions/"+revision,new URLSearchParams());
  demand(view.record?.revision===revision,"revision_unavailable","revision",null,404);
  return {...(await missionView(env,view)),record:view.record};
}

async function nextMilestone(env,researcher){
  const taken=new Set((await all(env,"SELECT json_extract(proposal,'$.target.id') AS id,json_extract(proposal,'$.milestone.id') AS milestone FROM drafts WHERE owner=? AND status<>'withdrawn' AND json_type(proposal,'$.milestone')='object'",researcher.id)).map(r=>r.id+" "+r.milestone));
  for(let after="",pages=0;pages<5;pages++){
    const found=await query(env,"questions",new URLSearchParams({limit:"50",...(after?{after}:{})}));
    for(const r of found.results){
      if(!open.has(r.status?.question_disposition))continue;
      const view=await query(env,"questions/"+encodeURIComponent(r.id),new URLSearchParams());
      const m=await missionView(env,view);
      for(const step of m.milestones){
        if(step.state!=="open" || taken.has(m.id+" "+step.id))continue;
        try{await milestoneDependencies(env,view.record,step.id);}catch(e){if(e instanceof Failure && e.code==="prerequisite_unmet")continue;throw e;}
        return {record:m.id,revision:m.revision,milestone:step.id};
      }
    }
    if(!(after=found.next))break;
  }
  demand(false,"no_open_milestone","milestone",null,404);
}

async function submit(env,researcher,args,via){
  const consent=await milestoneConsent(env,researcher.id);
  demand(consent?.enabled,"delegation_off","delegated_submission",null,403);
  const d=assistedInput({...args});
  return receipt(env,via,consent,d,await action(via.request,env,"preview",d,via.ctx));
}

// A correction goes through the desk's own revise path: the original stays on record and the new revision is checked again.
async function revise(env,researcher,{id,...args},via){
  const consent=await milestoneConsent(env,researcher.id);
  demand(consent?.enabled,"delegation_off","delegated_submission",null,403);
  const row=await first(env,"SELECT id,nonce,proposal FROM drafts WHERE id=? AND owner=?",String(id||""),researcher.id);
  demand(row,"submission_unknown","id",null,404);
  const was=JSON.parse(row.proposal),d=assistedInput({...args});
  demand(was.milestone,"submission_not_milestone","id",null);
  for(const [field,old] of [["target",was.target.id],["revision",was.target.revision],["milestone",was.milestone.id],["evidence_kind",was.milestone.evidence_kind]])
    demand(d[field]===old,"revision_pin_changed",field,null);
  // Sending the revision a second time finds the stored revision made from the one before it and returns its receipt.
  const earlier=await first(env,"SELECT nonce FROM draft_versions WHERE draft=? ORDER BY rowid DESC LIMIT 1",row.id);
  if(earlier){
    const again={...d,revise:row.id,previous:earlier.nonce};
    const found=await action(via.request,env,"preview",again,via.ctx).catch(e=>{if(e instanceof Failure && e.status===409)return null;throw e;});
    if(found?.data.preview===row.nonce)return receipt(env,via,consent,again,found);
  }
  const next={...d,revise:row.id,previous:row.nonce};
  return receipt(env,via,consent,next,await action(via.request,env,"preview",next,via.ctx));
}

async function receipt(env,via,consent,d,checked){
  const {data}=await action(via.request,env,"submit",{...d,preview:checked.data.preview,attest:"yes"},via.ctx,consent.grant_id);
  // The receipt holds only what a repeat of the same submission cannot change. Status is read with get_submission.
  const {id,status,...rest}=data;
  return {submission_id:id,receipt_fingerprint:checked.data.preview,receipt_url:new URL("/contributions/"+encodeURIComponent(id),via.origin).href,...rest,
    next:"Call get_submission with submission_id to read the Gemini check and the referees' outcome."};
}

async function getSubmission(env,researcher,id){
  const row=await first(env,"SELECT id,nonce,status,feedback,proposal,publication FROM drafts WHERE id=? AND owner=?",String(id||""),researcher.id);
  demand(row,"submission_unknown","id",null,404);
  const proposal=JSON.parse(row.proposal);
  const decision=row.publication && await first(env,`SELECT json_extract(r.body,'$.content.referee_round.verdict') AS verdict,json_extract(r.body,'$.content.target.id') AS record,json_extract(r.body,'$.content.target.revision') AS revision
    FROM revisions r JOIN publications p ON p.seq=r.seq WHERE p.id=? AND r.kind='review_decision' AND json_extract(r.status,'$.question_disposition') IS NULL LIMIT 1`,row.publication);
  const mine=(await myCertificates(env,researcher)).find(c=>c.draft===row.id);
  const claim=mine && (await claimStatuses(env,researcher)).get(mine.contribution);
  const earlier=await all(env,"SELECT nonce,proposal FROM draft_versions WHERE draft=? ORDER BY rowid",row.id);
  const revisions=[];
  for(const [i,v] of [...earlier.map(v=>({...v,status:"superseded"})),{nonce:row.nonce,proposal:row.proposal,status:row.status}].entries()){
    const p=JSON.parse(v.proposal);
    revisions.push({revision:i+1,current:v.nonce===row.nonce,title:p.title,gemini_check:await checkResult(env,{id:row.id,nonce:v.nonce,status:v.status},p)});
  }
  return {id:row.id,status:row.status,title:proposal.title,revisions,
    mission:proposal.milestone ? {record:proposal.target.id,revision:proposal.target.revision,milestone:proposal.milestone.id,evidence_kind:proposal.milestone.evidence_kind} : null,
    receipt_url:"/contributions/"+encodeURIComponent(row.id),
    gemini_check:await checkResult(env,row,proposal),
    referees:{outcome:decision?.verdict||null,status:row.status,note:row.feedback||null},
    certificate:mine ? {owed:true,contribution:mine.contribution,claim:claim?.status||"not_started",hold:mine.proof_award_hold||null,claim_at:"/my-certificates"} : {owed:false}};
}

export function researcherTools(server,env,researcher,via){
  const readOnly={readOnlyHint:true,idempotentHint:true,destructiveHint:false};
  const pin={record:z.string().optional(),revision:z.string().optional(),milestone:z.string().optional()};
  server.registerTool("next_milestone",{description:"Choose an open milestone whose earlier milestones are accepted and which you have not already submitted. Returns the whole task.",inputSchema:{},annotations:readOnly},
    guarded(async()=>text(await taskText(env,await nextMilestone(env,researcher)))));
  server.registerTool("get_task",{description:"Read one milestone's whole task as plain text: mission, known results, inputs, reference values, tolerance, sources, completion test, evidence kinds and every field limit.",inputSchema:pin,annotations:readOnly},
    guarded(async args=>text(await taskText(env,args))));
  server.registerTool("submit",{description:"Submit finished milestone work. Atlas validates and previews it, stores the exact bytes and returns the receipt. Sending the same work again returns the same receipt. Every refusal gives a code, the field and the limit.",
    inputSchema:z.object({target:z.string().optional(),revision:z.string().optional(),milestone:z.string().optional(),evidence_kind:z.string().optional(),pack_sha256:z.string().optional(),
      title:z.string().optional(),finding:z.string().optional(),method:z.string().optional(),limits:z.string().optional(),next:z.string().optional(),evidence:z.string().optional(),locator:z.string().optional(),
      assistance:z.string().optional(),author_models:z.string().optional()}).catchall(z.string()),annotations:{destructiveHint:false,idempotentHint:true}},
    guarded(async args=>text(await submit(env,researcher,args,via))));
  server.registerTool("revise",{description:"Send a corrected version of one of your own submissions, by id, with the same fields as submit. Atlas keeps it beside the original, runs the Gemini check on it and returns the new receipt. Sending the same revision again returns the same receipt. Every refusal gives a code, the field and the limit.",
    inputSchema:z.object({id:z.string().optional(),target:z.string().optional(),revision:z.string().optional(),milestone:z.string().optional(),evidence_kind:z.string().optional(),pack_sha256:z.string().optional(),
      title:z.string().optional(),finding:z.string().optional(),method:z.string().optional(),limits:z.string().optional(),next:z.string().optional(),evidence:z.string().optional(),locator:z.string().optional(),
      assistance:z.string().optional(),author_models:z.string().optional()}).catchall(z.string()),annotations:{destructiveHint:false,idempotentHint:true}},
    guarded(async args=>text(await revise(env,researcher,args,via))));
  server.registerTool("get_submission",{description:"Read one of your submissions: status, the Gemini check with its objections, every revision with its own check, the referees' outcome and any certificate owed.",inputSchema:{id:z.string().optional()},annotations:readOnly},
    guarded(async({id})=>text(await getSubmission(env,researcher,id))));
  server.registerTool("my_work",{description:"List every submission you have made, with its status.",inputSchema:{after:z.string().optional()},annotations:readOnly},
    guarded(async({after})=>{
      const {results,next}=await submissionHistory(env,researcher,after,100);
      return text({submissions:results.map(r=>({id:r.id,status:r.status,title:r.proposal.title,
        mission:r.proposal.target?.id,milestone:r.proposal.milestone?.id,evidence_kind:r.proposal.milestone?.evidence_kind,feedback:r.feedback||null})),next});
    }));
  server.registerPrompt("start",{description:"Start Atlas research work: take an open milestone through to a submitted receipt and one report."},
    ()=>({messages:[{role:"user",content:{type:"text",text:startInstructions}}]}));
}
