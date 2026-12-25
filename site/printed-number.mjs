import pack from "../schemas/printed-number-pack-v1.json" with {type:"json"};
import {bytes,canonical,first,insist,sha,sql,words} from "./record.mjs";

export async function printedNumberPack(){return {body:pack,sha256:await sha(canonical(pack))};}
const acceptedTable = `CREATE TABLE IF NOT EXISTS reproduced_claims(
 claim TEXT PRIMARY KEY, revision TEXT NOT NULL, publication TEXT UNIQUE NOT NULL REFERENCES publications(id))`;
const decimalPattern=/^([+-]?)(?=\d|\.\d)(\d{0,18})(?:\.(\d{1,18}))?(?:[eE]([+-]?\d{1,2}))?$/;
function decimal(raw){
  const m=typeof raw==="string" && decimalPattern.exec(raw);
  insist(m,"Use a decimal with at most 18 digits on either side of the point and a two-digit exponent");
  return {coefficient:BigInt((m[1]||"")+m[2]+(m[3]||"")),power:Number(m[4]||0)-(m[3]||"").length};
}
export function matchesPrinted(actual,printed){
  const x=decimal(actual),p=decimal(printed),power=Math.min(x.power,p.power);
  const scale=n=>10n**BigInt(n-power);
  const d=x.coefficient*scale(x.power)-p.coefficient*scale(p.power);
  return 2n*(d<0n?-d:d)<=scale(p.power);
}
export async function printedNumber(env,form,target,fields){
  if(form.task_type!=="14")return null;
  const claim=target.content.source_claim;
  insist(claim && !form.milestone && fields.mode==="investigation","Choose a published source claim for its own reproduction",422);
  const published=await first(env,`SELECT p.archived FROM revisions r JOIN publications p ON p.seq=r.seq WHERE r.id=? AND r.revision=?`,target.id,target.revision);
  insist(published?.archived===1,"The selected source claim is awaiting publication",409);
  const spec=await printedNumberPack();
  insist(form.reproduction_pack===spec.sha256,"Use the current printed-number pack",409);
  const sources=fields.artifacts.filter(a=>a.purpose==="calculation");
  insist(sources.length===1 && fields.artifacts.every(a=>["calculation","explanation","checker_receipt"].includes(a.purpose)),"Attach one complete calculation program");
  const printed=form.printed_value;decimal(printed);
  const unescapedNumbers=claim.quote.match(/(?<![\w.])[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?!\w|\.\d)/g)||[];
  insist(unescapedNumbers.includes(printed),"The printed decimal must occur at its original precision in the accepted quotation");
  insist(target.content.sources.some(s=>s.url===fields.source),"Use the original version named by the accepted claim");
  const text=(raw,label)=>{const value=words(raw,label,100);insist(!/[\t\r\n]/.test(value),"Use a single-line "+label);return value;};
  await sql(env,acceptedTable).run();
  insist(!await first(env,"SELECT 1 FROM reproduced_claims WHERE claim=?",target.id),"This claim already has an accepted reproduction",409);
  return {pack_sha256:spec.sha256,claim_sha256:claim.sha256,quantity:text(form.printed_quantity,"quantity"),unit:text(form.printed_unit,"unit"),
    printed,conditions:words(form.printed_conditions,"conditions",1600),inputs:words(form.printed_inputs,"fixed input values or external input version",2000),file:sources[0].sha256};
}
export async function comparePrintedOutput(spec,row){
  if(row.ran!==true || row.exit!==0)return {outcome:"failed_execution"};
  if(typeof row.stdout!=="string" || row.stdout_bytes>320 || bytes(row.stdout).length!==row.stdout_bytes || await sha(row.stdout)!==row.stdout_sha256)
    return {outcome:"incomplete_output"};
  const m=/^([^\t\r\n]+)\t([^\t\r\n]+)\t([^\t\r\n]+)\n$/.exec(row.stdout);
  if(!m || m[0]!==row.stdout || m[1]!==spec.quantity || m[3]!==spec.unit || !decimalPattern.test(m[2])) return {outcome:"invalid_output"};
  return {outcome:matchesPrinted(m[2],spec.printed)?"matches":"differs",value:m[2]};
}
export async function reproductionAward(env,f){
  // A number recomputed as a task from the map is closed with its task.
  if(!f.printed_number || f.job)return null;
  await sql(env,acceptedTable).run();
  insist(!await first(env,"SELECT 1 FROM reproduced_claims WHERE claim=?",f.target.id),"This claim already has an accepted reproduction",409);
  return publication=>sql(env,"INSERT INTO reproduced_claims(claim,revision,publication) VALUES(?,?,?)",f.target.id,f.target.revision,publication);
}
