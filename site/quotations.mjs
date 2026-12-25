// A mission's quotations are compared with their sources before a referee sees them. A match shows only what the source
// printed. Whether it supports the mission is for the referees.
import {openPaper} from "./admit-paper.mjs";
import {pdfName} from "./pdf-text.mjs";
import {versionedPaper} from "./source-authority.mjs";
import {aetherRecord} from "./aether.mjs";
import {Failure,external,first,sha,sql,words} from "./record.mjs";

const greek={α:"alpha",β:"beta",γ:"gamma",δ:"delta",ε:"epsilon",ϵ:"epsilon",ζ:"zeta",η:"eta",θ:"theta",κ:"kappa",λ:"lambda",μ:"mu",ν:"nu",ξ:"xi",π:"pi",ρ:"rho",σ:"sigma",τ:"tau",φ:"phi",ϕ:"phi",χ:"chi",ψ:"psi",ω:"omega",
  Γ:"gamma",Δ:"delta",Θ:"theta",Λ:"lambda",Σ:"sigma",Φ:"phi",Ψ:"psi",Ω:"omega"};
// Letters are what survives typesetting. Spaces, hyphens, ligatures, accents, case and digits differ between a paper's TeX and its page.
export const letters=t=>t.normalize("NFKD").replace(/[α-ωϵϕΓ-Ω]/g,c=>greek[c]||"").replace(/[^A-Za-z]/g,"").toLowerCase();
const silent=/\\(?:emph|text[a-z]*|math[a-z]+|operatorname|left|right|[bB]ig[glr]*|q?quad|displaystyle|limits|nolimits|bm|boldsymbol|rm|bf|it|tt|sf|em|underline|overline|hat|bar|tilde|widehat|widetilde|vec|d?dot|item|(?:sub)*section|paragraph|par|noindent|footnote|url)(?![A-Za-z])\*?/g;
const typeset=tex=>letters(tex.replace(/(?<!\\)%[^\n]*/g,"").replace(/\\(?:label|[a-zA-Z]*ref|cite[a-z]*|input|include|[vh]space|includegraphics|begin|end)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g," ").replace(silent," "));
// Prose between the formulas of a quotation. Two letters or fewer, or anything with a digit or symbol in it, may be typeset differently.
function prose(quote){
  const runs=[""];
  for(const w of quote.split(/\s+/)){
    const plain=w.replace(/^[("“‘\[]+|[)"”’\],.;:!?]+$/g,"");
    if(/^[\p{L}'’‐-]{3,}$/u.test(plain) || /^(?:a|an|as|at|be|by|he|if|in|is|it|no|of|on|or|so|to|us|we)$/i.test(plain))runs[runs.length-1]+=" "+plain;
    else runs.push("");
  }
  return runs.map(letters).filter(r=>r.length>=12);
}
export function printed(quote,source,isTex=true){
  const text=isTex?typeset(source):letters(source);
  let from=0,compared=false;
  for(const part of quote.split(/\s*(?:\[?(?:…|\.\.\.)\]?)\s*/).filter(p=>letters(p))){
    const said=letters(part),whole=text.indexOf(said,from);
    // A few letters turn up in any text, so they show nothing.
    if(whole>=0){from=whole+said.length;compared||=said.length>=12;continue;}
    const runs=prose(part);
    if(!runs.length)return "formulas only";
    // Each stretch of prose has to follow the one before it, with no more than a formula between them.
    let start=text.indexOf(runs[0],from),end=-1;
    for(;start>=0;start=text.indexOf(runs[0],start+1)){
      end=start+runs[0].length;
      if(runs.slice(1).every(r=>{const at=text.indexOf(r,end);if(at<0 || at-end>400)return false;end=at+r.length;return true;}))break;
    }
    if(start<0)return "not found";
    from=end;compared=true;
  }
  return compared ? "found" : "formulas only";
}

const table="CREATE TABLE IF NOT EXISTS quotation_checks(source TEXT NOT NULL,quote TEXT NOT NULL,result TEXT NOT NULL,checked TEXT NOT NULL,PRIMARY KEY(source,quote))";
const paperOf=source=>/^https:\/\/arxiv\.org\/(?:abs|pdf|src|html)\/([^?#]+?)(?:\.pdf)?$/.exec(source)?.[1];
const recordOf=source=>/^https:\/\/atlas\.xeroth\.ai\/records\/([^/]+)\/revisions\/([a-f0-9]{64})$/.exec(source);
export async function sourceText(env,source,fetcher){
  const paper=paperOf(source),record=recordOf(source);
  if(paper && versionedPaper.test(paper)){
    const {members}=await openPaper(paper,fetcher);
    return {tex:!members.has(pdfName),text:[...members.values()].map(d=>new TextDecoder("utf-8").decode(d)).join("\n")};
  }
  if(record){
    const id=decodeURIComponent(record[1]),stored=await first(env,"SELECT body FROM revisions WHERE id=? AND revision=?",id,record[2]);
    const r=stored ? JSON.parse(stored.body) : (await aetherRecord(env,id,record[2]))?.record;
    if(r)return {tex:false,text:[r.content.title,r.content.body].join("\n")};
  }
  return null;
}
const limit=600,most=20;
const refuse=(ok,code,explanation,status=422)=>{if(!ok)throw new Failure(status,explanation,{code,field:"quotations",limit:null,explanation});};
// One quotation on each line: the exact words | link to the version | place in it
export async function readQuotations(env,text,fetcher=fetch){
  const rows=String(text||"").split("\n").map(l=>l.trim()).filter(Boolean);
  refuse(rows.length<=most,"quotations_too_many","Give at most "+most+" quotations.");
  const quotes=rows.map(row=>{
    const cut=/^(.*\S)\s*\|\s*(https:\/\/\S+)\s*\|\s*(\S.*)$/.exec(row);
    refuse(cut,"quotation_invalid","Write each quotation on one line as: the exact words | https link to the version | where in it. This line is different: "+row.slice(0,200));
    const quote=cut[1].replace(/^[“"]|[”"]$/g,"").trim();
    refuse(quote.length>=12 && quote.length<=limit,"quotation_length","A quotation has between 12 and "+limit+" characters: "+quote.slice(0,200));
    return {text:quote,source:external(cut[2]),locator:words(cut[3],"place in the source",300)};
  });
  if(!quotes.length)return [];
  await sql(env,table).run();
  const opened=new Map();
  const open=source=>{if(!opened.has(source))opened.set(source,sourceText(env,source,fetcher).catch(e=>{if(e.status && e.status<600)return null;throw e;}));return opened.get(source);};
  const checked=[];
  for(const q of quotes){
    const key=await sha(q.text),before=await first(env,"SELECT result FROM quotation_checks WHERE source=? AND quote=?",q.source,key);
    let check=before?.result;
    if(!check){
      const source=await open(q.source);
      check=source ? printed(q.text,source.text,source.tex) : "source text not available";
      if(source)await sql(env,"INSERT OR IGNORE INTO quotation_checks VALUES(?,?,?,?)",q.source,key,check,new Date().toISOString()).run();
    }
    refuse(check!=="not found","quotation_not_found","These words are not in the source at "+q.source+": “"+q.text.slice(0,200)+"”. Copy them exactly, or take off the quotation marks and say it in your own words.",409);
    checked.push({...q,check});
  }
  return checked;
}
// Anything between quotation marks is presented as someone's words, so it needs its source.
export function requireSources(texts,quotes){
  const words=undeclared(texts,quotes);
  refuse(!words,"quotation_without_source","This is in quotation marks and has no source: “"+words+"”. Add it to quotations as: the exact words | https link to the version | where in it. If they are your own words, take off the quotation marks.");
}
export const marks=/“([^”]{25,})”|(?<![\w=(,\[{])"([^"\n]{25,})"/g;
function undeclared(texts,quotes){
  const declared=quotes.map(q=>letters(q.text));
  for(const t of texts)for(const m of String(t||"").matchAll(marks)){
    const said=letters(m[1]||m[2]);
    if(said.length>=20 && !declared.some(d=>d.includes(said)))return (m[1]||m[2]).slice(0,200);
  }
  return null;
}
export const quotationLines=quotes=>(quotes||[]).map(q=>[q.text,q.source,q.locator].join(" | ")).join("\n");
export const quotationReport=quotes=>quotes?.length ? ["QUOTATIONS (Atlas compared the words with the source. A match shows only what the source printed. Judge whether it supports the mission.)",
  ...quotes.map((q,i)=>(i+1)+". “"+q.text+"”\n   "+q.source+", "+q.locator+": "+({"found":"found in the source",
    "formulas only":"mostly formulas, so the words could not be compared. Open the source"}[q.check]||"the source text is not available to Atlas. Open the source"))] : [];
