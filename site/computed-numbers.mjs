// The decimal numbers of a finding beside what its programs printed. Atlas compares them, because a reader passes over a wrong
// digit. The author and the reviewers see what it found. It settles nothing by itself.
import {outputMeta,stagedAttachment} from "./attachments.mjs";
import {byCheckers} from "./proof-admission.mjs";
import {Failure,first} from "./record.mjs";

const raised="⁰¹²³⁴⁵⁶⁷⁸⁹",most=12;
const NUMBER=/(?<![\w.,])([+\-−]?)(\d{1,3}(?:,\d{3})+(?!\d)|\d+(?!\d)|(?=\.\d))(\.\d+(?!\d))?(?:[eE]([+\-−]?\d{1,3})|(?:\s|\\,)*(?:×|·|\\times|\\cdot|\*)(?:\s|\\,)*10(?:\^|\*\*)?\{?([+\-−]?\d{1,3}|[⁺⁻]?[⁰¹²³⁴-⁹]{1,3})\}?)?(?![\d,]*\d*\.\d|\w)(\s?\\?%|\s?per ?cent)?/gu;
// What reads like a number and is a name: an arXiv paper, a part of a text, a version.
const NAMES=/\b10\.\d{4,9}\/\S+|\b\d{4}\.\d{4,5}(?:v\d+)?\b|\b(?:Theorem|Lemma|Proposition|Corollary|Definition|Section|Sec\.|Equation|Eq\.|Figure|Fig\.|Table|Algorithm|Appendix|Chapter|version|v|§)\s*[(~]*[A-Z]?\d+(?:\.\d+)*/giu;
const plain=t=>[...String(t||"").replace(/[−⁻]/g,"-").replace(/⁺/g,"+")].map(c=>raised.includes(c)?raised.indexOf(c):c).join("");
const named=text=>String(text||"").replace(NAMES," ");
function* read(text){
  for(const m of text.matchAll(NUMBER)){
    const sign=plain(m[1])==="-"?-1:1,whole=m[2].replaceAll(",",""),part=(m[3]||"").slice(1),power=Number(plain(m[4]??m[5]??0));
    const value=sign*Number(whole+"."+(part||0)+"e"+power),digits=(whole+part).replace(/^0+/,"").length;
    if(Number.isFinite(value))yield {text:m[0].trim(),value:m[6]?value/100:value,percent:Boolean(m[6]),place:10**(power-part.length)/(m[6]?100:1),digits,exact:!part && m[4]===undefined && m[5]===undefined};
  }
}
export const numbersIn=text=>[...read(named(text))];
// Every number that a program printed, whatever stands before or after it, such as the row 1,0.6667,1.27s.
// A name such as arXiv:2101.01234 is no number there either. Without the word before it, it is what a program printed.
function* printedIn(text){
  const all=String(text||"").replace(/\barxiv\W{0,3}\d{4}\.\d{4,5}/giu," ");
  yield* read(all);
  for(const m of all.matchAll(/[+\-−]?(?:\d+\.?\d*|\.\d+)(?:[eE][+\-−]?\d{1,3})?(?:\s?%)?/gu))yield* read(m[0].replace(/\.(?!\d)/,""));
}
// Each decimal number of the texts with three digits or more: it is printed, or what comes closest to it is. One that the task
// or a program states is told apart, because a program can hold a number that it never computes.
// It keeps one printed number for each number of the finding, because an output can hold a million of them.
const longest=4e6;
export function besideOutput(texts,outputs,given=[]){
  const said=new Map();
  for(const n of texts.flatMap(numbersIn))if(!n.exact && n.digits>=3)said.set(n.text,{...n,near:null,known:false});
  const wanted=[...said.values()],output=[...new Set(outputs)];
  if(!wanted.length)return [];
  if([...output,...given].reduce((n,t)=>n+t.length,0)>longest)return [{text:"",check:"too long"}];
  for(const text of given)for(const p of printedIn(text))for(const n of wanted)n.known||=Math.abs(p.value)===Math.abs(n.value);
  for(const text of output)for(const p of printedIn(text))for(const n of wanted){
    const size=Math.abs(n.value);
    let away=Math.abs(Math.abs(p.value)-size);
    if(p.percent!==n.percent)away=Math.min(away,Math.abs(Math.abs(p.value)/100-size));
    if(!n.near || away<n.near.away)n.near={away,text:p.text,place:p.place,exact:p.exact};
  }
  return wanted.map(({text,place,near,known})=>{
    const slack=1+1e-9;
    if(near && near.away<=place/2*slack)return {text,check:"printed"};
    if(known)return {text,check:"given"};
    if(near && !near.exact && near.place>place && near.away<=near.place/2*slack)return {text,check:"fewer digits",nearest:near.text};
    return {text,check:near && near.away<place*slack ? "rounded otherwise" : "not printed",...(near?{nearest:near.text}:{})};
  });
}
const decode=b=>new TextDecoder().decode(b);
export async function computedNumbers(env,row,p){
  // The number of a task from the map is compared with its program when it is sent. The checkers settle a proof without this.
  const programs=(p.artifacts||[]).filter(a=>a.purpose==="calculation");
  if(!programs.length || p.mode==="mission" || p.job || byCheckers(p))return [];
  const {owner}=await first(env,"SELECT owner FROM drafts WHERE id=?",row.id);
  const open=a=>stagedAttachment(env,owner,a).then(decode,e=>{if(e instanceof Failure)return "";throw e;}),read=purpose=>Promise.all(p.artifacts.filter(a=>a.purpose===purpose).map(open));
  const kept=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='milestone_calculation_receipts'") &&
    await first(env,"SELECT body,excerpts FROM milestone_calculation_receipts WHERE draft=? AND revision=?",row.id,row.nonce);
  // Atlas keeps the whole output of its own run where it can, and otherwise the end of it.
  const rerun=Object.entries(JSON.parse(kept?.excerpts||"{}")),ran=new Map((JSON.parse(kept?.body||"{}").checks||[]).map(c=>[c.file,c]));
  const printed=await Promise.all(rerun.map(([file,e])=>e.output_kept && ran.has(file) ? open(outputMeta(ran.get(file).stdout_sha256,ran.get(file).stdout_bytes)) : e.stdout_tail||""));
  const outputs=[...await read("output"),...printed].filter(Boolean);
  if(!outputs.length)return [];
  return besideOutput([p.title,p.body],outputs,[...await read("calculation"),JSON.stringify(p.milestone||{})]);
}
const SAYS={"not printed":n=>"not printed"+(n.nearest?". The nearest number there is "+n.nearest:""),"rounded otherwise":n=>"the output prints "+n.nearest+", which rounds to something else. A bound may be cut on purpose. Anything else is a wrong digit",
  "fewer digits":n=>"the output prints only "+n.nearest};
export function numberLines(found){
  const given=found.filter(n=>n.check==="given"),asked=found.filter(n=>n.check!=="given"),open=asked.filter(n=>n.check!=="printed");
  if(!found.length)return [];
  if(found[0].check==="too long")return ["NUMBERS BESIDE THE OUTPUT: the output is too long for Atlas to compare the numbers of the finding with it."];
  const stated=given.length ? ["Not printed, and stated in the program or the task: "+given.slice(0,most).map(n=>n.text).join(", ")+(given.length>most?" and "+(given.length-most)+" more":"")+". See that none of them is offered as a result."] : [];
  const head="NUMBERS BESIDE THE OUTPUT (a program compared the decimal numbers of the title and the finding with what the attached programs printed. ";
  if(!open.length)return [head+"It found "+(!asked.length?"none that needs an output":asked.length===1?"the one that needs an output":"all "+asked.length+" that need one")+". That does not show that each is the right one)",...stated];
  return [head+"It found "+(asked.length-open.length)+" of "+asked.length+". Ask where each of the others comes from. It can follow from printed ones)",
    ...open.slice(0,most).map((n,i)=>(i+1)+". "+n.text+": "+SAYS[n.check](n)+"."),...(open.length>most?["and "+(open.length-most)+" more."]:[]),...stated];
}
