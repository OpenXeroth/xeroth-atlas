// The published form of each kind of job: how an assistant is asked for an answer, and how the answer is shown in words.
import history from "../schemas/instructions.json" with {type: "json"};
import packs from "../schemas/jobs-v1.json" with {type: "json"};

export {packs};
export function form(spec,name,depth=0){
  const pad="  ".repeat(depth)+"- ",must=spec.optional?" (optional)":"",help=spec.help?": "+spec.help:"";
  const size=spec.text?" "+(spec.text[0]>1?"From "+spec.text[0]+" to ":"At most ")+spec.text[1]+" characters.":"";
  if(spec.of)return [pad+name+must+(spec.list?", a list"+(spec.list[0]?" of at least "+spec.list[0]:"")+" and at most "+spec.list[1]:", an object")+help,...Object.entries(spec.of).flatMap(([k,s])=>form(s,k,depth+1))];
  return [pad+name+must+(spec.choice?", one of "+spec.choice.join(", "):spec.claims?", a list of records":spec.numbers?", a list of numbers":spec.items?", a list of items or ranges such as E4-E9":"")+help+(help && !/[.?]$/.test(help)?".":"")+size];
}

const label=k=>k.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
const single=k=>k.replace(/ies$/,"y").replace(/(ch|sh|ss|x)es$/,"$1").replace(/s$/,"");
function rows(spec,value,name,depth){
  if(value===undefined)return [];
  if(spec.list)return value.flatMap((v,i)=>[{depth,label:label(single(name))+" "+(i+1)},...Object.entries(spec.of).flatMap(([k,s])=>rows(s,v[k],k,depth+1))]);
  if(spec.of)return [{depth,label:label(name)},...Object.entries(spec.of).flatMap(([k,s])=>rows(s,value[k],k,depth+1))];
  return [{depth,label:label(name),value:Array.isArray(value)?value.map(v=>String(v).replace(/^claims\//,"")).join(", "):spec.shown?.[spec.choice.indexOf(value)]??value,...(spec.quote?{quote:true}:{})}];
}
// The answer in words, by the same form the assistant filled in.
export const answerRows=job=>Object.entries(packs[job.kind].answer).flatMap(([k,s])=>rows(s,job.answer[k],k,0));
export const answerLines=job=>answerRows(job).map(r=>"  ".repeat(r.depth)+r.label+(r.value===undefined?"":": "+(r.quote?"“"+r.value+"”":r.value)));

// The texts of an answer that can be put right without a new review of the whole: each stands beside the finding and is not
// the finding itself. Choices, records, quotations and the core of a result are closed.
function open(spec,value,path,found){
  if(value===undefined)return value;
  if(spec.list)return value.map((v,i)=>open({of:spec.of},v,path+"["+(i+1)+"]",found));
  if(spec.of)return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,open(spec.of[k],v,path+"."+k,found)]));
  if(!spec.text || spec.core)return value;
  found.set(path,value);
  return "";
}
export function answerTexts(job){
  const texts=new Map(),closed=open({of:packs[job.kind].answer},job.answer,"answer",texts);
  return {texts,closed};
}

// Licences that let Atlas print a long passage of a paper. From any other paper the public record keeps one sentence of each
// quotation. Reviewers read the whole quotation, and the file that holds it is named beside the answer.
const FREE=/creativecommons\.org\/(?:licenses\/(?:by\/[34]\.0|by-sa\/4\.0)|publicdomain\/zero\/1\.0)/,LONGEST=420;
const count=(t,p)=>(t.match(p)||[]).length;
const whole=t=>count(t,/(?<!\\)\$/g)%2===0 && [[/\\begin\b/g,/\\end\b/g],[/\\\[/g,/\\\]/g],[/\\\(/g,/\\\)/g],[/(?<!\\)\{/g,/(?<!\\)\}/g]].every(([a,b])=>count(t,a)===count(t,b));
const terms=t=>new Set(String(t).toLowerCase().match(/[a-z]{3,}|\d+(?:\.\d+)?/g)||[]);
// The sentence of a long quotation that stands nearest to what was said about it, copied exactly.
export function oneSentence(quote,near=""){
  if(quote.length<=LONGEST)return quote;
  const want=terms(near),pieces=[];
  let from=0;
  for(const m of [...quote.matchAll(/[.!?](?=\s)|\n\s*\n|$/g)]){
    const piece=quote.slice(from,m.index+(/^[.!?]/.test(m[0])?1:0)).trim();
    if(piece.length>LONGEST || !whole(piece)){if(piece.length>LONGEST)from=m.index+m[0].length;continue;}
    from=m.index+m[0].length;
    if(piece.length>=12){const has=terms(piece);pieces.push([[...has].filter(w=>want.has(w)).length/(Math.sqrt(has.size)+1),piece]);}
  }
  if(pieces.length)return pieces.reduce((a,b)=>b[0]>a[0]?b:a)[1];
  let cut=quote.slice(0,LONGEST).replace(/\s+\S*$/,"");
  while(!whole(cut)){
    const at=Math.max(...["$","\\begin","\\[","\\(","{"].map(k=>cut.lastIndexOf(k)));
    if(at<12)return quote.slice(0,LONGEST).replace(/\s+\S*$/,"");
    cut=cut.slice(0,at).trimEnd();
  }
  return cut;
}
function shorten(spec,value,path,cuts,near=""){
  if(value===undefined)return value;
  if(spec.list)return value.map((v,i)=>shorten({of:spec.of},v,path+"["+(i+1)+"]",cuts));
  if(spec.of){
    const beside=value.statement||value.says||value.how||value.why||value.because||value.compared;
    return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,shorten(spec.of[k],v,path+"."+k,cuts,beside)]));
  }
  if(!spec.quote)return value;
  const short=oneSentence(value,near);
  if(short!==value)cuts.push(path);
  return short;
}
// The answer as the public record prints it. sha256 stays the fingerprint of the answer that the reviewers read.
export function publicJob(job){
  if(FREE.test(job.licence||""))return job;
  const shortened=[],answer=shorten({of:packs[job.kind].answer},job.answer,"answer",shortened);
  return {...job,answer,...(shortened.length?{shortened}:{})};
}
// A version of the instructions for one kind of work, by its fingerprint.
export const versionName=(id,sha256)=>{const v=history[id]?.find(v=>v.sha256===sha256);return v ? "version "+v.version : "version "+sha256.slice(0,12);};
