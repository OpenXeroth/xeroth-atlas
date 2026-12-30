// Every set of instructions that Atlas gives an assistant, word for word, with its versions, how each one did on work whose
// faults are known, and the results that were made under it. The SHA-256 of a text fixes its version.
import history from "../schemas/instructions.json" with {type:"json"};
import acceptedChallenge from "../schemas/accepted-challenge-pack-v1.json" with {type:"json"};
import archiveAudit from "../schemas/random-audit-pack-v2.json" with {type:"json"};
import authorResponse from "../schemas/author-response-pack-v1.json" with {type:"json"};
import blindReading from "../schemas/blind-contributor-pack-v2.json" with {type:"json"};
import calculationReview from "../schemas/calculation-review-pack-v1.json" with {type:"json"};
import calculator from "../schemas/calculator-trial-pack-v1.json" with {type:"json"};
import errorReport from "../schemas/error-report-pack-v3.json" with {type:"json"};
import errorReview from "../schemas/error-review-pack-v1.json" with {type:"json"};
import explanation from "../schemas/explanation-pack-v1.json" with {type:"json"};
import fidelityReview from "../schemas/fidelity-review-pack-v2.json" with {type:"json"};
import formalStatement from "../schemas/formal-statement-pack-v2.json" with {type:"json"};
import replication from "../schemas/independent-replication-pack-v1.json" with {type:"json"};
import measurement from "../schemas/measurement-pack-v1.json" with {type:"json"};
import mergedDocument from "../schemas/merged-document-pack-v1.json" with {type:"json"};
import metadataCorrection from "../schemas/metadata-correction-pack-v1.json" with {type:"json"};
import milestoneReview from "../schemas/milestone-review-pack-v1.json" with {type:"json"};
import missionProposal from "../schemas/mission-proposal-pack-v1.json" with {type:"json"};
import printedNumber from "../schemas/printed-number-pack-v1.json" with {type:"json"};
import priorWork from "../schemas/prior-work-pack-v1.json" with {type:"json"};
import proofPort from "../schemas/proof-port-pack-v1.json" with {type:"json"};
import proposalReview from "../schemas/proposal-review-pack-v1.json" with {type:"json"};
import randomAudit from "../schemas/random-audit-pack-v1.json" with {type:"json"};
import readingGap from "../schemas/reading-gap-pack-v1.json" with {type:"json"};
import readingReview from "../schemas/reading-review-pack-v1.json" with {type:"json"};
import scientificCorrection from "../schemas/scientific-correction-pack-v1.json" with {type:"json"};
import seniorReview from "../schemas/senior-review-pack-v1.json" with {type:"json"};
import sourceClaim from "../schemas/source-claim-pack-v1.json" with {type:"json"};
import targetDisproof from "../schemas/target-disproof-pack-v2.json" with {type:"json"};
import {catalogue,object} from "./aether.mjs";
import {completionsSQL} from "./completions.mjs";
import {reviewedAgainSQL} from "./founding-review.mjs";
import {packs} from "./job-form.mjs";
import {reviewSeats} from "./paired-review.mjs";
import {reviewText} from "./review-instructions.mjs";
import {all,canonical,demand,first,hex,insist,now,sha,sql} from "./record.mjs";
import {esc,heading,link,page,url} from "./views.mjs";

const REVIEWS={"proposal-review":proposalReview,"milestone-review":milestoneReview,"error-review":errorReview,"reading-review":readingReview,"calculation-review":calculationReview,"fidelity-review":fidelityReview,"senior-review":seniorReview,"random-audit":randomAudit,"archive-audit":archiveAudit};
const OTHERS={"mission-proposal":missionProposal,"error-report":errorReport,"accepted-challenge":acceptedChallenge,"independent-replication":replication,measurement,"printed-number":printedNumber,"source-claim":sourceClaim,"reading-gap":readingGap,"prior-work":priorWork,"scientific-correction":scientificCorrection,
  "metadata-correction":metadataCorrection,"author-response":authorResponse,explanation,"formal-statement":formalStatement,"target-disproof":targetDisproof,"proof-port":proofPort,"blind-reading":blindReading,"merged-document":mergedDocument,calculator};
const TITLES={"independent-replication":"Repeat an accepted result","measurement":"Compare a claim with an independent measurement"};
const titled=(group,list)=>Object.entries(list).map(([id,pack])=>({id,group,title:TITLES[id]||pack.title,text:()=>words(pack)}));
const own=[...Object.entries(packs).map(([id,pack])=>({id,group:"Work on papers",title:pack.title,text:()=>jobText(pack)})),
  {id:"review",group:"Reviews",title:"Review any submission",text:()=>reviewText},...titled("Reviews",REVIEWS),...titled("Missions and other contributions",OTHERS)];
const bodies={...packs,...REVIEWS,...OTHERS};
export const digestOf=id=>id==="review" ? sha(reviewText) : sha(canonical(bodies[id]));

const sentence=k=>{const t=k.replaceAll("_"," ");return t[0].toUpperCase()+t.slice(1);};
function words(value,depth=0){
  if(Array.isArray(value))return value.map(v=>typeof v==="object" ? words(v,depth+1) : "- "+v).join("\n");
  if(value && typeof value==="object")return Object.entries(value).filter(([k])=>!["version","task_type","title","receipt","casebook_sha256","runtime_image","previous_image","toolchain_image"].includes(k))
    .map(([k,v])=>typeof v==="object" ? (depth?"":"\n")+sentence(k).toUpperCase()+"\n"+words(v,depth+1) : sentence(k)+": "+v).join("\n").trim();
  return String(value);
}
const answer=(spec,at="")=>Object.entries(spec).flatMap(([k,s])=>s.of ? ["- "+at+k+", a list. Each entry has:",...answer(s.of,at+"  ")] : ["- "+at+k+(s.optional?" (optional)":"")+": "+(s.help||(s.choice?"one of "+s.choice.join(", "):""))]);
const jobText=p=>["THE QUESTION",p.question,...(p.instructions.length?["","INSTRUCTIONS",...p.instructions.map((t,i)=>(i+1)+". "+t)]:[]),"","DONE WHEN",p.done_when,...(Object.keys(p.answer).length?["","THE ANSWER",...answer(p.answer)]:[]),
  ...(p.checks.length?["","CHECKS BY PROGRAM",...p.checks.map(c=>"- "+c)]:[]),"","WHAT A REVIEWER DOES",p.review].join("\n");

// ---- What the published collections add ----

async function collected(env){
  const c=await catalogue(env).catch(()=>null);
  const read=async key=>key ? object(env,key,true).catch(()=>[]) : [];
  return {reader:await read(c?.m.instructions),tests:await read(c?.m.measured)};
}
export const measured=async env=>(await collected(env)).tests;
async function sets(env){
  const {reader,tests}=await collected(env),list=[...own.map(s=>({...s,versions:history[s.id]})),...reader.map(r=>({id:r.id,group:"Atlas’s own paper reader",title:r.title,versions:r.versions,folders:r.folders,text:()=>r.text}))];
  return list.map(s=>({...s,tests:tests.filter(t=>t.set===s.id)}));
}

// The versions behind a paper that Atlas's own reader recorded, where the reader wrote them down.
export async function readUnder(env,g){
  if(!g.read_under)return [];
  const {reader}=await collected(env);
  return Object.values(g.read_under).flatMap(u=>{const s=reader.find(s=>s.id===u.set),v=s?.versions.find(v=>v.sha256===u.sha256);return v ? [{set:s.id,title:s.title,version:v.version,model:u.model||null,weak:v.weak||null}] : [];});
}
// The reader's versions that turned out to be weak. The research repository marks them.
export const weakReadings=async env=>new Set((await collected(env)).reader.flatMap(s=>s.versions.filter(v=>v.weak).map(v=>v.sha256)));

// ---- A version that turned out to be weak ----

export const weakTable="CREATE TABLE IF NOT EXISTS weak_instructions(sha256 TEXT PRIMARY KEY,kind TEXT NOT NULL,because TEXT NOT NULL,found TEXT NOT NULL)";
const weakRows=async env=>new Map(await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='weak_instructions'") ? (await all(env,"SELECT * FROM weak_instructions")).map(r=>[r.sha256,r]) : []);
export async function markWeak(env,{set,version,because}){
  const v=history[set]?.find(v=>v.version===Number(version));
  demand(v,"instructions_unknown","set",null);
  demand(because?.trim().length>=20 && because.length<=600,"reason_required","because",600);
  demand(v!==history[set].at(-1),"instructions_in_use","version",null,409);
  await sql(env,weakTable).run();
  await sql(env,"INSERT OR IGNORE INTO weak_instructions VALUES(?,?,?,?)",v.sha256,set,because.trim(),now()).run();
  const made=(await under(env,v.sha256)).filter(r=>!r.settled),rest=made.filter(r=>!r.again);
  return {set,version:v.version,because:because.trim(),reviewed_again:made.length-rest.length,not_reviewed_again:rest.map(r=>({title:r.title,url:"https://atlas.xeroth.ai/records/"+url(r.id)+"/revisions/"+r.revision})),
    next:"All of these results carry a note. Those counted under reviewed_again go through two new reviews, one at a time. Those listed under not_reviewed_again are kinds that Atlas cannot put through review a second time, such as statements and error reports. Read them yourself, and report what is wrong with one from its page."};
}
// One sealed report behind an accepted result that must not count, such as one by the chat that did the work. The result keeps its
// place, gets a note and goes through two new reviews, as it does where the instructions were weak.
export async function setAsideReport(env,{report,because}){
  demand(because?.trim().length>=20 && because.length<=600,"reason_required","because",600);
  const made=hex(report) ? await all(env,`SELECT r.id,r.revision,r.title,${reviewedAgainSQL("r")} AS again,${settledSQL("r","t.x")} AS settled,
    json_type(r.body,'$.content.milestone') IS NULL OR EXISTS(SELECT 1 FROM (${completionsSQL}) c WHERE c.id=r.id AND c.revision=r.revision) AS counts FROM (SELECT ? AS x) t JOIN revisions r ON r.kind='investigation' AND ${reportSQL("r","t.x")}
    JOIN heads h ON h.id=r.id AND h.revision=r.revision JOIN publications p ON p.seq=r.seq AND p.archived=1`,report) : [];
  demand(made.length===1,"report_unknown","report",null);
  const [r]=made;
  demand(r.again && !r.settled && r.counts,"report_settles_nothing","report",null,409);
  // The chat behind this report can be kept out of the new reviews only where Atlas knows which one it was. The other report still counts.
  // Its chat is not on record where it was sealed before chats had numbers.
  demand((await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='seat_conversations'")) && await first(env,`SELECT 1 FROM revisions r JOIN publications u ON u.seq=r.seq JOIN drafts x ON x.publication=u.id
    JOIN seat_conversations h ON h.draft=x.id AND h.revision=x.nonce AND EXISTS(SELECT 1 FROM ${reviewSeats} s WHERE s.draft=h.draft AND s.revision=h.revision AND s.seat=h.side AND s.commitment=?)
    WHERE r.id=? AND r.revision=?`,report,r.id,r.revision),"report_chats_unknown","report",null,409);
  // A revision is offered once.
  demand(!await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='offered_evidence'") || !await first(env,"SELECT 1 FROM offered_evidence WHERE record=? AND revision=?",r.id,r.revision),"result_offered_already","report",null,409);
  await sql(env,weakTable).run();
  const earlier=await weakFor(env,r.id,r.revision,"report");
  demand(!earlier || earlier.sha256===report,"report_set_aside_already","report",null,409);
  await sql(env,"INSERT INTO weak_instructions VALUES(?,'report',?,?) ON CONFLICT(sha256) DO UPDATE SET because=excluded.because",report,because.trim(),now()).run();
  return {report,because:because.trim(),result:{title:r.title,url:"https://atlas.xeroth.ai/records/"+url(r.id)+"/revisions/"+r.revision},next:"Its page carries a note with this reason, and it goes through two new reviews. The chat that wrote this report cannot write either of them. Until it is offered you can correct the reason with a second call. Afterwards the reason is part of the public record."};
}
// Whether the two reports that accepted a result include this one. A result that a ruling settled is left out: the chat of a
// ruling is only in the private log, and the rule that keeps chats out of new reviews does not read it.
const reportSQL=(r,x)=>`EXISTS(SELECT 1 FROM revisions v WHERE v.seq=${r}.seq AND v.kind='review_decision' AND json_extract(v.body,'$.content.target.id')=${r}.id AND json_extract(v.body,'$.content.target.revision')=${r}.revision
  AND json_extract(v.body,'$.content.referee_round.senior_commitment') IS NULL AND EXISTS(SELECT 1 FROM json_each(v.body,'$.content.referee_round.commitments') c WHERE c.value=${x}))`;
// Whether a result was made or judged under one exact text. Two new reviews that were told of the weakness settle it: the
// revision they accept names the text in its reason, and that is no sign that it was made under it.
const underSQL=(r,x)=>`(instr(${r}.body,${x})>0 AND instr(json_remove(${r}.body,'$.content.supersedes'),${x})>0 OR EXISTS(SELECT 1 FROM revisions v WHERE v.seq=${r}.seq AND v.kind='review_decision' AND instr(v.body,${x})>0))`;
const settledSQL=(r,x)=>`EXISTS(SELECT 1 FROM json_each(${r}.body,'$.content.supersedes') s WHERE instr(json_extract(s.value,'$.reason'),${x})>0)`;
// w is a row of weak_instructions: a version of the instructions, or a report that was set aside.
export const weakSQL=(r,w)=>`(CASE ${w}.kind WHEN 'report' THEN ${reportSQL(r,w+".sha256")} ELSE ${underSQL(r,w+".sha256")} END AND NOT ${settledSQL(r,w+".sha256")})`;
// Every current result that was made or judged under one exact text.
const under=(env,sha256)=>all(env,`SELECT DISTINCT r.id,r.revision,r.title,${reviewedAgainSQL("r")} AS again,${settledSQL("r","t.x")} AS settled FROM (SELECT ? AS x) t JOIN revisions r JOIN heads h ON h.id=r.id AND h.revision=r.revision JOIN publications p ON p.seq=r.seq AND p.archived=1
  WHERE r.kind='investigation' AND ${underSQL("r","t.x")} ORDER BY r.seq DESC LIMIT 200`,sha256);
// The reason why a result is examined again, for its page and for its new reviewers.
export const weakFor=async(env,id,revision,only=null)=>await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='weak_instructions'") ? first(env,`SELECT w.kind,w.because,w.found,w.sha256,${reviewedAgainSQL("r")} AS again FROM weak_instructions w JOIN revisions r ON r.id=? AND r.revision=?
  WHERE ${weakSQL("r","w")} AND (? IS NULL OR (w.kind='report')=(?='report')) ORDER BY w.kind='report' DESC,w.found LIMIT 1`,id,revision,only,only) : null;

// ---- The pages and the data ----

const day=d=>new Date(d+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
const result=t=>esc(t.model)+(t.effort && t.effort!=="default" ? " ("+esc(t.effort)+")" : "")+": found "+t.found+" of "+t.faults+" known faults"+(t.sound?" and returned "+(t.sound-t.passed)+" of "+t.sound+" sound pieces":"")+" ("+esc(day(t.date))+")";
// What a reader of the first figures has to know. It goes with them wherever they are shown.
const notes={
  "2026-12-28":"The set was corrected on 28 December 2026, after the first replies to it had been read. Seven pieces were taken out: the replies had shown that six called sound had a fault of their own, and the seventh was built on one of the six. Three pieces were given a passage that they lacked, and one lost a claim that had nothing to do with it. Two correct answers had been scored as wrong, and the scoring was changed. The figures of that day come from the corrected set, so they are likely to flatter the models.",
  "2026-12-30":"Known faults and their scoring were changed again on 30 December 2026, after replies to them had been read. In the reviews one piece called sound was taken out, because the replies had shown a false sentence in it, and two were given conditions that they lacked. For reading a paper some correct answers had been scored as wrong, because a quotation differed from the paper in a comma, a capital letter or the name of a LaTeX environment, or because a word was not in the form that was looked for. The scoring was changed, and the same answers were judged again. Both runs are listed with their first and their corrected figures. The present text for reading was written after replies to these same pieces had been read. The figures of that day show whether the known faults are prevented. They are likely to flatter the models and say little about other papers.",
};
export const noteOn=tests=>Object.keys(notes).filter(d=>tests.some(t=>t.date===d)).map(d=>notes[d]).join(" ");
const caution=tests=>{const days=Object.keys(notes).filter(d=>tests.some(t=>t.date===d)).map(day);
  return days.length?"<p>Some sets of known faults were corrected on "+esc(days.join(" and "))+" after replies to them had been read, so the figures of "+(days.length>1?"those days":"that day")+" are likely to flatter the models. "+link("/readers","What was changed")+".</p>":"";};
const testedShort=s=>{const t=s.tests.filter(t=>t.sha256===s.versions.at(-1).sha256);return t.length ? t.map(result).join("<br>") : "Not yet";};
export async function instructionsPage(env,id){
  const list=await sets(env);
  if(!id){
    const groups=[...new Set(list.map(s=>s.group))];
    return page("Instructions",heading("Instructions")+"<p class=lead>These are the texts that Atlas gives an assistant for each kind of work, word for word. Results name the version they were made under, from 25 December 2026 on and earlier where it was written down.</p>"+
      groups.map(g=>"<h2>"+esc(g)+"</h2><div class=desk-scroll><table class='desk-table open'><thead><tr><th>Work<th>Version<th>Since<th>Tested on known faults</tr></thead><tbody>"+list.filter(s=>s.group===g).map(s=>{const v=s.versions.at(-1);return "<tr><td>"+link("/instructions/"+url(s.id),s.title)+"<td>"+v.version+"<td class=nowrap>"+esc(day(v.date))+"<td>"+testedShort(s)+"</tr>";}).join("")+"</tbody></table></div>").join("")+caution(list.flatMap(s=>s.tests))+
      "<p>"+link("/readers","How often readers are wrong")+" · "+link("/api/v1/instructions","These texts as data")+"</p>");
  }
  const s=list.find(s=>s.id===id);
  insist(s,"Atlas has no instructions with this name",404);
  const weak=await weakRows(env),v=s.versions.at(-1),rows=[],papers=(await catalogue(env).catch(()=>null))?.m.groups||[];
  for(const x of [...s.versions].reverse()){
    const w=x.weak || weak.get(x.sha256),read=papers.filter(g=>Object.values(g.read_under||{}).some(u=>u.sha256===x.sha256));
    const made=[...(await under(env,x.sha256)).map(r=>["/records/"+url(r.id)+"/revisions/"+r.revision,r.title]),...read.map(g=>["/papers/"+url(g.slug),g.title])];
    rows.push("<li><strong>Version "+x.version+"</strong>, "+esc(day(x.date))+". "+esc(x.changed)+(w?" <strong>Found to be weak on "+esc(day(w.found.slice(0,10)))+":</strong> "+esc(w.because)+" The results made under it carry a note, and most are reviewed again.":"")+
      (made.length?"<details><summary>"+made.length+(made.length===1?" result":" results")+" made or reviewed under it</summary><ul>"+made.map(([to,title])=>"<li>"+link(to,title)+"</li>").join("")+"</ul></details>":"")+
      "<br><span class=dim>SHA-256 "+esc(x.sha256)+"</span></li>");
  }
  return page(s.title,"<p class=dim>"+link("/instructions","Instructions")+" · "+esc(s.group)+"</p>"+heading(s.title)+"<p class=lead>Version "+v.version+", "+esc(day(v.date))+".</p><pre class=task>"+esc(s.text())+"</pre>"+
    "<h2>Tested on work whose faults are known</h2>"+(s.tests.length?"<ul>"+s.tests.map(t=>"<li>"+((v=>v ? "Version "+v.version : "A draft that was not released")(s.versions.find(x=>x.sha256===t.sha256)))+", "+result(t)+"</li>").join("")+"</ul>"+caution(s.tests):"<p>This text has not been tested yet.</p>")+
    "<h2>Versions</h2><ul>"+rows.join("")+"</ul>"+(s.folders?"<p class=dim>Atlas has taken its own machine’s folder names out of this copy. The SHA-256 is that of the full text.</p>":""));
}
export async function instructionsApi(env,id){
  const weak=await weakRows(env),shown=s=>({id:s.id,group:s.group,title:s.title,versions:s.versions.map(({weak:marked,commits,...v})=>({...v,...(marked||weak.has(v.sha256)?{weak:(marked||weak.get(v.sha256)).because}:{})})),tests:s.tests});
  const list=await sets(env);
  if(!id){const note=noteOn(list.flatMap(s=>s.tests));return {...(note?{note}:{}),instructions:list.map(s=>({...shown(s),text:s.text()}))};}
  const s=list.find(s=>s.id===id);
  insist(s,"Atlas has no instructions with this name",404);
  const note=noteOn(s.tests);
  return {...shown(s),...(note?{note}:{}),text:s.text()};
}
