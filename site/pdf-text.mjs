// The words of a paper that arXiv holds only as a PDF. Its formulas often come out broken, so a reader opens the PDF for those.
import {insist} from "./record.mjs";

// The name Atlas's records give to this text. A form feed stands where a page begins.
export const pdfName="paper.txt";
const most=400;
export async function pdfText(bytes){
  // The library is large and few papers need it, so it is not started with the rest of the site.
  const {getDocumentProxy}=await import("unpdf");
  let pdf;
  try{pdf=await getDocumentProxy(bytes,{verbosity:0});}catch{insist(false,"Atlas cannot read this PDF",422);}
  insist(pdf.numPages<=most,"This paper has more than "+most+" pages",413);
  const pages=[];
  for(let n=1;n<=pdf.numPages;n++){
    const page=await pdf.getPage(n),{items}=await page.getTextContent();
    pages.push(items.map(i=>i.str===undefined?"":i.str+(i.hasEOL?"\n":"")).join(""));
    page.cleanup();
  }
  const text=pages.join("\n\f");
  insist(text.replace(/[^\p{L}]/gu,"").length>400,"This PDF holds pictures of its pages and no text. Atlas cannot read it.",422);
  return text;
}

// ---- What a reader has to account for, found in the printed page ----

const numbered=/^(?=[^\n]*[A-Za-z]{4})[ \t]*(?:\d{1,2}(?:\.\d{1,2}){0,3}\.?|[IVX]{1,5}\.|[A-H]\.)[ \t]+[A-Z][^\n]{2,90}$/gm;
const spelled=/^[ \t]*(?:abstract|introduction|(?:materials and )?methods|results(?: and discussion)?|discussion|conclusions?|appendix\b[^\n]{0,60}|supplementary\b[^\n]{0,60})[ \t]*$/gim;
export const headingsIn=text=>[...new Set([...text.matchAll(numbered),...text.matchAll(spelled)].map(m=>m.index))].sort((a,b)=>a-b);
export const titleOf=text=>{const m=/^\s*([^\n]+)/.exec(text)?.[1].trim()||"";return m.match(numbered) || m.match(spelled)?m.slice(0,140):"";};
// The list of references holds no claims. What follows it, such as the methods or an appendix, does.
export function withoutReferences(text){
  const last=[...text.matchAll(/^[ \t]*(?:\d+\.?[ \t]*)?(?:references(?: and notes)?|bibliography|literature cited)[ \t]*$/gim)].at(-1);
  if(!last || last.index<text.length/3)return text;
  const rest=text.slice(last.index+last[0].length),more=/^[ \t]*(?:[A-Z]\.?[ \t]+)?(?:appendix|appendices|supplement|supporting information|supplementary|methods|materials and methods|extended data)\b/im.exec(rest);
  // The form feeds of the pages left out stay, so that the pages after them keep their numbers.
  return text.slice(0,last.index)+(more?"\n"+rest.slice(0,more.index).replace(/[^\f]/g,"")+rest.slice(more.index):"");
}
const first=(text,pattern)=>{
  const found=new Map();
  for(const m of text.matchAll(pattern)){
    const name=m[1][0].toUpperCase()+m[1].slice(1).toLowerCase()+" "+m[2],printed=/^[ \t]*(?:[.:(\n]|[—–-][ \t])/.test(text.slice(m.index+m[0].length));
    // A sentence can begin a line with "Table 2 shows". The place where the thing itself is printed comes before that.
    if(!found.has(name) || printed && !found.get(name).printed)found.set(name,{name,at:m.index,printed});
  }
  return [...found.values()].sort((a,b)=>a.at-b.at);
};
// Equation numbers stand at the end of a line and go up one at a time. A number in a sentence, or in a list, breaks that order.
function equations(text){
  const found=[];
  let last=null;
  for(const m of text.matchAll(/^([^\n]*?)\(([A-Z]\.?|\d{1,2}\.)?(\d{1,3})\)[ \t]*$/gm)){
    if(/(?:\beqs?\.?|equations?|\band|\bto|\bin|\bof|\bsee|\bby)[ \t]*$/i.test(m[1]))continue;
    const [part,n]=[m[2]||"",Number(m[3])];
    // Some numbers are lost when a page is turned into text, so the next one may be a few higher.
    if(!last ? n>10 : part===last.part ? n<=last.n || n>last.n+6 : !part || n>3)continue;
    last={part,n};
    found.push({name:"Equation ("+part+n+")",at:m.index});
  }
  return found;
}
export function printedItems(text){
  const of={R:first(text,/^[ \t]*(Theorem|Lemma|Proposition|Corollary|Conjecture)[ \t]+((?:[A-Z]\.)?\d+(?:\.\d+)*)/gm),E:equations(text),
    T:first(text,/^[ \t]*(Table|TABLE)[ \t]+([IVXLC]+|S?\d+)\b/gm),A:first(text,/^[ \t]*(Algorithm)[ \t]+(\d+)\b/gm)};
  return Object.entries(of).flatMap(([kind,list])=>list.map((i,n)=>({id:kind+(n+1),what:i.name,starts:text.slice(i.at,i.at+400).replace(/\s+/g," ").trim().slice(0,120),at:i.at}))).sort((a,b)=>a.at-b.at);
}
