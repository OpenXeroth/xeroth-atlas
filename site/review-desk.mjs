import {sourceNotices} from "./missions.mjs";
import {versionLine,versionsOf} from "./submission-history.mjs";
import {reportNotices} from "./error-report.mjs";
import {computedNumbers,numberLines} from "./computed-numbers.mjs";
import {quotedLines,quotedWords} from "./quoted-words.mjs";
import {saysOf} from "./quotations.mjs";
import {reviewPage} from "./review-queue.mjs";
import {causes,teamRoute} from "./paired-review.mjs";
import {effortField} from "./ai-disclosure.mjs";
import {correctionNote} from "./review-report.mjs";
import {probeLimit,probes} from "./report-parts.mjs";
import {missionTask,missionReviewPack,originalTerms} from "./mission-review.mjs";
import {needsComparison,tested} from "./statement-checks.mjs";
import {statementReport} from "./formal-statement.mjs";
import {meanings} from "./target-disproof.mjs";
import {replicationReviewForm} from "./independent-replication.mjs";
import {measurementReviewForm} from "./measurement.mjs";
import {fixedTerms} from "./evidence-context.mjs";
import {jobReview} from "./jobs.mjs";
import {plantedShow} from "./planted-faults.mjs";
import {reportNotice,savedOutputs} from "./saved-output.mjs";
import {selectionStates,outcomeStates} from "./question-review.mjs";
import {enrolment} from "./referee-enrolment.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {isReferee} from "./referee-fields.mjs";
import {query} from "./api.mjs";
import {all,first,insist} from "./record.mjs";
import {activityFor,shortTime} from "./desk-activity.mjs";
import {dl,entry,esc,field,form,heading,hidden,link,page,pre,prerequisiteChecks,richText,url} from "./views.mjs";

const privately={"cache-control":"private,no-store"};
const choices=values=>values.map(v=>'<option value="'+esc(v)+'">'+esc(v.replaceAll("_"," "))+'</option>').join("");
function codeAssessmentFields(d) {
  const file=d.proposal.printed_number.file;
  return link("/api/v1/task-packs/calculation-review","Read the code referee instructions")+" · "+
    link("/draft-files/"+url(d.id)+"/"+file,"Open the complete calculation program")+hidden("review_code_sha256",file)+
    field("review_code_line","Number of the source line connecting the input to the output")+
    field("review_code_quote","Quote that complete line",true)+
    '<label>Source conclusion<select name="code_conclusion" required><option value="">Choose</option><option value="computed">Computed from inputs</option><option value="hard_coded">Copied or hard-coded</option><option value="inconclusive">Inconclusive</option></select></label>'+
    '<label>How did you check the changed input?<select name="code_check_method" required><option value="">Choose</option><option value="executed">Executed the control</option><option value="source_inspection">Inspected the source</option></select></label>'+
    field("code_changed_input","Changed input and units",true)+field("code_expected","Independently expected output",true)+
    field("code_observed","Observed output or source-level consequence",true);
}
function fidelityFields(d,pack) {
  const checked=d.proof_opening.filter(c=>tested(c) && (d.proposal.formal_statement || d.proposal.milestones?.find(m=>m.id===c.milestone)?.source_fidelity));
  if(!checked.length || d.round?.senior_assignment)return "";
  return '<fieldset><legend>Statement fidelity assessment</legend>'+link("/api/v1/task-packs/fidelity-review","Read the fidelity referee instructions")+
    hidden("fidelity_pack",pack.sha256)+'<label>Statement examined<select name="fidelity_milestone">'+(d.proposal.formal_statement?'':'<option value="">General mission review</option>')+
    checked.map(c=>'<option value="'+esc(c.milestone)+'">'+esc(c.theorem)+'</option>').join("")+'</select></label>'+
    (d.contributor_readings?.length ? d.contributor_readings.map(r=>'<details><summary>Contributor translation</summary>'+dl({reading:r.report.reading,assumptions:r.report.assumptions,conclusion:r.report.conclusion,limits:r.report.limits})+
      '<label><input type="radio" name="contributor_reading" value="'+esc(r.digest)+'"> I used this contributor’s translation in my comparison</label></details>').join("")+
      '<label><input type="checkbox" name="reading_faithful" value="yes"> The selected translation faithfully describes the Lean statement</label>' : '')+
    field("fidelity_assumptions","Compare the assumptions and quantifiers with the passage or the step it stands for",true,"",false)+
    field("fidelity_conclusion","Compare conclusions and identify any change of scope",true,"",false)+'</fieldset>';
}
function missionAssessmentFields(p) {
  const proposal=missionTask(p)===24;
  const select=(name,label,values)=>'<label>'+esc(label)+'<select required name="'+name+'">'+
    values.map(([value,text])=>'<option value="'+esc(value)+'">'+esc(text)+'</option>').join("")+'</select></label>';
  const search=p.opportunity?.prior_work_search;
  return (p.original_proposal?"<p>"+esc(originalTerms)+"</p>":"")+link("/api/v1/task-packs/"+(proposal?"proposal":"milestone")+"-review","Read the mission referee instructions")+
    hidden("review_input_pack",proposal?p.proposal_pack_sha256:p.milestone.pack.sha256)+
    (proposal ? select("review_milestone","Milestone checked",p.milestones.map(m=>[m.id,m.title+" — "+m.done_when]))+
      select("review_prior_source","Prior-work source checked",search.sources.map(s=>[s,s]))+
      select("review_prior_query","Search query checked",search.queries.map(q=>[q,q])) :
      hidden("review_milestone",p.milestone.id)+"<p>"+esc(p.milestone.pack.body.completion_test)+"</p>");
}
// The one definition of what a referee must send. The website shows it as a form and the
// connector lists the same fields, so an assistant can complete anything a person can.
export function assessmentForm(d,a,fidelityPack){
  return hidden("draft", d.id) +
    hidden("proposal_sha", d.nonce) +
    (isReferee(a) && d.proposal.prior_work ? hidden("search_sha256",d.proposal.prior_work.sha256)+d.proposal.prior_work.queries.map(q=>link("/prior-work?"+new URLSearchParams({q:q.query,checkpoint:q.checkpoint}),q.query)).join(" · ")+
    (d.proposal.prior_work.review_method ? field("search_replay","Receipt from your assigned rerun") : "")+
    field("search_assessment","Assess the coverage of the rerun searches and any omitted work",true) : "")+
    (isReferee(a) && d.proposal.printed_number ? codeAssessmentFields(d) : "") +
    (isReferee(a) && missionTask(d.proposal) ? missionAssessmentFields(d.proposal) : "") +
    (d.round?.founding_ruling ? "<p>You are resolving a split between your own assistants. Your decision will be labelled as a founding ruling, not independent adjudication.</p>" : d.round?.senior_assignment ? link("/api/v1/task-packs/senior-review","Read the senior adjudication task") : "")+
    (isReferee(a) && d.proposal.author_response ? hidden("response_sha256",d.proposal.author_response.sha256)+dl(d.proposal.author_response)+
    field("response_comparison","Check the wording, author’s recorded role and release permission",true,"",false) : "")+
    (isReferee(a) && d.proposal.metadata_correction ? hidden("metadata_sha256",d.proposal.metadata_correction.sha256)+
    dl({field:d.proposal.metadata_correction.field,before:d.proposal.metadata_correction.before,proposed:d.proposal.metadata_correction.value})+
    field("metadata_comparison","Compare the current value and the proposed correction",true,"",false)+field("metadata_source_check","Identify the primary source evidence you checked",true,"",false) : "")+
    (isReferee(a) && d.proposal.scientific_correction ? hidden("correction_sha256",d.proposal.scientific_correction.sha256)+
    field("correction_comparison","Compare the replacement with the original passage and the confirmed error",true,"",false)+field("correction_check","Show your independent check of the replacement",true,"",false)+
    field("correction_scope","Account for any change to assumptions and conditions",true,"",false) : "")+
    (isReferee(a) && d.proposal.scientific_challenge ? dl(d.proposal.scientific_challenge)+hidden("challenge_sha256",d.proposal.scientific_challenge.sha256)+field("challenge_review","Independently check the effect on the original conclusion",true,"",false) : "")+
    (isReferee(a) && d.proposal.error_report ? hidden("error_sha256",d.proposal.error_report.sha256)+link("/api/v1/task-packs/error-review","Read the independent error referee instructions (task 19)") +
    '<label>Conclusion on the allegation. Accept needs confirmed, reject needs one of the others<select name="error_outcome"><option value="">Choose</option><option>confirmed</option><option>refuted</option><option>unresolved</option><option>duplicate</option></select></label>'+
    (d.proposal.error_report.counterexample ? "<h3>The counterexample in Lean</h3>"+pre(d.proposal.error_report.counterexample.source)+field("error_lean","Say what each condition of this Lean statement means, and where the source prints it. Name any condition that was added, dropped or changed",true,"",false) : "")+
    field("error_check","Independent check of the exact claim and its assumptions",true,"",false)+field("error_alternative","Strongest alternative explanation and your finding",true,"",false)+field("error_prior","Earlier reports you checked",true,"",false) : "")+
    (isReferee(a) && (d.proposal.source_claim || d.proposal.reading_gap) ? "<p>Your assessment is recorded separately from the result. Live certificate issuance is off. The public receipt identifies the paper, source passage and sealed assessment. Your private assessment text stays in the desk.</p>" : "")+
    (isReferee(a) && d.proposal.target_disproof ? hidden("disproof_sha256",d.disproof_sha256)+'<label>What does the disproof mean? (needed to accept)<select name="disproof_meaning"><option value="">Choose</option>'+
      Object.entries(meanings).map(([k,v])=>'<option value="'+k+'">'+esc(v)+"</option>").join("")+"</select></label>"+
      field("disproof_comparison","Compare the Lean statement again with the passage or the step it stands for, condition by condition. Say which of the two is false",true,"",false) : "")+
    (isReferee(a) && d.proposal.proof_plan ? hidden("plan_sha256",d.proposal.proof_plan.sha256)+pre(d.proposal.proof_plan.steps)+field("plan_comparison","Check how each lemma contributes to the fixed target",true,"",false) : "")+
    (isReferee(a) && d.proposal.replication ? replicationReviewForm(d.proposal.replication) : "")+
    (isReferee(a) && d.proposal.measurement ? measurementReviewForm(d.proposal.measurement) : "")+
    (isReferee(a) && d.proposal.claim_check ? hidden("checked_claim",d.proposal.claim_check.number)+
      "<p>Compare the statement with the cited version, assumptions and evidence. Explain whether the reported conclusion follows.</p>"+dl(d.proposal.claim_check) : "")+
    (isReferee(a) && d.proposal.explanation ? hidden("explanation_sha256",d.proposal.explanation.sha256)+
    field("explanation_comparisons","Compare each paragraph with its source. Give one comparison per line.",true,"",false)+
    field("explanation_scope","Check scientific scope, missing conditions and readability",true,"",false) : "")+
    (isReferee(a) && d.proposal.experiment ? field("source_code_comparison","Compare the registered prediction, protocol, code and both observations. Explain any contrary outcome and limitations.",true,"",false) : "")+
    (isReferee(a) && d.proposal.printed_number ? field("source_code_comparison","Read every line of the submitted program. Compare the inputs and units to the paper and give your independent recalculation or changed-input check.",true,"",false) : "")+
    (isReferee(a) && d.proposal.proof_review_version && d.proof_replay_sha256 ? hidden("proof_replay_sha256",d.proof_replay_sha256) : "")+
    (isReferee(a) && d.legacy_reports ? '<label><input type=checkbox name=output_confirmation value="'+esc(d.legacy_reports.digest)+'">'+esc(reportNotice(d.legacy_reports)+(d.legacy_reports.note?" "+d.legacy_reports.note:""))+"</label>" : "")+
    (isReferee(a) && d.calculation_replay ? hidden("calculation_sha256",d.calculation_replay.digest)+"<p>Review the calculation source and compare its isolated output with the claimed quantity, units and printed precision. Record your comparison under evidence inspected.</p>" : "")+
    (isReferee(a) && d.proposal.reading_gap ? hidden("reading_gap_sha256",d.proposal.reading_gap.sha256)+
    field("reading_test","Test the stated limit against the figure, notation or cited material. Record what you found.",true)+
    field("reading_prior_search","Which earlier reports did you check for the same gap?",true) : "")+
    (isReferee(a) && d.proposal.source_claim ? hidden("claim_sha256",d.proposal.source_claim.sha256)+
    field("claim_comparison","Compare the single claim, conditions, units, definitions and regime against the source.",true)+
    field("claim_prior_search","List earlier records checked. Does the claim repeat or split a previous assertion?",true) : "")+
    (isReferee(a) && d.proposal.gap_resolution ?
    hidden("resolution_sha256",d.proposal.gap_resolution.sha256)+field("resolution_test",
    "Check both revisions. Did this completion use new material, or was the original task already possible?",true) : "")+
    (isReferee(a) && d.proposal.gap ? hidden("gap_sha256",d.proposal.gap.sha256)+
    field("gap_test","Record the result of your test. "+d.proposal.gap.review_test,true) : "")+
    (isReferee(a) && needsComparison(d.proof_opening)
    ? hidden("readback_sha256",d.proof_opening_sha)+fidelityFields(d,fidelityPack)+(d.proof_opening.some(c=>c.prior_search) ?
    '<label><input type="checkbox" name="prior_search_confirmed" value="yes"> I checked the Atlas and Formalpedia search results and the researcher’s prior-work search. Detail any close match in the comparison below.</label>' : "")+
      '<label><input type="checkbox" name="fidelity_confirmed" value="yes"> The Lean statement says what it stands for. No condition was added, dropped or changed, apart from those I name below.</label>'+field("source_comparison","Compare the Lean statement and its blind reading with the passage or the step. Name every change of assumptions or conclusion.",true)
    : "") +
    (isReferee(a) ? '<label>Verdict<select name=verdict required><option value="">Choose a verdict</option><option value=accept>Accept</option><option value=reject>Reject</option><option value=correct_text>Accept once a quoted sentence is corrected</option><option value=cannot_judge>I cannot settle one step</option></select></label>'+
      "<details><summary>If a sentence beside the finding is wrong</summary>"+field("wrong_sentence","The wrong sentence, copied exactly from the method, limits, next step or an attached explanation",true,"",false)+field("wrong_because","Why it is wrong",true,"",false)+"</details>"+
      "<details><summary>If you cannot settle one step</summary>"+field("step","The exact step",false,"",false)+'<label>Why<select name=cause><option value="">Choose</option>'+Object.entries(causes).map(([k,v])=>'<option value="'+k+'">'+esc(v)+"</option>").join("")+"</select></label><p>Give the detail under your reasons below. This is not a vote. The seat goes to another referee. If three reviewers stop and each lets the author read this, the work goes back to its author with their steps and details. Otherwise the author does not see yours.</p><label><input type=checkbox name=author_may_read value=yes> The author may read my step and detail. Atlas passes them on word for word and adds no name, so I wrote nothing in them that says who I am.</label></details>"+
      Object.entries(probes).map(([k,v])=>field(k,v,true,"",false).replace("<textarea",'<textarea maxlength="'+probeLimit+'"')).join("") : "") +
    field("reason", isReferee(a) ? "What you checked, what you found and why. Up to 8,000 characters on this form. If both referees reject the work, the reasons go to the author and are published without the author’s name. They can also go to the author when the two reports disagree. Leave out personal details." : "Assessment", true).replace("<textarea",'<textarea maxlength="8000"') +
    (isReferee(a) ? "" : field("inspected", "Evidence inspected", true)) +
    (isReferee(a) ?
    field("reviewer_models","Models used for this review, one per line (leave empty if you used none)",true,"",false) + effortField + "<p>You take responsibility for the verdict submitted under your name.</p>" :
    '<label>Review basis<select name=basis><option value=operator>Operator check</option><option value=self>Self-check</option><option value=unknown>Unknown</option></select></label>');
}
// Read the fields back from our own markup. Hidden values pin the evidence; the rest are answers.
const attribute=(tag,name)=>{const m=new RegExp("(?:^|\\s)"+name+"=(?:\"([^\"]*)\"|([^\\s>]+))").exec(tag);return m?plain(m[1]??m[2]):null;};
const plain=s=>s.replaceAll("&lt;","<").replaceAll("&gt;",">").replaceAll("&quot;",'"').replaceAll("&#39;","'").replaceAll("&amp;","&");
const words=html=>plain(html.replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim();
export function formFields(html){
  const pins={},fields=[];
  for(const m of html.matchAll(/<(input|textarea|select)\b([^>]*)>/g)){
    const [,element,tag]=m,name=attribute(tag,"name"),type=element==="input"?attribute(tag,"type")||"text":element;
    insist(name,"A review field has no name",503);
    if(type==="hidden"){pins[name]=attribute(tag,"value");continue;}
    const known=fields.find(f=>f.name===name);
    if(type==="radio" && known){known.options.push(attribute(tag,"value"));continue;}
    const named=new RegExp('<label for="'+name+'">([\\s\\S]*?)</label>').exec(html);
    const wrapped=html.lastIndexOf("<label>",m.index),closed=html.lastIndexOf("</label>",m.index);
    const choice=["checkbox","radio"].includes(type);
    const label=named?words(named[1]):choice?words(html.slice(m.index+m[0].length,html.indexOf("</label>",m.index))):wrapped>closed?words(html.slice(wrapped,m.index)):name;
    const options=choice?[attribute(tag,"value")]:element==="select"?
      [...html.slice(m.index,html.indexOf("</select>",m.index)).matchAll(/<option([^>]*)>([^<]*)/g)].map(([,o,text])=>attribute(o,"value")??plain(text)).filter(Boolean):null;
    fields.push({name,label,required:/(?:^|\s)required(?:\s|=|$)/.test(tag),options});
  }
  return {pins,fields};
}

const KINDS=[["error_report","Error report"],["source_claim","Claim from a paper"],["reading_gap","Reading gap"],["gap_resolution","Gap resolution"],["gap","Obstacle report"],
  ["proof_plan","Proof plan"],["prior_work","Prior-work search"],["replication","Replication"],["measurement","Measurement"],["author_response","Author response"],
  ["metadata_correction","Metadata correction"],["scientific_correction","Correction"],["scientific_challenge","Challenge"],["explanation","Explanation"],
  ["target_disproof","Disproof"],["formal_statement","Lean statement"],["calculator","Calculator"],["proof_port","Proof port"],["printed_number","Printed number"],["job","Task from the map"]];
export function kindOf(p){
  if(missionTask(p)===24)return "Mission proposal";
  const special=KINDS.find(([k])=>p[k]);
  if(special)return special[1];
  const step=p.milestone;
  return step ? ({argument:"Argument",calculation:"Calculation",counterexample:"Counterexample",lean_proof:"Lean proof",literature:"Literature search",experiment:"Experiment"}[step.evidence_kind]||String(step.evidence_kind).replaceAll("_"," "))+" for "+step.id : p.mode==="question"?"Question":"Finding";
}
// Atlas's own mechanical checks in a few words. "ok" is false when they prevent an accept.
export function checkSummary(d){
  const calc=d.calculation_replay?.receipt;
  if(calc){
    const p=d.proposal, saved=p.milestone&&!p.experiment&&!p.printed_number?savedOutputs(calc):[];
    const runs=calc.checks.filter(c=>!saved.includes(c.file)&&!d.legacy_reports?.files.includes(c.file));
    const good=runs.filter(c=>c.status==="succeeded"&&c.exit===0&&d.calculation_replay.excerpts?.[c.file]?.repeatability?.status!=="run failed").length;
    if(!good||good!==runs.length)return {ok:false,text:good+" of "+runs.length+" programs ran successfully. Atlas refuses an accept."};
    if((p.printed_number&&calc.comparison?.outcome!==(p.printed_number.expected||"matches")) ||
       (p.calculation_replay&&calc.calculation_replay?.outcome!=="matches") ||
       (p.experiment&&!["prediction_supported","prediction_contradicted"].includes(calc.experiment?.outcome)))
      return {ok:false,text:"The required comparison failed. Atlas refuses an accept."};
    if(d.legacy_reports)return {ok:null,text:"Inspect and confirm legacy output before accepting"};
    return {ok:true,text:"Program ran"+(saved.length?", saved output matches":"")};
  }
  if(d.proof_replay)return d.proof_replay.objections?.length?{ok:false,text:"Lean proof failed"}:{ok:true,text:"Lean proof checked"};
  if(d.proof_opening)return {ok:null,text:"Lean statement checks ready"};
  if(d.proposal.job && !d.proposal.printed_number && d.proposal.artifacts?.length)return {ok:null,text:"Atlas has not run the attached programs"};
  if((d.proposal.artifacts||[]).some(x=>x.purpose==="calculation")||d.proposal.proof_review_version)return {ok:null,text:"Atlas check pending"};
  if((d.proposal.artifacts||[]).some(x=>x.purpose==="proof"))return {ok:null,text:"The Lean file has not been run"};
  return {ok:null,text:"None needed"};
}
export function stateOf(d,a){
  if(a.role==="editor" && d.feedback?.startsWith("Editor decision needed."))return {group:"assessed",text:"Editor decision needed"};
  if(!isReferee(a))return {group:d.assessment?"assessed":"open",text:d.round?.outcome||d.status.replaceAll("_"," ")};
  if(d.paired)return {group:"paired",text:d.round?.outcome||"With your assistants"};
  if(d.round?.founding_ruling)return {group:"open",text:"Resolve your assistants’ split"};
  if(!d.assessment)return {group:"open",text:d.round?.senior_assignment?"Your ruling on a split":"Needs your verdict"};
  return {group:"sealed",text:({"awaiting verdicts":"Waiting for the other referee","senior review required":"Split. A senior referee decides"})[d.round?.outcome]||
    (d.round?.outcome?"Both referees sealed: "+d.round.outcome:"Sealed")};
}
const verdictMark=(v,body)=>v?'<span class="verdict '+(v==="accept"?"yes":"no")+'">'+(v!=="accept"?"Reject":body?.corrections?"Accept after a correction":"Accept")+"</span>":"";
const modelText=body=>(body?.reported_ai||[]).map(x=>x.model+" · "+x.effort).join(", ");
const submissionUrl=id=>"/review-desk/submissions/"+url(id);

async function missionTitles(env,drafts){
  const ids=[...new Set(drafts.filter(d=>d.proposal.milestone).map(d=>d.proposal.target.id))];
  const rows=ids.length?await all(env,"SELECT r.id,r.title FROM heads h JOIN revisions r USING(id,revision) WHERE r.id IN (SELECT value FROM json_each(?))",JSON.stringify(ids)):[];
  return new Map(rows.map(r=>[r.id,r.title]));
}
async function sealTimes(env,drafts){
  if(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_activity'"))return new Map();
  const ids=drafts.map(d=>d.assessment?.id).filter(Boolean);
  const rows=ids.length?await all(env,"SELECT fingerprint,received_at FROM ai_activity WHERE fingerprint IN (SELECT value FROM json_each(?))",JSON.stringify(ids)):[];
  return new Map(rows.map(r=>[r.fingerprint,r.received_at]));
}
function queueTable(drafts,a,titles,times){
  return '<div class=desk-scroll><table class=desk-table><thead><tr><th>Submission<th>Type<th>Atlas check<th>Your review<th>Model and effort<th>State</tr></thead><tbody>'+
    drafts.map(d=>{
      const p=d.proposal,check=checkSummary(d),body=d.assessment?.body,when=times.get(d.assessment?.id);
      return "<tr><td>"+link(submissionUrl(d.id),p.title||"Untitled")+(titles.get(p.target.id)&&p.milestone?"<div class=dim>"+esc(titles.get(p.target.id))+"</div>":"")+
        "<td class=nowrap>"+esc(kindOf(p))+'<td class="'+(check.ok===false?"desk-bad":"nowrap")+'">'+esc(check.text)+
        "<td>"+(verdictMark(body?.verdict,body)||(body?"Recorded":"—"))+(when?'<div class="dim nowrap">'+esc(shortTime(when))+"</div>":"")+
        '<td class=nowrap>'+(esc(modelText(body))||"—")+"<td>"+esc(stateOf(d,a).text)+"</tr>";
    }).join("")+"</tbody></table></div>";
}
export async function deskPage(env,a,sp){
  const {results:drafts,next}=await reviewPage(env,a,true,sp.get("draft_after")||"");
  const referee=isReferee(a),groups={open:[],paired:[],sealed:[],assessed:[]};
  for(const d of drafts)groups[stateOf(d,a).group].push(d);
  const [titles,times]=[await missionTitles(env,drafts),await sealTimes(env,drafts)];
  const blocked=groups.open.filter(d=>checkSummary(d).ok===false).length;
  const section=(title,list,empty)=>list.length||empty?"<h2>"+esc(title)+' <span class=desk-count>'+list.length+"</span></h2>"+(list.length?queueTable(list,a,titles,times):"<p>"+esc(empty)+"</p>"):"";
  const more=next?"<p>"+link("/review-desk?draft_after="+url(next)+(sp.has("after")?"&after="+url(sp.get("after")):""),"More submissions")+"</p>":"";
  const questions=a.role==="editor"?await query(env,"questions",new URLSearchParams({limit:"24",after:sp.get("after")||""})):null;
  return page("Review desk",'<div class=desk>'+heading("Review desk")+
    '<p class=desk-nav>'+[link("/review-desk/activity","Activity log"),...(referee?[link("/scientific-audits","Random audit"),...(reviewMode(env)==="human"?[link(teamRoute,"Reviews by your assistants")]:[])]:[]),
      ...(a.role==="editor"?[link("/review-desk/draws","Referee assignments")]:[]),link("/author-correspondence","Author correspondence")].join(" · ")+"</p>"+
    '<p class=desk-summary><strong>'+groups.open.length+"</strong> "+(referee?"need your verdict":"to assess")+(blocked?" ("+blocked+" blocked by a failed check)":"")+
      (groups.paired.length?" · <strong>"+groups.paired.length+"</strong> with your assistants":"")+
      " · <strong>"+(groups.sealed.length+groups.assessed.length)+"</strong> "+(referee?"sealed":"assessed")+(next?" on this page":"")+"</p>"+
    (referee&&groups.open.length?"<p>Open one to review it here, or tell a connected assistant <strong>review</strong>.</p>":"")+
    section(referee?"Needs your verdict":"To assess",groups.open,"Nothing is waiting for you.")+
    section("With your assistants",groups.paired)+section(referee?"Sealed by you, not yet decided":"Assessed",[...groups.sealed,...groups.assessed])+more+
    (referee?'<details class=desk-more><summary>Your referee appointment</summary>'+await enrolment(env,a)+"</details>":await enrolment(env,a))+
    (questions?questionSection(questions,sp):"")+"</div>",200,privately);
}
function questionSection(questionPage,sp){
  return "<h2>Review research questions</h2>"+questionPage.results.map(q=>"<details><summary>"+esc(q.title)+" · "+esc(q.status.question_disposition||"candidate")+"</summary>"+
    entry(q.id,"Read the question and its sources")+form("review-question",hidden("record",q.id)+hidden("revision",q.revision)+hidden("previous",q.question_review_revision||"")+
      "<label>Disposition<select name=disposition>"+choices(selectionStates)+"</select></label>"+field("inspected","Evidence and source locators inspected",true)+
      field("reason","Relevance, scope and reason",true),"Publish question review")+"</details>").join("")+
    (questionPage.next?link("/review-desk?after="+url(questionPage.next)+(sp.has("draft_after")?"&draft_after="+url(sp.get("draft_after")):""),"More research questions"):"");
}

const prose=(title,value)=>value?"<h3>"+esc(title)+"</h3><div class=line>"+richText(value)+"</div>":"";
const list=(title,values)=>values?.length?"<h3>"+esc(title)+"</h3><ul>"+values.map(v=>"<li>"+richText(v)+"</li>").join("")+"</ul>":"";
function proposalDetail(p){
  const o=p.opportunity;if(!o)return "";
  return prose("Why it matters",o.importance)+list("Known results",o.known_results)+
    (p.quotations?"<h3>Quotations</h3><p>Atlas compared the words and numbers with the source, but not formulas and symbols. A match shows only what the source printed.</p><ul>"+p.quotations.map(q=>"<li>“"+esc(q.text)+"” "+link(q.source,q.locator)+" · "+esc(saysOf(q))+"</li>").join("")+"</ul>":"")+
    (p.milestones?.length?'<h3>Milestones</h3><div class=desk-scroll><table class=desk-table><thead><tr><th>Step<th>Task<th>Done when<th>Needs</tr></thead><tbody>'+
      p.milestones.map(m=>"<tr><td>"+esc(m.id)+" "+esc(m.title)+"<td>"+richText(m.task)+"<td>"+richText(m.done_when)+"<td>"+esc(m.depends_on?.join(", ")||"nothing")+"</tr>").join("")+"</tbody></table></div>":"")+
    prose("Prior-work search",[o.prior_work_search?.scope,o.prior_work_search?.conclusion].filter(Boolean).join("\n"))+list("Sources searched",o.prior_work_search?.sources)+
    prose("Deliverable",o.deliverable)+prose("Review criteria",o.review_criteria);
}
function checks(d){
  const run=d.calculation_replay;
  return (run?run.receipt.checks.map((c,i)=>{
      const out=run.excerpts?.[c.file]||{},why=out.detail||out.stderr_tail;
      return "<h3>File "+(i+1)+": "+esc(c.status.replaceAll("_"," "))+(c.exit!=null?", exit "+esc(c.exit):"")+"</h3>"+(why?"<p>"+esc(why)+"</p>":"")+
        (out.stdout_tail?'<details><summary>Output</summary>'+pre(out.stdout_tail)+"</details>":"");
    }).join(""):"")+
    (d.statement_report?.length?pre(d.statement_report.join("\n")):"")+
    (d.proof_replay?prerequisiteChecks(d.proof_replay.prerequisite_replays)+"<details><summary>Kernel receipt and checked files</summary>"+pre(d.proof_replay)+"</details>":
      d.proposal.proof_review_version?"<p>Awaiting the two-kernel receipt. An accepting assessment requires the checked proof.</p>":"");
}
export async function submissionPage(env,a,id){
  const d=(await reviewPage(env,a,true,"",1,id)).results[0];
  insist(d,"This submission is not on your review desk",404);
  d.statement_report=await statementReport(env,d.proposal,d.proof_opening);
  const p=d.proposal,referee=isReferee(a),check=checkSummary(d),body=d.assessment?.body,seat=referee&&!d.assessment&&!d.paired;
  const time=(await sealTimes(env,[d])).get(d.assessment?.id);
  const mission=p.milestone && await first(env,
    "SELECT title,body FROM revisions WHERE id=? AND revision=? AND kind='question'",p.target.id,p.target.revision);
  const title=mission?.title;
  const notices=[versionLine(await versionsOf(env,d.id,d.nonce)),...await reportNotices(env,p),...await sourceNotices(env,p),...quotedLines(await quotedWords(env,d,p)),...numberLines(await computedNumbers(env,d,p))];
  if(mission)notices.push(...await sourceNotices(env,JSON.parse(mission.body).content));
  const record="/records/"+url(p.target.id)+"/revisions/"+p.target.revision;
  let questionRevision;
  if(a.role==="editor"&&p.target.id.startsWith("urn:xeroth-atlas:question:"))
    questionRevision=(await query(env,"questions/"+url(p.target.id),new URLSearchParams())).question_review?.revision||"";
  const test=p.milestone?.pack?.body.completion_test||p.gap?.review_test;
  const files=p.artifacts||[];
  const history=await activityFor(env,a,d.id);
  return page(p.title||"Submission",'<div class=desk><p class=desk-nav>'+link("/review-desk","Review desk")+"</p>"+heading(p.title||"Untitled submission")+
    '<dl class=desk-facts>'+[["Type",esc(kindOf(p))],["Mission",title&&p.milestone?link("/missions/"+url(p.target.id),title):null],["State",esc(stateOf(d,a).text)],
      ["Atlas check",'<span class="'+(check.ok===false?"desk-bad":"")+'">'+esc(check.text)+"</span>"],
      a.role!=="editor"?[]:["Author's models",esc((p.reported_ai||[]).map(x=>x.model+" · "+x.effort).join(", ")||(Array.isArray(p.author_models)?p.author_models.join(", "):p.author_models)||"Not stated")],
      ["Files",files.map((x,i)=>link("/draft-files/"+d.id+"/"+x.sha256,(i+1)+". "+x.purpose)+" <span class=dim>"+Math.ceil(x.bytes/1024)+" KB</span>").join(" · ")||null],
      ["Research record",link(record,"Open the exact revision")]].filter(([,v])=>v).map(([k,v])=>"<div><dt>"+k+"</dt><dd>"+v+"</dd></div>").join("")+"</dl>"+
    (test?'<section class=desk-test><h2>Test it must meet</h2><div class=line>'+richText(test)+"</div></section>":"")+
    (a.role==="editor" && d.feedback?prose("Decision feedback",d.feedback):"")+
    (p.revision_response?prose("Response to review",p.revision_response):"")+
    "<h2>What it says</h2>"+prose("Finding",p.body||p.finding||p.question||p.statement)+proposalDetail(p)+prose("Method",p.method)+prose("Limits",p.limits)+prose("Next step",p.next_inference)+
      prose("Source",[p.source,p.locator].filter(Boolean).join("\n"))+(a.role==="editor"?prose("Assistance declared",p.assistance):"")+
    (p.text_correction?prose("What was corrected",correctionNote(p.text_correction)):"")+
    (p.reading_gap?"<p>"+link("/api/v1/reading-gaps?paper="+url(p.reading_gap.paper),"Inspect earlier reading gaps for this paper")+"</p>":"")+
    (p.source_claim?"<p>"+link("/api/v1/source-claims?paper="+url(p.source_claim.paper),"Inspect previously accepted claims from this paper version")+"</p>":"")+
    (p.job?"<h2>The task and the answer</h2><pre class=task>"+esc((await jobReview(env,p.job,await plantedShow(env,d.id,d.nonce),Boolean(p.gap))).join("\n"))+"</pre>":"")+
    KINDS.filter(([k])=>k!=="job"&&p[k]&&typeof p[k]==="object").map(([k,label])=>"<h3>"+esc(label)+"</h3>"+dl(p[k])).join("")+
    (fixedTerms(d.proposal)?"<h3>Scope of this review</h3><pre>"+esc(fixedTerms(d.proposal))+"</pre>":"")+
(d.related_evidence?.length?"<h3>Related submissions</h3><p>Same contributor and milestone. Each receives its own review.</p>"+pre(d.related_evidence):"") +
    [...new Set(notices)].map(note=>"<p>"+richText(note)+"</p>").join("")+
    (checks(d)?"<h2>Atlas's own checks</h2>"+checks(d):"")+
    (d.round?.reports?.some(r=>r.body)?"<h2>The two sealed reports</h2>"+d.round.reports.map(r=>"<h3>"+verdictMark(r.verdict,r.body)+"</h3>"+dl(r.body||{})).join(""):"")+
    "<h2>"+(body?referee?"Your sealed review":"Recorded assessment":"Your review")+"</h2>"+
    (body?'<p>'+verdictMark(body.verdict,body)+" "+esc([modelText(body),time&&shortTime(time)].filter(Boolean).join(" · "))+"</p>"+prose("Reason",body.reason)+
      "<details><summary>Everything recorded with this review</summary>"+dl(body)+"</details>":"")+
    (referee&&d.paired?"<p>"+link(teamRoute,"See both reports’ progress")+"</p>":referee&&body?"<p>Your assessment is final for this revision.</p>":
      (seat&&p.prior_work?.review_method?form("rerun-prior-work",hidden("draft",d.id)+hidden("proposal_sha",d.nonce),"Rerun my assigned query"):"")+
      form("assess",assessmentForm(d,a,await missionReviewPack(7)),d.round?.senior_assignment?"Resolve the disputed review":referee?"Submit final assessment for this revision":"Retain assessment")+
      (seat?"<details><summary>Decline this review</summary>"+form("recuse",hidden("draft",d.id)+hidden("proposal_sha",d.nonce)+field("reason","Private reason for stepping aside",true),"Decline this review")+"</details>":""))+
    (a.role==="editor"?"<h2>Editorial decision</h2>"+
      (d.status==="review" && d.round?.outcome==="reject" ?
        form("process-sealed",hidden("draft",d.id)+hidden("proposal_sha",d.nonce),"Process pending referee decision"):"")+
      form("decide",hidden("draft",d.id)+hidden("proposal_sha",d.nonce)+hidden("assessment",d.assessment?.id||"")+
      (questionRevision!==undefined?hidden("previous_question_review",questionRevision)+'<label>Question disposition on acceptance<select name=disposition><option value="">Keep current disposition</option>'+choices(outcomeStates)+"</select></label>":"")+
      "<label>Decision<select name=decision><option>accepted</option><option>revision requested</option><option>closed</option></select></label>"+field("reason","Reason",true),"Record decision"):"")+
    history+"<details class=desk-more><summary>Full stored record</summary>"+pre(p)+"</details></div>",200,privately);
}
