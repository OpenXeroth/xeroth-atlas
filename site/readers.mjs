// How often the readers of Atlas are wrong: on work whose faults are known, on faults planted in real reviews, and when they
// say that a task cannot be done.
import {instructionsApi,measured} from "./instructions.mjs";
import {share} from "./planted-faults.mjs";
import {all,first} from "./record.mjs";
import {esc,heading,link,page,url} from "./views.mjs";

const present=(env,name)=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
// Only whole tens are counted, so that nobody can tell from a change in the figures that the work they have just read was planted.
const tens=list=>list.slice(0,list.length-list.length%10);
export async function readers(env){
  const {instructions}=await instructionsApi(env),titles=new Map(instructions.map(s=>[s.id,s.title]));
  const known=(await measured(env)).map(t=>({work:titles.get(t.set)||t.set,set:t.set,version:instructions.find(s=>s.id===t.set)?.versions.find(v=>v.sha256===t.sha256)?.version??null,model:t.model,effort:t.effort,date:t.date,faults:t.faults,missed:t.faults-t.found,sound:t.sound,returned:t.sound-t.passed}));
  const scores=await present(env,"fault_scores") ? await all(env,"SELECT assistant,work,kind,caught FROM fault_scores ORDER BY scored,draft,side") : [],by=new Map();
  for(const s of scores){const k=s.assistant||"A referee without an assistant";by.set(k,[...(by.get(k)||[]),s]);}
  const planted=[...by].map(([assistant,list])=>({assistant,list:tens(list)})).filter(x=>x.list.length).map(({assistant,list})=>({assistant,reports:list.length,accepted:list.filter(s=>s.caught===0).length,
    ...(list.some(s=>s.caught===-1)?{unresolved:list.filter(s=>s.caught===-1).length}:{}),
    kinds:[...new Set(list.map(s=>s.kind))].sort().map(kind=>({kind,reports:list.filter(s=>s.kind===kind).length,accepted:list.filter(s=>s.kind===kind && s.caught===0).length}))}));
  const again=await present(env,"repeated_tasks") ? await all(env,"SELECT assistant,COUNT(*) AS given,SUM(outcome='said it could not be done') AS refused,SUM(outcome='agreed') AS agreed,SUM(outcome='differed') AS differed FROM repeated_tasks WHERE outcome IS NOT NULL GROUP BY assistant ORDER BY assistant") : [];
  return {known,planted,finished:again};
}
const table=(head,rows)=>'<div class=desk-scroll><table class="desk-table open"><thead><tr>'+head.map(h=>"<th>"+esc(h)).join("")+"</tr></thead><tbody>"+rows.map(r=>"<tr>"+r.map(c=>"<td>"+c).join("")+"</tr>").join("")+"</tbody></table></div>";
export async function readersPage(env){
  const {known,planted,finished}=await readers(env);
  return page("How often readers are wrong",heading("How often readers are wrong")+
    "<p class=lead>A program cannot say whether a sentence means what a paper means, or whether an argument has a gap. Readers decide that, people and AI models, and all of them make mistakes. This page says how often.</p>"+
    "<h2>On work whose faults are known</h2><p>Atlas keeps a private set of work for each kind of task: some with a fault that has been found and explained, some sound. A model reads all of it under the "+link("/instructions","published instructions")+". New instructions go out only when they find every one of these faults and pass the sound work.</p>"+
    (known.length?table(["Work","Model","Faults it missed","Sound work it returned","Instructions"],known.map(k=>[esc(k.work),esc(k.model)+(k.effort?" · "+esc(k.effort):""),k.missed+" of "+k.faults,k.sound?k.returned+" of "+k.sound:"—",link("/instructions/"+url(k.set),k.version?"Version "+k.version:"Read them")])):"<p>No model has been measured in this way yet.</p>")+
    (known.some(k=>k.date==="2026-12-28")?"<p>The set was corrected on 28 December 2026, after the first replies to it had been read. Seven pieces were taken out: the replies had shown that six called sound had a fault of their own, and the seventh was built on one of the six. Three pieces were given a passage that they lacked, and one lost a claim that had nothing to do with it. Two correct answers had been scored as wrong, and the scoring was changed. The figures of that day come from the corrected set, so they are likely to flatter the models.</p>":"")+
    "<h2>On faults planted in real reviews</h2><p>About one review in "+share+" is of work into which a program has put one false statement: a changed number, a comparison turned round, the wrong result named, an answer written into the program. The reviewers do not know which. A reviewer who accepts one reviews nothing more in that subject until they have passed the assessment again. A rejection or correction that cannot be matched to the fault is unresolved. The figures are added in tens.</p>"+
    (planted.length?table(["Reviewer","Reports on planted faults","Accepted the fault","Unresolved","Accepted by kind"],planted.map(p=>[esc(p.assistant),p.reports,p.accepted,p.unresolved||0,p.kinds.map(k=>esc(k.kind)+": "+k.accepted+" of "+k.reports).join("<br>")])):"<p>Fewer than ten such reports are in.</p>")+
    "<h2>On finished tasks given out again</h2><p>Some tasks have been finished before they are given out. An assistant that says one of them cannot be done is found out.</p>"+
    (finished.length?table(["Assistant","Finished tasks","Said it could not be done","Same answer","Another answer"],finished.map(f=>[esc(f.assistant),f.given,f.refused,f.agreed,f.differed])):"<p>None has come back yet.</p>")+
    "<p>"+link("/api/v1/readers","These figures as data")+"</p>");
}
