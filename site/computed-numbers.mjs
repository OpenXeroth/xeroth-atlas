// The decimal numbers of a finding beside what its programs printed. Atlas compares them, because a reader passes over a wrong
// digit. The author and the reviewers see what it found. It settles nothing by itself.
import {outputMeta,stagedAttachment} from "./attachments.mjs";
import {byCheckers} from "./proof-admission.mjs";
import {Failure,first} from "./record.mjs";

const raised="⁰¹²³⁴⁵⁶⁷⁸⁹",most=12,compared=100;
// The text is cut into runs of digits, dots and commas first, and each run is read once. One pattern for the whole of a number
// takes minutes on a long run of digits.
const RUN=/[\d.,]+/g,GROUPED=/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/,DECIMAL=/^(\d*)(?:\.(\d+))?$/;
// What can stand between the parts of a number: white space, a dollar sign, a thin space of LaTeX. An uncertainty stands before the power.
const GAP="(?:[\\s$~]|\\\\[,;! ]|\\{\\})*",END="(?!\\w|\\.\\d)",UPPER="(?:[{(]\\s*)?([+\\-−]?\\d{1,3}|[⁺⁻]?[⁰¹²³⁴-⁹]{1,3})(?:\\s*[)}])?";
const power=end=>new RegExp("(?<spread>(?:\\(\\d{1,4}\\))?(?:"+GAP+"(?:±|\\\\pm|\\+/-)"+GAP+"[\\d.]+)?(?:"+GAP+"\\))?)(?:[eE]([+\\-−]?\\d{1,3})"+end+"|"+GAP+
  "(?:(?:[×·⋅]|\\\\times|\\\\cdot|\\*)"+GAP+"\\{?10\\}?(?:"+GAP+"(?:\\^|\\*\\*))?|[xX]"+GAP+"\\{?10\\}?(?:"+GAP+"(?:\\^|\\*\\*)|(?=[⁺⁻]?[⁰¹²³⁴-⁹])|(?=[\\-−]\\d)))"+UPPER+end+")","uy");
const POWER=power(END);
// The same with anything behind it. What stands before a power is no number by itself.
const SCALED=power("");
// The sign stands on the same line. A percentile is none.
const NEAR=GAP.replace("[\\s$~]","(?:[$~]|[^\\S\\r\\n])"),SIGN="(?:\\\\?%|per ?cent(?:age[ -]points?)?(?!\\w))",PERCENT=new RegExp(NEAR+SIGN,"uy");
// One sign of percent can belong to two numbers: 12.3–15.6%, 12.3 to 15.6% and (12.3 ± 0.4)%. The first is then read both ways.
const SHARED=new RegExp("(?:\\(\\d{1,4}\\))?(?:"+NEAR+"(?:[\\-−–—]{1,3}|to|and|,|±|\\\\pm|\\+/-)"+NEAR+"[+\\-−]?\\d[\\d.]*)?(?:"+NEAR+"\\))?"+NEAR+SIGN,"uy");
// What reads like a number and is a name: an arXiv paper, a part of a text, a version.
const NAMES=/\b10\.\d{4,9}\/\S+|\b\d{4}\.\d{4,5}(?:v\d+)?\b|\b(?:Theorem|Lemma|Proposition|Corollary|Definition|Section|Sec\.|Equation|Eq\.|Figure|Fig\.|Table|Algorithm|Appendix|Chapter|version|v|§)\s*[(~]*[A-Z]?\d+(?:\.\d+)*/giu;
const plain=t=>[...String(t||"").replace(/[−⁻]/g,"-").replace(/⁺/g,"+")].map(c=>raised.includes(c)?raised.indexOf(c):c).join("");
const named=text=>String(text||"").replace(NAMES," ");
const at=(pattern,text,i)=>{pattern.lastIndex=i;return pattern.exec(text);};
// Whether a power, a sign of percent or a second number can follow. Most numbers in a long output stand before a space and a digit.
function goesOn(text,i){
  while(/\s/.test(text[i]||""))i++;
  return i<text.length && !/[0-9A-DF-WYZb-dfg-oq-su-wyz"';:=|\[\]<>/]/.test(text[i]);
}
// The sign of the number that begins at i: 1, -1, or 0 where a dash can also be a range or a subtraction. Any sign then agrees.
function signAt(text,i){
  const before=text.slice(Math.max(0,i-24),i),dash=/([+\-−–]+)((?:[\s$~{}]|\\[,;! ]|\\[A-Za-z]+\{)*)$/.exec(before);
  if(!dash || /\+\/[-−]$/.test(before.slice(0,dash.index)+dash[1]) || !/[-−–]$/.test(dash[1]) || /^\+/.test(dash[1]))return 1;
  const all=before.slice(0,dash.index),prior=all.replace(/(?:[\s$~{]|\\[,;!])+$/,""),space=all.slice(prior.length),apart=/[\s~]/.test(dash[2]);
  if(dash[1]==="–")return 0;
  if(dash[1].length>1)return /[\d)\]%}]$/.test(prior)?1:0;
  if(/[,;:([{=<>|&*/×·⋅≈≤≥±^"']$|\\[A-Za-z]+$/.test(prior) || /(?:^|\s)\$$/.test(space))return -1;
  return prior==="" || /[\s~]/.test(space) ? apart?0:-1 : 0;
}
function* read(text){
  const runs=new RegExp(RUN);
  for(let run;run=runs.exec(text);){
    let start=run.index;
    // 12,345.60 is one number, and 1,0.6667 is two.
    let size=run[0].length;
    while(size && ".,".includes(run[0][size-1]))size--;
    const whole=run[0].slice(0,size);
    for(const piece of GROUPED.test(whole)?[whole]:whole.split(",")){
      const from=start,parts=piece && DECIMAL.exec(piece.replaceAll(",",""));
      start+=piece.length+1;
      if(!parts || from===run.index && /\w/.test(text[from-1]||""))continue;
      let end=from+piece.length;
      const more=goesOn(text,end),power=more ? at(POWER,text,end) : null,spread=power?.groups.spread||"";
      if(power)end+=power[0].length;
      if(/\w/.test(text[end]||""))continue;
      // An uncertainty is a number of its own.
      if(!/±|\\pm|\+\/-/.test(spread))runs.lastIndex=Math.max(runs.lastIndex,end);
      const percent=more ? at(PERCENT,text,end) : null;
      const either=more && !percent && Boolean(at(SHARED,text,end));
      if(percent)end+=percent[0].length;
      const sign=signAt(text,from),dash=sign<0?(/[-−]/.test(text[from-1])?text[from-1]:"-"):"";
      const [,units,part=""]=parts,ten=Number(plain(power?.[2]??power?.[3]??0)),value=(sign||1)*Number((units||0)+"."+(part||0)+"e"+ten);
      if(Number.isFinite(value))yield {text:dash+(spread ? piece+text.slice(from+piece.length+spread.length,end) : text.slice(from,end)).trim(),value:percent?value/100:value,unsigned:!sign,percent:Boolean(percent),either,place:10**(ten-part.length)/(percent?100:1),digits:(units+part).replace(/^0+/,"").length,exact:!part && !power};
    }
  }
}
// A finding is prose, and a line of it can end before the sign of percent.
export const numbersIn=text=>[...read(named(text).replace(/\r?\n(?![^\S\n]*\n)/g," "))];
// Every number that a program printed, whatever stands before or after it, such as the row 1,0.6667,1.27s.
// A name such as arXiv:2101.01234 is no number there either. Without the word before it, it is what a program printed.
function* printedIn(text){
  const all=String(text||"").replace(/\barxiv\W{0,3}\d{4}\.\d{4,5}/giu," ").replace(/(\d\.?)[dD]([+\-]\d{1,3})(?!\d)/g,"$1e$2");
  yield* read(all);
  const whole=function*(digits,from,to){
    const more=goesOn(all,to),power=more ? at(SCALED,all,to) : null,sign=signAt(all,from),end=to+(power?.[0].length||0),bare=more && !digits.endsWith("%"),percent=bare && at(PERCENT,all,end),either=bare && !percent && Boolean(at(SHARED,all,end));
    for(const n of read(digits.replace(/\.(?!\d)/,"")+(power?power[0].slice(power.groups.spread.length):"")+(percent?"%":"")))yield sign===1 && !either?n:{...n,either,value:sign<0?-n.value:n.value,unsigned:!sign,text:(sign<0?"-":"")+n.text};
  };
  for(const m of all.matchAll(/\.(\.\d+(?:[eE][+\-−]?\d{1,3})?)/g))if(!at(SCALED,all,m.index+m[0].length))yield* read(m[1]);
  for(const m of all.matchAll(/(?<![\d.,])\d{1,3}(?:,\d{3})+\.\d+/g))yield* whole(m[0],m.index,m.index+m[0].length);
  for(const m of all.matchAll(/(?:\d+\.?\d*|(?<!\.)\.\d+)(?:[eE][+\-−]?\d{1,3})?(?:\s?%)?/gu))yield* whole(m[0],m.index,m.index+m[0].length);
}
// Each decimal number of the texts with three digits or more: it is printed, or what comes closest to it is. One that the task
// or a program states is told apart, because a program can hold a number that it never computes.
// The first hundred are compared. It keeps one printed number for each number of the finding, because an output can hold a million of them.
const longest=2e6,slack=1+1e-9;
export function besideOutput(texts,outputs,given=[]){
  const said=new Map();
  for(const n of texts.flatMap(numbersIn))if(!n.exact && n.digits>=3)said.set(n.text,{...n,either:n.either || Boolean(said.get(n.text)?.either),near:null,known:false});
  const wanted=[...said.values()].slice(0,compared),output=[...new Set(outputs)];
  if(!wanted.length)return [];
  if([...output,...given].reduce((n,t)=>n+t.length,0)>longest)return [{text:"",check:"too long"}];
  for(const text of given)for(const p of printedIn(text))for(const n of wanted)n.known||=p.value===n.value || (p.unsigned || n.unsigned) && Math.abs(p.value)===Math.abs(n.value);
  // What is found needs no further look.
  let open=wanted;
  for(const text of output){
    // A number that was printed before tells nothing new.
    const seen=new Set();
    for(const p of printedIn(text)){
      if(!open.length)break;
      const key=(p.unsigned?"?":"")+(p.either?"%":"")+p.text;
      if(seen.has(key))continue;
      if(seen.size<20000)seen.add(key);
      let found=false;
      for(const n of open){
        // Either number can stand for a hundredth of itself where a sign of percent may belong to it. A finding in percent can
        // also stand beside an output that leaves the sign out: 35.4 % and 35.4.
        const any=p.unsigned || n.unsigned,many=p.either || n.percent && !p.percent?2:1;
        for(let a=n.either?1:0;a>=0;a--)for(let b=0;b<many;b++){
          const said=a?n.value/100:n.value,place=a?n.place/100:n.place,value=b?p.value/100:p.value;
          const away=(any?Math.abs(Math.abs(value)-Math.abs(said)):Math.abs(value-said))/place;
          // A sign that may belong to another number can bear a number out. It never says what stands nearest: 12.34, 95% CI.
          if((!n.near || away<n.near.away) && (!(a || b && !n.percent) || away<=slack/2)){
            n.near={away,text:p.text,step:(b?p.place/100:p.place)/place,exact:p.exact};
            found||=away<=slack/2;
          }
          if(!any && !n.turned && Math.abs(value+said)<=place/2*slack)n.turned=p.text;
        }
      }
      if(found)open=open.filter(n=>!(n.near?.away<=slack/2));
    }
  }
  const cut=t=>t.length>30?t.slice(0,30)+"…":t;
  return wanted.map(({text,near,known,turned})=>{
    if(near && near.away<=slack/2)return {text,check:"printed"};
    if(turned)return {text,check:"other sign",nearest:cut(turned)};
    if(known)return {text,check:"given"};
    if(near && !near.exact && near.step>1 && near.away<=near.step/2*slack)return {text,check:"fewer digits",nearest:cut(near.text)};
    return {text,check:near && near.away<slack ? "rounded otherwise" : "not printed",...(near?{nearest:cut(near.text)}:{})};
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
  "other sign":n=>"the output prints "+n.nearest+", which has the other sign. See that the finding says which way it goes",
  "fewer digits":n=>"the output prints only "+n.nearest};
export function numberLines(found){
  const given=found.filter(n=>n.check==="given"),asked=found.filter(n=>n.check!=="given"),open=asked.filter(n=>n.check!=="printed");
  if(!found.length)return [];
  if(found[0].check==="too long")return ["NUMBERS BESIDE THE OUTPUT: the output is too long for Atlas to compare the numbers of the finding with it."];
  const stated=given.length ? ["Not printed, and stated in the program or the task: "+given.slice(0,most).map(n=>n.text).join(", ")+(given.length>most?" and "+(given.length-most)+" more":"")+". See that none of them is offered as a result."] : [];
  const head="NUMBERS BESIDE THE OUTPUT (a program compared the decimal numbers of the title and the finding, up to the first "+compared+", with what the attached programs printed. ";
  if(!open.length)return [head+"It found "+(!asked.length?"none that needs an output":asked.length===1?"the one that needs an output":"all "+asked.length+" that need one")+". That does not show that each is the right one)",...stated];
  return [head+"It found "+(asked.length-open.length)+" of "+asked.length+". Ask where each of the others comes from. It can follow from printed ones)",
    ...open.slice(0,most).map((n,i)=>(i+1)+". "+n.text+": "+SAYS[n.check](n)+"."),...(open.length>most?["and "+(open.length-most)+" more."]:[]),...stated];
}
