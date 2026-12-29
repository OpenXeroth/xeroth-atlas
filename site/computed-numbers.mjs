// The decimal numbers of a finding beside what its programs printed. Atlas compares them, because a reader passes over a wrong
// digit. The author and the reviewers see what it found. It settles nothing by itself.
import {stagedAttachment} from "./attachments.mjs";
import {byCheckers} from "./proof-admission.mjs";
import {Failure,first} from "./record.mjs";

const raised="⁰¹²³⁴⁵⁶⁷⁸⁹",most=12;
const NUMBER=/(?<![\w.,])([+\-−]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:[eE]([+\-−]?\d{1,3})|\s?(?:×|·|\\times|\\cdot|\*)\s?10(?:\^|\*\*)?\{?([+\-−]?\d{1,3}|[⁺⁻]?[⁰¹²³⁴-⁹]{1,3})\}?)?(?![\d,]*\d*\.\d|\w)(\s?\\?%)?/gu;
// What reads like a number and is a name: an arXiv paper, a part of a text, a version.
const NAMES=/\b\d{4}\.\d{4,5}(?:v\d+)?\b|\b(?:Theorem|Lemma|Proposition|Corollary|Definition|Section|Sec\.|Equation|Eq\.|Figure|Fig\.|Table|Algorithm|Appendix|Chapter|version|v|§)\s*[(~]*[A-Z]?\d+(?:\.\d+)*/giu;
const plain=t=>[...String(t||"").replace(/[−⁻]/g,"-").replace(/⁺/g,"+")].map(c=>raised.includes(c)?raised.indexOf(c):c).join("");
export function numbersIn(text){
  const found=[];
  for(const m of String(text||"").replace(NAMES," ").matchAll(NUMBER)){
    const sign=plain(m[1])==="-"?-1:1,whole=m[2].replaceAll(",",""),part=(m[3]||"").slice(1),power=Number(plain(m[4]??m[5]??0));
    const value=sign*Number(whole+"."+(part||0)+"e"+power),digits=(whole+part).replace(/^0+/,"").length;
    if(Number.isFinite(value))found.push({text:m[0].trim(),value:m[6]?value/100:value,percent:Boolean(m[6]),place:10**(power-part.length)/(m[6]?100:1),digits,exact:!part && m[4]===undefined && m[5]===undefined});
  }
  return found;
}
// Each decimal number of the texts with three digits or more, unless the task or a program gives it: it is printed, or the nearest printed value is.
export function besideOutput(texts,outputs,given=[]){
  const printed=outputs.flatMap(numbersIn),known=new Set(given.flatMap(numbersIn).map(n=>Math.abs(n.value))),said=new Map();
  for(const n of texts.flatMap(numbersIn))if(!n.exact && n.digits>=3 && !known.has(Math.abs(n.value)))said.set(n.text,n);
  return [...said.values()].map(n=>{
    let near=null;
    for(const p of printed)for(const v of p.percent===n.percent?[p.value]:[p.value,p.value/100]){
      const away=Math.abs(Math.abs(v)-Math.abs(n.value));
      if(!near || away<near.away)near={away,text:p.text,place:p.place,exact:p.exact};
    }
    const slack=1+1e-9;
    if(near && near.away<=n.place/2*slack)return {text:n.text,check:"printed"};
    if(near && !near.exact && near.place>n.place && near.away<=near.place/2*slack)return {text:n.text,check:"fewer digits",nearest:near.text};
    return {text:n.text,check:near && near.away<n.place*slack ? "rounded otherwise" : "not printed",...(near?{nearest:near.text}:{})};
  });
}
const decode=b=>new TextDecoder().decode(b);
export async function computedNumbers(env,row,p){
  // The number of a task from the map is compared with its program when it is sent. The checkers settle a proof without this.
  const programs=(p.artifacts||[]).filter(a=>a.purpose==="calculation");
  if(!programs.length || p.mode==="mission" || p.job || byCheckers(p))return [];
  const {owner}=await first(env,"SELECT owner FROM drafts WHERE id=?",row.id);
  const read=purpose=>Promise.all(p.artifacts.filter(a=>a.purpose===purpose).map(a=>stagedAttachment(env,owner,a).then(decode,e=>{if(e instanceof Failure)return "";throw e;})));
  const kept=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='milestone_calculation_receipts'") &&
    await first(env,"SELECT excerpts FROM milestone_calculation_receipts WHERE draft=? AND revision=?",row.id,row.nonce);
  const outputs=[...await read("output"),...Object.values(JSON.parse(kept?.excerpts||"{}")).map(e=>e.stdout_tail||"")].filter(Boolean);
  if(!outputs.length)return [];
  return besideOutput([p.title,p.body],outputs,[...await read("calculation"),JSON.stringify(p.milestone||{})]);
}
const SAYS={"not printed":n=>"not printed"+(n.nearest?". The nearest number there is "+n.nearest:""),"rounded otherwise":n=>"the output prints "+n.nearest+", which rounds to something else. A bound may be cut on purpose. Anything else is a wrong digit",
  "fewer digits":n=>"the output prints only "+n.nearest};
export function numberLines(found){
  const open=found.filter(n=>n.check!=="printed");
  if(!found.length)return [];
  const head="NUMBERS BESIDE THE OUTPUT (a program compared the decimal numbers of the title and the finding with what the attached programs printed. ";
  if(!open.length)return [head+"It found "+(found.length===1?"the one that needs an output":"all "+found.length+" that need one")+". That does not show that each is the right one)"];
  return [head+"It found "+(found.length-open.length)+" of "+found.length+". Ask where each of the others comes from. It can follow from printed ones)",
    ...open.slice(0,most).map((n,i)=>(i+1)+". "+n.text+": "+SAYS[n.check](n)+"."),...(open.length>most?["and "+(open.length-most)+" more."]:[])];
}
