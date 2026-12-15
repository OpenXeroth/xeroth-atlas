import {bytes, demand, hex, insist, sha} from "./record.mjs";

const targetId="urn:xeroth-atlas:question:5ba85d31-5b5e-8bbd-a0f7-7a5f6bf245a9";
const revision="a8ad7fb83bb99818e11ceecfa52467965a9728a6025e46b3e5fca0076a8db5d0";
export const circleInstructions="For calculation replay attach one Python calculation file defining solve(angles). It receives nine class representatives in radians, each representing two examples. Return [original_loss, reduced_loss], both in original loss units (the reduced value is 972 E). Atlas calls the function on the prescribed six-site design, the regular nonagon and a changed input. Keep example output in explanation attachments.";

export function isCircleCalculation(target,milestone,kind){
  return target.id===targetId && target.revision===revision && milestone==="m1" && kind==="calculation";
}

const circleTolerance=1e-9;
const prescribed=(()=>{
  const a=1.40920588,b=0.59454642,pi=Math.PI;
  return {six:[0,0,a,a,-a,-a,pi,pi+b,pi-b],nonagon:Array.from({length:9},(_,i)=>2*pi*i/9)};
})();
// The prescribed examples with their reference losses, as the assistant is told them before it works.
export function circleTask(){
  return {tolerance:circleTolerance,examples:[["Prescribed six-site design",prescribed.six],["Regular nonagon",prescribed.nonagon]]
    .map(([name,angles])=>({name,angles:angles.map(String),expected_loss:String(referenceLoss(angles))}))};
}
export async function circleReplaySpec(files) {
  const programs=files.filter(x=>x.purpose==="calculation");
  demand(programs.length===1 && hex(programs[0].sha256),"calculation_attachment_required","attachment",1);
  const source=programs[0].sha256;
  const {six,nonagon}=prescribed;
  const changed=[...six];
  changed[0]=0.1+parseInt(source.slice(0,8),16)/2**32;
  // Exact decimal strings survive the Atlas canonical serializer and round-trip to binary64.
  const inputs=[six,nonagon,changed].map(angles=>angles.map(String));
  const driver=[
    "import json, math, pathlib, runpy",
    "solve = runpy.run_path(str(pathlib.Path(__file__).with_name('"+source+".py')))['solve']",
    "cases = "+JSON.stringify(inputs),
    "print(json.dumps([solve([float(x) for x in case]) for case in cases], allow_nan=False))",
    "",
  ].join("\n");
  return {version:1,source_sha256:source,inputs,driver,driver_sha256:await sha(driver)};
}

// Independently enumerate the 1,140 unordered multisets of occurrence indices.
// For each anchor occurrence average over the other occurrences of its label.
function referenceLoss(values) {
  const angles=values.map(Number), dots=angles.map(x=>angles.map(y=>Math.cos(x-y)));
  let loss=0;
  for(let i=0;i<18;i++)for(let j=i;j<18;j++)for(let k=j;k<18;k++){
    const labels=[i>>1,j>>1,k>>1];
    for(let r=0;r<3;r++){
      const a=labels[r],b=labels[(r+1)%3],c=labels[(r+2)%3];
      if(a!==b && a!==c)continue;
      loss+=Math.log(Math.exp(dots[a][b])+Math.exp(dots[a][c]))-1;
    }
  }
  return loss;
}

export async function compareCircleReplay(spec,row) {
  insist(row?.input_sha256===spec.driver_sha256,"Missing or mismatched circle input driver",409);
  if(row.ran!==true || row.exit!==0)return {outcome:"failed_execution"};
  if(typeof row.stdout!=="string" || row.stdout.length>4096 || bytes(row.stdout).length!==row.stdout_bytes ||
      await sha(row.stdout)!==row.stdout_sha256)return {outcome:"incomplete_output"};
  let values;
  try{values=JSON.parse(row.stdout);}catch{return {outcome:"invalid_output"};}
  if(!Array.isArray(values) || values.length!==spec.inputs.length ||
      !values.every(pair=>Array.isArray(pair) && pair.length===2 && pair.every(Number.isFinite)))return {outcome:"invalid_output"};
  const cases=spec.inputs.map((angles,i)=>{
    const expected=referenceLoss(angles),[original,reduced]=values[i];
    return {angles,expected:String(expected),original:String(original),reduced:String(reduced),
      matches:Math.abs(original-expected)<=circleTolerance && Math.abs(reduced-expected)<=circleTolerance && Math.abs(original-reduced)<=circleTolerance};
  });
  return {outcome:cases.every(c=>c.matches)?"matches":"differs",driver_sha256:spec.driver_sha256,cases};
}
