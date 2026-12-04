import { reportedTest, probabilityScope } from "./reported-test.mjs";
import { fisherExact } from "./fisher.mjs";
import { checkTable } from "./rounded-counts.mjs";
import { bytes, canonical, insist, sha } from "./record.mjs";
export const checker="atlas-numerical-evidence/1";

export function calculate(input){
  const {method,counts,reported,rule,expected}=input;
  insist(["compatible","incompatible"].includes(expected),"State whether the reported number agrees with the supplied inputs");
  insist(typeof counts==="string" && counts.length<=5000 && typeof reported==="string" && reported.length<=32,"Invalid numerical inputs");
  let output,compatible,scope="Arithmetic on the supplied counts";
  if(method==="reported-significance/v1"){
    insist(rule==="conventional-tails","Use the stated conventional tails for this method");
    const result=reportedTest(counts,reported);
    insist(result.conclusion!=="indeterminate","Numerical boundary unresolved at the supported precision");
    compatible=result.conclusion==="compatible";
    output={conclusion:result.conclusion,tail:result.tail};
    scope=probabilityScope;
  }else if(method==="fisher-exact/v1"){
    const table=counts.trim().split(/\r?\n/).map(row=>row.trim().split(/\s+/).map(k=>{
      insist(/^\d{1,4}$/.test(k),"Enter four nonnegative integer counts");return Number(k);
    }));
    const match=/^(<=|>=|<|>)?\s*(\S+)$/.exec(reported);
    insist(match,"Supply the printed probability or inequality");
    const result=fisherExact(table,rule,match[2],match[1]||"rounded");
    compatible=result.report.compatible;
    output={p_exact:result.p_exact,possible_tables:result.possible_tables};
  }else{
    insist(method==="rounded-pooled-counts/v1","Unknown numerical checker");
    output=checkTable(counts,reported,rule);
    compatible=output.common!==null;
  }
  const conclusion=compatible?"compatible":"incompatible";
  insist(conclusion===expected,"The calculation finds the reported number "+conclusion+" with the supplied inputs");
  return {checker,input:{method,counts,reported,rule,expected},output,scope};
}

export async function numericalEvidence(form,source,locator){
  if(!form.numeric_method)return null;
  const method=form.numeric_method;
  const input={method,counts:String(form.numeric_counts||"").replaceAll("\r\n","\n").trim(),reported:String(form.numeric_reported||"").trim(),
    rule:form.numeric_rule||(method==="fisher-exact/v1"?"two-sided":method==="reported-significance/v1"?"conventional-tails":"either"),expected:form.numeric_expected};
  let result;
  try{result=calculate(input);}catch(e){insist(false,e.message);}
  const body=canonical({...result,source,locator});
  const data=bytes(body),h=await sha(data);
  return {input,file:{data,meta:{purpose:"checker_receipt",media_type:"application/json",sha256:h,bytes:data.length,license:"Apache-2.0",url:"https://archive.atlas.xeroth.ai/objects/sha256/"+h.slice(0,2)+"/"+h}}};
}
export function checkNumericalArtifact(receipt){
  const {source,locator}=receipt;
  insist(typeof source==="string" && /^https?:\/\//.test(source) && typeof locator==="string" && locator.length>0,"Missing numerical source");
  const checked={...calculate(receipt.input),source,locator};
  insist(canonical(checked)===canonical(receipt),"Numerical receipt does not reproduce");
}
