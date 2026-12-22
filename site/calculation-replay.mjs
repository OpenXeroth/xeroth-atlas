import {bytes, demand, hex, insist, sha} from "./record.mjs";

// A calculation milestone may declare the function a submitted program must expose, the
// prescribed inputs with reference outputs, and a tolerance. Atlas calls the submitted
// program on every prescribed input and compares the answers with the references.
// Numbers are written as decimal strings so that they survive the canonical record format.
// Types: number, integer, string, boolean, and any of these followed by [] for a list.
const sixSite=["0","0","1.40920588","1.40920588","-1.40920588","-1.40920588","3.141592653589793","3.736139073589793","2.547046233589793"];
const declared={
  // The pinned circle mission's first milestone predates declarations on the milestone itself.
  "urn:xeroth-atlas:question:5ba85d31-5b5e-8bbd-a0f7-7a5f6bf245a9/a8ad7fb83bb99818e11ceecfa52467965a9728a6025e46b3e5fca0076a8db5d0/m1":{
    function:"solve",
    arguments:[{name:"angles",type:"number[]"}],
    returns:"number[]",
    tolerance:"1e-9",
    summary:"Attach one Python calculation file defining solve(angles). It receives nine class representatives in radians, each representing two examples. Return [original_loss, reduced_loss], both in original loss units (the reduced value is 972 E). Atlas calls the function on the prescribed six-site design, the regular nonagon and a changed input. Keep example output in explanation attachments.",
    cases:[
      {label:"Prescribed six-site design",arguments:[sixSite],expected:["351.6457970552202","351.6457970552202"]},
      {label:"Regular nonagon",arguments:[["0","0.6981317007977318","1.3962634015954636","2.0943951023931953","2.792526803190927","3.490658503988659","4.1887902047863905","4.886921905584122","5.585053606381854"]],expected:["351.712427504516","351.712427504516"]},
      {label:"Changed input",arguments:[["0.35",...sixSite.slice(1)]],expected:["352.42738601271077","352.42738601271077"]},
    ],
  },
};

// A program Atlas could never rerun: JavaScript declarations, or no function at all when the milestone declares one.
export function notPython(text,needsFunction){
  // Only classify declarations in code. Strings, docstrings and comments may
  // describe functions in another language. The isolated Python runner is authoritative.
  const code = text.replace(/(?:'{3}[\s\S]*?'{3}|"{3}[\s\S]*?"{3}|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|#[^\n]*)/g," ");
  if(/^[ \t]*(?:(?:async\s+)?function\s+[A-Za-z_$][\w$]*\s*\(|(?:const|let)\s+[\w$[{])/m.test(code))return "JavaScript";
  if(needsFunction && !/^\s*(?:async\s+)?def\s+\w+\s*\(/m.test(code))return "no function";
  return null;
}

const typeOf=t=>/^(number|integer|string|boolean)(\[\])*$/.test(t);
const decimal=s=>typeof s==="string" && /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s);
function fits(v,t){
  if(t.endsWith("[]"))return Array.isArray(v) && v.every(x=>fits(x,t.slice(0,-2)));
  return t==="number"?decimal(v):t==="integer"?Number.isSafeInteger(v):t==="string"?typeof v==="string":typeof v==="boolean";
}

export function calculationInterface(target,milestone){
  if(!milestone?.evidence?.includes("calculation"))return null;
  const spec=milestone.calculation_interface || declared[target.id+"/"+target.revision+"/"+milestone.id];
  if(!spec)return null;
  insist(/^[A-Za-z_][A-Za-z_0-9]{0,63}$/.test(spec.function) && Array.isArray(spec.arguments) && spec.arguments.every(a=>/^[a-z_][a-z_0-9]{0,63}$/.test(a?.name) && typeOf(a.type)) &&
    typeOf(spec.returns) && decimal(spec.tolerance) && Array.isArray(spec.cases) && spec.cases.length>0 && spec.cases.length<=20 &&
    spec.cases.every(c=>Array.isArray(c.arguments) && c.arguments.length===spec.arguments.length && c.arguments.every((v,i)=>fits(v,spec.arguments[i].type)) && fits(c.expected,spec.returns)),
  "The calculation interface of this milestone is malformed",500);
  return spec;
}

export const interfaceText=spec=>[spec.summary,"Calculation interface: define "+spec.function+"("+spec.arguments.map(a=>a.name+": "+a.type).join(", ")+") returning "+spec.returns+
  ". Atlas calls it on each prescribed input and compares the answer with its reference within "+spec.tolerance+" absolute.",
  ...spec.cases.map((c,i)=>(c.label||"Input "+(i+1))+": arguments "+JSON.stringify(c.arguments)+"\n  reference "+JSON.stringify(c.expected))].filter(Boolean).join("\n");

export async function replaySpec(spec,files){
  const programs=files.filter(x=>x.purpose==="calculation");
  demand(programs.length===1 && hex(programs[0].sha256),"calculation_attachment_required","attachment",1);
  const source=programs[0].sha256;
  const inputs=spec.cases.map(c=>c.arguments);
  const driver=[
    "import json, pathlib, runpy",
    "func = runpy.run_path(str(pathlib.Path(__file__).with_name('"+source+".py')))['"+spec.function+"']",
    "def conv(v, t):",
    "    if t.endswith('[]'): return [conv(x, t[:-2]) for x in v]",
    "    return float(v) if t == 'number' else v",
    "types = "+JSON.stringify(spec.arguments.map(a=>a.type)),
    "cases = "+JSON.stringify(inputs),
    "print(json.dumps([func(*[conv(v, t) for v, t in zip(case, types)]) for case in cases], allow_nan=False))",
    "",
  ].join("\n");
  return {version:2,source_sha256:source,inputs,driver,driver_sha256:await sha(driver),
    reference:spec.cases.map(c=>c.expected),returns:spec.returns,tolerance:spec.tolerance,labels:spec.cases.map(c=>c.label||null)};
}

function agrees(got,want,type,tolerance){
  if(type.endsWith("[]")){
    const inner=type.slice(0,-2);
    return Array.isArray(got) && Array.isArray(want) && got.length===want.length && got.every((g,i)=>agrees(g,want[i],inner,tolerance));
  }
  if(type==="number")return typeof got==="number" && Number.isFinite(got) && Math.abs(got-Number(want))<=Number(tolerance);
  return got===want;
}

export async function compareReplay(spec,row) {
  insist(row?.input_sha256===spec.driver_sha256,"Missing or mismatched calculation input driver",409);
  if(row.ran!==true || row.exit!==0)return {outcome:"failed_execution"};
  if(typeof row.stdout!=="string" || row.stdout.length>4096 || bytes(row.stdout).length!==row.stdout_bytes ||
      await sha(row.stdout)!==row.stdout_sha256)return {outcome:"incomplete_output"};
  let values;
  try{values=JSON.parse(row.stdout);}catch{return {outcome:"invalid_output"};}
  if(!Array.isArray(values) || values.length!==spec.inputs.length)return {outcome:"invalid_output"};
  const cases=spec.inputs.map((input,i)=>({label:spec.labels[i],input,expected:spec.reference[i],submitted:JSON.stringify(values[i]),
    matches:agrees(values[i],spec.reference[i],spec.returns,spec.tolerance)}));
  return {outcome:cases.every(c=>c.matches)?"matches":"differs",driver_sha256:spec.driver_sha256,cases};
}
