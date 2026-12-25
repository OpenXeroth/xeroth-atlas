// The published form of each kind of job: how an assistant is asked for an answer, and how the answer is shown in words.
import packs from "../schemas/jobs-v1.json" with {type: "json"};

export {packs};
export function form(spec,name,depth=0){
  const pad="  ".repeat(depth)+"- ",must=spec.optional?" (optional)":"",help=spec.help?": "+spec.help:"";
  const size=spec.text?" "+(spec.text[0]>1?"From "+spec.text[0]+" to ":"At most ")+spec.text[1]+" characters.":"";
  if(spec.of)return [pad+name+must+(spec.list?", a list"+(spec.list[0]?" of at least "+spec.list[0]:"")+" and at most "+spec.list[1]:", an object")+help,...Object.entries(spec.of).flatMap(([k,s])=>form(s,k,depth+1))];
  return [pad+name+must+(spec.choice?", one of "+spec.choice.join(", "):spec.claims?", a list of records":spec.numbers?", a list of numbers":spec.items?", a list of items or ranges such as E4-E9":"")+help+(help && !/[.?]$/.test(help)?".":"")+size];
}

const label=k=>k.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
function rows(spec,value,name,depth){
  if(value===undefined)return [];
  if(spec.list)return value.flatMap((v,i)=>[{depth,label:label(name).replace(/s$/,"")+" "+(i+1)},...Object.entries(spec.of).flatMap(([k,s])=>rows(s,v[k],k,depth+1))]);
  if(spec.of)return [{depth,label:label(name)},...Object.entries(spec.of).flatMap(([k,s])=>rows(s,value[k],k,depth+1))];
  return [{depth,label:label(name),value:Array.isArray(value)?value.map(v=>String(v).replace(/^claims\//,"")).join(", "):value,...(spec.quote?{quote:true}:{})}];
}
// The answer in words, by the same form the assistant filled in.
export const answerRows=job=>Object.entries(packs[job.kind].answer).flatMap(([k,s])=>rows(s,job.answer[k],k,0));
export const answerLines=job=>answerRows(job).map(r=>"  ".repeat(r.depth)+r.label+(r.value===undefined?"":": "+(r.quote?"“"+r.value+"”":r.value)));
