import {esc,field,form,heading,hidden,page} from "./views.mjs";
import {missionProposalPack} from "./mission-proposal-pack.mjs";
import {quotationLines} from "./quotations.mjs";

export const inviteSource='<label><input type="checkbox" name="invite_source" value="yes"> If I leave a revision unanswered for seven days, suggest the published source to other researchers. They can propose their own question. My draft and feedback stay private.</label>';

// Invert the proposal form, retaining the original search date and the exact
// dependency graph. Preview runs all ordinary source and feasibility checks.
export function missionInputs(p){
  const o=p.opportunity,s=o.prior_work_search;
  const d={target:p.new_source?"new":p.target.id,revision:p.target.revision,
    ...(p.new_source?{source:p.source,locator:p.locator}:{}),
    field:p.field,title:p.title,question:p.body,importance:o.importance,known:o.known_results.join("\n"),quotations:quotationLines(p.quotations),
    opportunity_class:o.opportunity_class,classification_basis:o.classification_basis,
    prior_searched_at:s.searched_at,prior_sources:s.sources.join("\n"),prior_queries:s.queries.join("\n"),
    prior_scope:s.scope,prior_conclusion:s.conclusion,first_action:o.first_action,
    distinguishing:o.distinguishing_result,prerequisites:o.prerequisites.join("\n"),resources:o.resources,
    attempts:(o.attempts||[]).join("\n"),deliverable:o.deliverable,review_criteria:o.review_criteria,limits:o.limits,
    related:(p.related||[]).map(x=>x.id).join("\n"),assistance:p.assistance,proposer_kind:p.proposed_by.kind,
    origin:p.origin,lens:p.lens||"",...(p.raised_by?{raised_by:p.raised_by.question}:{}),author_models:p.author_models?.join("\n")||"",
    effort:p.reported_ai?.map(x=>x.effort).join("\n")||""};
  if(p.proof_plan)Object.assign(d,{plan_target:p.proof_plan.target_milestone,plan_root:p.proof_plan.root});
  for(const [i,m] of p.milestones.entries()){
    const f=m.formal_challenge;
    const fields={title:m.title,task:m.task,evidence:m.evidence.join(", "),done:m.done_when,after:m.depends_on?.join(", ")||""};
    if(f)Object.assign(fields,{theorem:f.theorem,challenge:f.source,profile:f.profile,
      search_names:f.search_names?.join(", ")||"",example:f.example||"",
      fidelity:m.source_fidelity?JSON.stringify(m.source_fidelity.receipt):""});
    // A step can link definitions before its Lean statement is written.
    if(f || m.links?.length)fields.links=m.links?.map(l=>l.type+" "+l.id).join("\n")||"";
    for(const [k,v] of Object.entries(fields))d["milestone"+(i+1)+"_"+k]=v;
  }
  return d;
}
export async function reviseMission(edit,p){
  const pinned=["target","revision","proposer_kind","origin","source","locator","raised_by"];
  const title="Revise your mission proposal";
  return page(title,heading(title)+"<h2>Review feedback</h2><pre>"+esc(edit.feedback)+"</pre>"+
    "<p>Keep the original source. Correct or rebut each objection. Update the search date only if you repeated the search. Check your model and assistance disclosures.</p>"+
    form("mission-preview",hidden("revise",edit.id)+hidden("previous",edit.nonce)+
      hidden("proposal_pack_sha256",(await missionProposalPack(p.target)).sha256)+
      field("revision_response","How you addressed the objections",true)+
      Object.entries(missionInputs(p)).map(([k,v])=>pinned.includes(k)?hidden(k,v):
        field(k,k.replace(/^milestone(\d+)_/,"Milestone $1 · ").replaceAll("_"," "),true,v,false)).join("")+
      (p.new_source?"":inviteSource),"Preview revision"),200,{"cache-control":"private,no-store"});
}
