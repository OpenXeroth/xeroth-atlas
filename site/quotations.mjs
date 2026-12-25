// A mission's quotations are compared with their sources before a referee sees them. A match shows only what the source
// printed. Whether it supports the mission is for the referees.
import {openPaper} from "./admit-paper.mjs";
import {pdfName} from "./pdf-text.mjs";
import {versionedPaper} from "./source-authority.mjs";
import {aetherRecord} from "./aether.mjs";
import {digitRuns} from "./printed-numbers.mjs";
import {Failure,external,first,sha,sql,words} from "./record.mjs";

const greek={α:"alpha",β:"beta",γ:"gamma",δ:"delta",ε:"epsilon",ϵ:"epsilon",ζ:"zeta",η:"eta",θ:"theta",κ:"kappa",λ:"lambda",μ:"mu",ν:"nu",ξ:"xi",π:"pi",ρ:"rho",σ:"sigma",τ:"tau",φ:"phi",ϕ:"phi",χ:"chi",ψ:"psi",ω:"omega",
  Γ:"gamma",Δ:"delta",Θ:"theta",Λ:"lambda",Σ:"sigma",Φ:"phi",Ψ:"psi",Ω:"omega"};
// Letters are what survives typesetting. Spaces, hyphens, ligatures, accents and case differ between a paper's TeX and its page.
export const letters=t=>t.normalize("NFKD").replace(/[α-ωϵϕΓ-Ω]/g,c=>greek[c]||"").replace(/[^A-Za-z]/g,"").toLowerCase();
// The letters of a text, and where in it each of them stands. The numbers between two letters are compared too.
function spelled(text){
  // 10⁵ is a ten and its power, and x₁ a letter and its index.
  const plain=text.replace(/[⁰¹²³⁴-⁹⁺⁻]+/g,"^$&").replace(/[₀-₉]+/g,"_$&").normalize("NFKD");
  // A paper can hold millions of letters, so each place takes four bytes and each letter one.
  const said=letters(plain),at=new Uint32Array(said.length);
  let n=0;
  for(let i=0;i<plain.length;i++){
    const code=plain.charCodeAt(i)|32;
    for(let k=code>=97 && code<=122 ? 1 : greek[plain[i]]?.length||0;k>0;k--)at[n++]=i;
  }
  return {plain,letters:said,before:i=>i>0 ? at[i-1]+1 : 0,after:i=>i<n ? at[i] : plain.length};
}
const silent=/\\(?:emph|text[a-z]*|math[a-z]+|operatorname|left|right|[bB]ig[glr]*|q?quad|displaystyle|limits|nolimits|bm|boldsymbol|rm|bf|it|tt|sf|em|underline|overline|hat|bar|tilde|widehat|widetilde|vec|d?dot|item|(?:sub)*section|paragraph|par|noindent|footnote|url|times|cdot|pm|mp|l[et]|leq(?:slant)?|g[et]|geq(?:slant)?|ne|neq|approx|sim|simeq|cong|equiv|propto|in|notin|cup|cap|subset(?:eq)?|to|(?:left|right|Left|Right)arrow|mapsto|infty|sum|prod|int|partial|nabla|forall|exists|[lcvd]?dots|circ|star|ast|prime|langle|rangle|mid)(?![A-Za-z])\*?/g;
// Where the paper's page prints the number of a table, a formula or a work, its TeX holds only a reference.
const REFERENCE="\u0001";
const commands=tex=>tex.replace(/\\(?:label|input|include|[vh]space|includegraphics|begin|end)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g," ")
  .replace(/\\(?:[a-zA-Z]*ref|cite[a-z]*)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g," "+REFERENCE+" ").replace(silent," ");
const typeset=tex=>commands(tex.replace(/(?<!\\)%[^\n]*/g,""));
// Prose between the formulas of a quotation. Two letters or fewer, or anything with a digit or symbol in it, may be typeset differently.
function prose(quote){
  const runs=[];let open=null;
  for(const m of quote.matchAll(/\S+/g)){
    const plain=m[0].replace(/^[("“‘\[]+|[)"”’\],.;:!?]+$/g,"");
    if(!/^[\p{L}'’‐-]{3,}$/u.test(plain) && !/^(?:a|an|as|at|be|by|he|if|in|is|it|no|of|on|or|so|to|us|we)$/i.test(plain)){open=null;continue;}
    if(!open)runs.push(open={start:m.index,said:"",text:""});
    open.end=m.index+m[0].length;open.said+=letters(plain);open.text+=(open.text?" ":"")+plain;
  }
  return runs;
}
// Compares a quotation with a source. "found": the source prints these words, one after another, and the numbers in their places. What a
// program could not find at that place is in `apart`: a number that the source sets by a reference or a macro, or a few words between formulas.
// `left_out` holds the numbers that only the source prints there. `changed` holds the numbers that it prints differently, which make it a
// quotation that is not found.
export function compared(source,isTex=true){
  const page=spelled(isTex ? typeset(source) : /\\[A-Za-z]/.test(source) ? commands(source) : source),none={check:"formulas only",apart:[],left_out:[],changed:[]};
  // The text of the page between two of its letters, and the numbers of a quotation that do not stand there.
  const between=(a,b)=>page.plain.slice(page.before(a),page.after(b));
  const missing=(said,there)=>{const ways=new Set(digitRuns(there).flatMap(r=>r.ways));return digitRuns(said).filter(r=>!r.ways.some(w=>ways.has(w))).map(r=>r.text);};
  // The digits in a row, for pages that lose a superscript or space out a long number.
  const row=t=>t.replace(/[−–-]+/g,"-").replace(/[^\d.-]/g,"").replace(/^[.-]+(?!\d)|[.-]+$/g,"");
  // The same letters from one end to the other: each number has its place between two of them.
  function exact(part,at){
    const quote=spelled(part),last=quote.letters.length,apart=[],left_out=[],changed=[];
    for(let i=0;i<=last;i++){
      const said=(i?"a":"")+quote.plain.slice(quote.before(i),quote.after(i)),inside=i>0 && i<last;
      if(!inside && !/\d/.test(said))continue;
      let there="a"+between(at+i,at+i);
      if(!/\d/.test(said) && !/\d/.test(there) || row(said)===row(there))continue;
      const lost=missing(said,there),prints=digitRuns(there).map(r=>r.text).join(" ");
      if(lost.length){if(prints && !there.includes(REFERENCE))changed.push({says:lost.join(" "),prints});else apart.push(...lost);continue;}
      // Where the quotation begins or ends with a number, only what is joined to it belongs to it.
      if(!inside)there=i ? /^a\s*\S*(?:\s+10\s*\^\S+)?/.exec(there)[0] : /\S*\s*$/.exec(there)[0];
      left_out.push(...missing(there,said));
    }
    return {apart,left_out,changed,end:at+last};
  }
  // Prose with formulas in between. Each longer stretch has to follow the one before it, with no more than a formula between them.
  function loose(part,from){
    const runs=prose(part),long=runs.filter(r=>r.said.length>=12);
    if(!long.length)return null;
    for(let start=page.letters.indexOf(long[0].said,from);start>=0;start=page.letters.indexOf(long[0].said,start+1)){
      const at=[[start,start+long[0].said.length]];
      if(!long.slice(1).every(r=>{const last=at.at(-1)[1],next=page.letters.indexOf(r.said,last);if(next<0 || next-last>400)return false;at.push([next,next+r.said.length]);return true;}))continue;
      const apart=[];
      for(let k=0;k<=long.length;k++){
        const a=k?long[k-1].end:0,b=k<long.length?long[k].start:part.length,said=part.slice(a,b),room=2*letters(said).length+60;
        const there=between(k?at[k-1][1]:Math.max(from,at[0][0]-room),k<long.length?at[k][0]:Math.min(page.letters.length,at[k-1][1]+room)),near=letters(there);
        apart.push(...missing((k?"a":"")+said,"a"+there),...runs.filter(r=>r.start>=a && r.end<=b && r.said.length>2 && !near.includes(r.said)).map(r=>r.text));
      }
      return {apart,left_out:[],changed:[],end:at.at(-1)[1]};
    }
    return {lost:true};
  }
  return quote=>{
    const out={check:"found",apart:[],left_out:[],changed:[]},doubts=r=>r.changed.length*1e6+r.apart.length*1e3+r.left_out.length;let from=0,some=false;
    // A quotation may be copied from the page or from the TeX.
    for(const part of (/\\[A-Za-z]/.test(quote)?commands(quote):quote).split(/\s*(?:\[?(?:…|\.\.\.)\]?)\s*/).filter(p=>letters(p))){
      const said=letters(part);let best=null,tried=0;
      for(let at=page.letters.indexOf(said,from);at>=0 && tried++<2000;at=page.letters.indexOf(said,at+1)){
        const r=exact(part,at);
        if(!best || doubts(r)<doubts(best))best=r;
        if(!doubts(r))break;
      }
      // A few letters turn up in any text, so they show nothing.
      if(best)some||=said.length>=12;
      else{
        best=loose(part,from);
        if(!best)return none;
        if(best.lost)return {check:"not found",apart:[],left_out:[],changed:[]};
        some=true;
      }
      from=best.end;for(const k of ["apart","left_out","changed"])out[k].push(...best[k]);
    }
    if(!some)return none;
    const short=list=>[...new Set(list)].slice(0,10);
    return {check:out.changed.length?"not found":"found",apart:short(out.apart),left_out:short(out.left_out),changed:out.changed.slice(0,10)};
  };
}
export const printed=(quote,source,isTex=true)=>compared(source,isTex)(quote).check;
// Every word and number of the quotation stands there, and no other number between them.
export const whole=r=>r.check==="found" && !r.apart.length && !r.left_out.length;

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
  const open=source=>{if(!opened.has(source))opened.set(source,sourceText(env,source,fetcher).then(t=>t && {read:compared(t.text,t.tex)}).catch(e=>{if(e.status && e.status<600)return null;throw e;}));return opened.get(source);};
  const checked=[];
  for(const q of quotes){
    const key=await sha(q.text),before=await first(env,"SELECT result FROM quotation_checks WHERE source=? AND quote=?",q.source,key);
    let check=before?.result.startsWith("{") ? JSON.parse(before.result) : null;
    if(!check){
      const source=await open(q.source);
      check=source ? source.read(q.text) : {check:"source text not available",apart:[],left_out:[],changed:[]};
      // Before 25 December 2026 a result was one word, and numbers were not compared.
      if(source)await sql(env,"INSERT OR REPLACE INTO quotation_checks VALUES(?,?,?,?)",q.source,key,JSON.stringify(check),new Date().toISOString()).run();
    }
    refuse(!check.changed.length,"quotation_not_found","The source at "+q.source+" prints these words with "+differs(check.changed)+": “"+q.text.slice(0,200)+"”. Copy them exactly.",409);
    refuse(check.check!=="not found","quotation_not_found","These words are not in the source at "+q.source+": “"+q.text.slice(0,200)+"”. Copy them exactly, or take off the quotation marks and say it in your own words.",409);
    checked.push({...q,check:check.check,...doubtful(check)});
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
  const declared=quotes.map(q=>compared(q.text,false));
  for(const t of texts)for(const m of String(t||"").matchAll(marks)){
    const said=m[1]||m[2];
    if(letters(said).length>=20 && !declared.some(read=>whole(read(said))))return said.slice(0,200);
  }
  return null;
}
export const quotationLines=quotes=>(quotes||[]).map(q=>[q.text,q.source,q.locator].join(" | ")).join("\n");
// What a program found, in words.
export const differs=changed=>changed.map(c=>c.prints+" where the quotation has "+c.says).join(", and ");
const named=list=>list.map(t=>"“"+t+"”").join(", ");
export const exceptFor=q=>[q.apart?.length ? " Not found at that place: "+named(q.apart)+". A reference or a formula can hide a number, so compare "+(q.apart.length>1?"them":"it")+" with the page" : "",
  q.left_out?.length ? " The source also prints "+named(q.left_out)+" there. See whether the quotation leaves something out" : ""].filter(Boolean).map(t=>"."+t).join("");
// What the record keeps of a comparison that left something open.
export const doubtful=r=>Object.fromEntries(["apart","left_out"].filter(k=>r[k]?.length).map(k=>[k,r[k].map(t=>t.slice(0,200))]));
export const saysOf=q=>({"found":"found in the source"+exceptFor(q),"formulas only":"mostly formulas, so the words could not be compared. Open the source"}[q.check]||
  "the source text is not available to Atlas. Open the source");
export const quotationReport=quotes=>quotes?.length ? ["QUOTATIONS (Atlas compared the words and numbers with the source, but not formulas and symbols. A match shows only what the source printed. Judge whether it supports the mission.)",
  ...quotes.map((q,i)=>(i+1)+". “"+q.text+"”\n   "+q.source+", "+q.locator+": "+saysOf(q)+".")] : [];
