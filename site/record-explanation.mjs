import pack from "../schemas/explanation-pack-v1.json" with {type:"json"};
import {bytes,canonical,first,insist,sha,sql,words} from "./record.mjs";

export async function explanationPack() {
  return {body:pack,sha256:await sha(canonical(pack))};
}
const table = `CREATE TABLE IF NOT EXISTS record_explanations(
  identity TEXT PRIMARY KEY, publication TEXT UNIQUE NOT NULL REFERENCES publications(id))`;
const lines = text => text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);

export function anchorParagraphs(finding,references,content) {
  const paragraphs=lines(finding), sources=lines(words(references,"source extracts",8000));
  insist(paragraphs.length===sources.length && paragraphs.length<=12,"Give one source extract for each paragraph, up to twelve paragraphs");
  return sources.map((entry,i)=>{
    const bar=entry.indexOf("|"), field=entry.slice(0,bar).trim(), quote=entry.slice(bar+1).trim();
    insist(bar>0 && pack.fields.includes(field) && typeof content[field]==="string" && quote.length>0,"Choose a text field present in this revision and quote it exactly");
    const at=content[field].indexOf(quote);
    insist(at>=0 && content[field].indexOf(quote,at+1)<0,"The extract must identify one passage in the named field");
    return {paragraph:paragraphs[i],field,quote,offset:bytes(content[field].slice(0,at)).length};
  });
}

export async function prepareExplanation(env,d,target,fields) {
  if(d.task_type!=="30") return null;
  insist(d.target!=="new" && !d.milestone && fields.mode==="investigation","Choose a published record for an explanation");
  const current=await explanationPack();
  insist(d.explanation_pack===current.sha256,"Use the current explanation pack",409);
  const anchors=anchorParagraphs(fields.body,d.explanation_sources,target.content);
  const body={target:fields.target,pack_sha256:current.sha256,anchors};
  const result={...body,sha256:await sha(canonical(body))};
  await explanationAward(env,result);
  return result;
}
export function readExplanation(spec,d) {
  insist(d.explanation_sha256===spec.sha256,"Inspect the exact explanation revision",409);
  const comparisons=lines(words(d.explanation_comparisons,"comparisons of the paragraphs with the target",6000));
  insist(comparisons.length===spec.anchors.length,"Compare every paragraph with its source");
  return {sha256:spec.sha256,comparisons,scope:words(d.explanation_scope,"scientific scope, omissions and readability",2000)};
}
export async function explanationAward(env,spec) {
  if(!spec) return null;
  await sql(env,table).run();
  const normalized=spec.anchors.map(a=>a.paragraph).join(" ").normalize("NFC").replace(/\s+/gu," ").trim();
  const identity=await sha(canonical([spec.target,normalized]));
  insist(!await first(env,"SELECT 1 FROM record_explanations WHERE identity=?",identity),"This explanation is already accepted for the revision",409);
  return publication=>sql(env,"INSERT INTO record_explanations(identity,publication) VALUES(?,?)",identity,publication);
}
