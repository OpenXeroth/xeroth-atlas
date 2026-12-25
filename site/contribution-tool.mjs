import {z} from "zod";
import {formFields} from "./review-desk.mjs";
import {action} from "./desk.mjs";
import {attachmentLimits,fieldLimits} from "./assisted-milestone.mjs";
import {demand,Failure} from "./record.mjs";

// Every kind of contribution the website accepts, apart from milestones (submit) and author
// correspondence, which involves people outside Atlas. The website form stays the only definition
// of the fields: this tool reads that form, so the two cannot drift apart.
const kinds={
  mission_proposal:{title:"Propose a mission",page:"/missions/propose",path:"mission-"},
  // A test, calculation or measurement of one's own about a public source, such as a field study. It names no task type.
  result:{title:"Report a result of your own about a public source",own:/^$/},
  source_claim:{title:"Record one claim from a paper",task:"1",own:/^claim_(conditions|definitions|units|regime|pack_sha256)$/},
  claim_check:{title:"Check one public claim",task:"claim_check",own:/^claim_(number|outcome|field)$/},
  reading_gap:{title:"Record a reading gap",task:"2",own:/^reading_/},
  lean_statement:{title:"State an accepted claim in Lean",task:"5",own:/^(lean_|worked_values$|statement_)/},
  counterexample:{title:"Disprove a fixed statement",task:"11",own:/^(counterexample_|disproof_)/},
  proof_port:{title:"Port an accepted proof",task:"13",own:/^(original_proof|port_)/},
  printed_number:{title:"Reproduce a printed number",task:"14",own:/^(printed_|reproduction_)/},
  measurement:{title:"Compare a claim with measured data",task:"16",own:/^measure/},
  error_report:{title:"Report an error in a record",task:"18",own:/^(error_|search_missing_)/},
  correction:{title:"Correct a confirmed error",task:"20",own:/^correction_/},
  prior_work:{title:"Search prior work for a record",task:"23",own:/^search_(?!missing_)/},
  explanation:{title:"Explain a record in plain English",task:"30",own:/^explanation_/},
  replication:{title:"Replicate an accepted result",task:"32",own:/^replication_/},
  challenge:{title:"Challenge an accepted result",task:"33",own:/^(challenge|error_)/},
  metadata:{title:"Correct metadata or attribution",task:"35",own:/^metadata_/},
  calculator:{title:"Build a calculator",task:"40",own:/^calculator_/},
};
export const contributionKinds=Object.keys(kinds);
const shared=/^(field|title|finding|method|evidence|locator|limits|next|builds_on|assistance|source_passage|revision_response|numeric_[a-z]+)$/;
const outside=/^(author_models|effort|contact|mode|preview|attest)$/;

// The form as the signed-in researcher would see it, read with this assistant's own key.
async function formFor(via,kind,{record,revision,submission_id,claim_number}){
  const k=kinds[kind];
  demand(!submission_id || !k.page,"use_revise","submission_id",null);
  const u=new URL(k.page||"/contribute",via.origin);
  if(submission_id)u.searchParams.set("revise",submission_id);
  else {
    if(record)u.searchParams.set("record",record);
    else if(!k.page)u.searchParams.set("record","new");
    if(revision)u.searchParams.set("revision",revision);
    if(claim_number)u.searchParams.set("claim_number",claim_number);
  }
  if(k.task)u.searchParams.set("task_type",k.task);
  const response=await via.page(new Request(u,{headers:via.request.headers}));
  const html=await response.text();
  demand(response.ok,"form_unavailable","record",null,response.status===404?404:409);
  const at=html.indexOf('action="/actions/'+(k.path||"")+'preview"');
  // The page offers a kind only where the record supports it.
  demand(at>=0 && (!k.task || html.includes('name="task_type" value="'+k.task+'"')),"kind_unavailable_for_record","kind",null,409);
  const {pins,fields}=formFields(html.slice(at,html.indexOf("</form>",at)));
  const belongs=n=>!outside.test(n) && !/^attachment\d_/.test(n) && (k.page || shared.test(n) || k.own.test(n));
  const fixed=Object.fromEntries(Object.entries(pins).filter(([n])=>k.page || k.own.test(n) || ["target","revision","revise","previous"].includes(n)));
  return {fixed,fields:fields.filter(f=>belongs(f.name))};
}

export function contributionTool(server,env,via,{guarded,text,model,effort,number,receipt}){
  server.registerTool("contribute",{description:"Make any contribution other than milestone work: propose a mission, report a result of your own, report or challenge an error, state a claim in Lean and so on. Call it with kind and record to get the exact fields for that record. Call it again with fields to submit. Atlas fills in its own fingerprints. For a returned submission send submission_id and the complete corrected fields. For a returned mission proposal use revise.",
    inputSchema:{kind:z.enum(contributionKinds),record:z.string().max(230).optional().describe("Atlas record ID. Omit to start from a new public source."),revision:z.string().regex(/^[a-f0-9]{64}$/).optional(),
      submission_id:z.string().uuid().optional(),claim_number:z.number().int().positive().optional().describe("For claim_check, the number from get_claim_checks."),fields:z.record(z.string(),z.string()).optional(),author_models:model.optional(),effort:effort.optional()},
    annotations:{destructiveHint:false,idempotentHint:true}},
    guarded(async({kind,record,revision,submission_id,claim_number,fields:sent,author_models,effort})=>{
      const k=kinds[kind],{fixed,fields}=await formFor(via,kind,{record,revision,submission_id,claim_number});
      if(!sent)return text({chat:await number(),kind,title:k.title,record:fixed.target||record||"new",revision:fixed.revision||null,
        fields:fields.filter(f=>!/^milestone([2-9]|10)_/.test(f.name)).map(f=>({name:f.name,label:f.label,required:f.required,...(f.options?{options:f.options}:{}),...(fieldLimits[f.name]?{limit:fieldLimits[f.name]}:{})})),
        ...(k.page?{milestones:"Give two to ten. Repeat the milestone1 fields as milestone2, milestone3 and so on."}:{attachments:"Optional: attachment1_purpose ("+attachmentLimits.purposes.join(", ")+") and attachment1_text, up to "+attachmentLimits.count}),
        next:"Call contribute again with the same kind and record, plus fields, author_models and effort."});
      for(const name of Object.keys(sent))
        demand(fields.some(f=>f.name===name) || !k.page && /^attachment[1-6]_(purpose|text)$/.test(name) || k.page && /^milestone(?:[1-9]|10)_[a-z_]+$/.test(name),"field_unknown",name,null);
      for(const f of fields)demand(!f.options || !sent[f.name] || f.options.includes(sent[f.name]),"field_choice_invalid",f.name,null);
      const d={...(k.page?{proposer_kind:"agent"}:{mode:"investigation",...(k.task?{task_type:k.task}:{})}),...sent,...fixed,author_models,effort};
      const checked=await action(via.request,env,(k.path||"")+"preview",d,via.ctx);
      return text(await receipt(d,checked,(k.path||"")+"submit"));
    }));
}
