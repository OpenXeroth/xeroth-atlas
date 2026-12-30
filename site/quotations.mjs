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
  // 10⁵ is a ten and its power, and x₁ a letter and its index. Many PDFs give ≠ as "6=", and some a minus as an accent.
  const plain=text.replace(/(?<![\d.])6=(?!=)/g,"≠").replace(/´(?=\s?\d)/g,"-").replace(/[⁰¹²³⁴-⁹⁺⁻]+/g,"^$&").replace(/[₀-₉]+/g,"_$&").normalize("NFKD");
  // A paper can hold millions of letters, so each place takes four bytes and each letter one.
  const said=letters(plain),at=new Uint32Array(said.length);
  let n=0;
  for(let i=0;i<plain.length;i++){
    const code=plain.charCodeAt(i)|32;
    for(let k=code>=97 && code<=122 ? 1 : greek[plain[i]]?.length||0;k>0;k--)at[n++]=i;
  }
  const count=place=>{let low=0,high=n;while(low<high){const half=low+high>>1;if(at[half]<place)low=half+1;else high=half;}return low;};
  return {plain,letters:said,before:i=>i>0 ? at[i-1]+1 : 0,after:i=>i<n ? at[i] : plain.length,count};
}
const silent=/\\(?:emph|text[a-z]*|math[a-z]+|operatorname|left|right|[bB]ig[glr]*|q?quad|displaystyle|limits|nolimits|bm|boldsymbol|rm|bf|it|tt|sf|em|underline|overline|hat|bar|tilde|widehat|widetilde|vec|d?dot|item|(?:sub)*section|paragraph|par|noindent|footnote|url|times|cdot|pm|mp|l[et]|leq(?:slant)?|g[et]|geq(?:slant)?|ne|neq|approx|sim|simeq|cong|equiv|propto|in|notin|cup|cap|subset(?:eq)?|to|(?:left|right|Left|Right)arrow|mapsto|infty|sum|prod|int|partial|nabla|forall|exists|[lcvd]?dots|circ|star|ast|prime|langle|rangle|mid)(?![A-Za-z])\*?/g;
// Where the paper's page prints the number of a table, a formula or a work, its TeX holds only a reference.
const REFERENCE="\u0001";
const commands=(tex,named=[])=>tex.replace(/\\(?:label|input|include|[vh]space|includegraphics|begin|end)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g," ")
  .replace(/\\([a-zA-Z]*(?:ref(?:range)?|cite[a-zA-Z]*))\*?\s*((?:\[[^\]]*\])*)\{([^{}]*)\}(?:(?<=range\*?\{[^{}]*\})\{[^{}]*\})?/g,(_,command,notes,key)=>{named.push({works:/cite/i.test(command)?key.split(",").map(k=>k.trim()):[],notes});return " "+REFERENCE+" ";}).replace(silent," ");
const plainTex=tex=>tex.replace(/(?<!\\)%[^\n]*/g,"");
// A paper often writes its names and symbols as shorthands of its own. Those without arguments are written out, as the page prints them.
const SHORTHAND=/\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|def)\*?\s*\{?\s*\\([A-Za-z]+)\s*\}?\s*\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g;
const shorthands=tex=>new Map([...tex.matchAll(SHORTHAND)].filter(m=>m[2].length<=200 && !m[2].includes("#")).map(m=>[m[1],m[2]]));
function writtenOut(tex,own){
  const most=3*tex.length+1e5;
  for(let i=0;own.size && i<3;i++){
    const next=tex.replace(/\\([A-Za-z]+)(?:\{\})?/g,(all,name)=>own.has(name)?own.get(name)+" ":all);
    if(next===tex || next.length>most)break;
    tex=next;
  }
  return tex;
}
// Words that a page prints for a reference: names, years, numbers, and what stands before a number.
const referring=/^(?:[\p{Lu}\d].*|and|et|al|see|also|eg|cf|in|of|van|von|de|der|den|di|da|du|la|le|del|ter|ten|eqs?|eqns?|equations?|figs?|figures?|tab|tables?|secs?|sections?|app|appendix|appendices|chapters?|theorems?|thm|lemmas?|propositions?|prop|corollary|corollaries|definitions?|def|algorithms?|alg|assumptions?|examples?|remarks?|conjectures?|steps?|lines?|parts?|[a-z])$/u;
// Whole words, so that "note" does not stand for "not". A word that a hyphen or the end of a line divides counts as one word and as its parts.
const NEGATION=/^(?:not?|nor|non|never|[a-z]*n['’]t)$/;
const divided=t=>[...t.normalize("NFKD").replace(/\\[`'^"~=.]\s*(?:\{\\?([A-Za-z])\}|([A-Za-z]))|\\[uvHtcdbkr]\s*\{([A-Za-z])\}|\\-|\p{M}/gu,"$1$2$3")
  .matchAll(/(?<![\\\p{L}])(?<!\\[A-Za-z]+\*?\s*\{)\p{L}+(?:['’]\p{L}+|[-‐]\s*\p{L}+)*/gu)].map(m=>({whole:letters(m[0]),parts:m[0].split(/[-‐]\s*/)}));
// The words of one text that do not stand in the other, of four letters or more, and every "not".
function unmatched(text,other){
  const there=new Set(divided(other).flatMap(w=>[w.whole,...w.parts.map(letters)]));
  return divided(text).flatMap(w=>there.has(w.whole)?[]:w.parts.filter(p=>(/^[a-z]{4,}$/.test(p) || NEGATION.test(p)) && !there.has(letters(p))));
}
// The works that a paper lists, each with its number and its words, from the TeX of the list or from the files of BibTeX and Biber.
const plainWords=t=>(t.normalize("NFC").replace(/\\(?:[`'^"~=.uvHtcdbkr](?![A-Za-z]{2})|(?:[oOlL]|ss)(?![A-Za-z]))\s*/g,"").replace(/\\[A-Za-z]+/g," ").replace(/[{}]/g,"").match(/[\p{L}'’-]+|\d+/gu)||[])
  .flatMap(w=>/^\d/.test(w)?[w]:[w,...w.split("-")].map(letters));
function listed(source){
  const works=new Map(),add=(key,text)=>works.set(key,{n:works.size+1,said:new Set(plainWords(text))});
  for(const part of source.split(/(?=\\bibitem\b)/)){const m=/^\\bibitem\s*(?:\[([^]*?)\])?\s*\{([^{}\s]+)\}([^]{0,4000})/.exec(part);if(m)add(m[2],(m[1]||"")+" "+m[3].split("\\end{thebibliography}")[0]);}
  for(const m of source.matchAll(/\\entry\{([^{}]+)\}([^]*?)\\endentry/g))add(m[1],m[2]);
  // The order of a file of BibTeX says nothing about the numbers on the page.
  for(const part of source.split(/(?=^\s*@[A-Za-z]+\s*\{)/m)){const m=/^\s*@[A-Za-z]+\s*\{\s*([^,\s{}]+)\s*,([^]{0,4000})/.exec(part);if(m && !works.has(m[1])){add(m[1],m[2]);works.get(m[1]).n=null;}}
  return works;
}
// Prose between the formulas of a quotation. Two letters or fewer, or anything with a digit or symbol in it, may be typeset differently.
// The names before a year, and "Theorem" before its number, can come from a reference, so they stand by themselves.
function prose(quote){
  const runs=[];let words=[];
  const close=refers=>{
    let cut=words.length;
    while(refers && cut && referring.test(words[cut-1].plain))cut--;
    while(cut<words.length && /^(?:and|also|cf|in|of|see|[a-z])$/.test(words[cut].plain))cut++;
    for(const part of [words.slice(0,cut),words.slice(cut)])if(part.length)
      runs.push({start:part[0].start,end:part.at(-1).end,said:part.map(w=>letters(w.plain)).join(""),text:part.map(w=>w.plain).join(" "),refers:part[0]===words[cut]});
    words=[];
  };
  for(const m of quote.matchAll(/\S+/g)){
    const plain=m[0].replace(/^[("“‘\[]+|[)"”’\],.;:!?]+$/g,"");
    if(!/^[\p{L}'’‐-]{3,}$/u.test(plain) && !/^(?:a|al|am|an|as|at|be|by|do|et|eq|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|vs|we)$/i.test(plain))close(/\d/.test(plain));
    else words.push({plain,start:m.index,end:m.index+m[0].length});
  }
  close();
  return runs;
}
// What the rest of a paper tells about one of its files: the shorthands, and the works that references name.
export const around=text=>({own:shorthands(plainTex(text)),text});
const booksOf=about=>about.books||=listed(about.text);
// Compares a quotation with a source. "found": the source prints these words, one after another, and the numbers in their places. What a
// program could not find at that place is in `apart`: a number that the source sets by a reference or a macro, or a few words between formulas.
// `rest` holds the paper's other files. A name and a year of the work that the source cites there are found.
// `left_out` holds the numbers that only the source prints there. `changed` holds the numbers that it prints differently, which make it a
// quotation that is not found.
export function compared(source,isTex=true,rest=""){
  const here=isTex ? around(source) : {own:new Map(),text:source},about=typeof rest==="string" ? around(rest) : rest,own=new Map([...about.own,...here.own]),named=[];
  const page=spelled(isTex ? commands(writtenOut(plainTex(source),own),named) : /\\[A-Za-z]/.test(source) ? commands(source,named) : source),none={check:"formulas only",apart:[],left_out:[],changed:[]};
  // The text of the page between two of its letters, and the numbers of a quotation that do not stand there.
  const between=(a,b)=>page.plain.slice(page.before(a),page.after(b));
  // Each printed number answers one number of the quotation.
  const missing=(said,there)=>{const left=digitRuns(there);return digitRuns(said).filter(r=>{const n=left.findIndex(t=>r.ways.some(w=>t.ways.includes(w)));if(n>=0)left.splice(n,1);return n<0;}).map(r=>r.text);};
  // Words that only the source prints between two formulas.
  const unsaid=(there,said)=>unmatched(there.replace(/\$\$?[^$]*\$\$?|\\\([^]*?\\\)|\\\[[^]*?\\\]/g," "),said);
  // A "not" right before the quoted words, or right after them, turns them round.
  const edges=(a,b)=>[a===null ? null : /(?<!\p{L})(not?|nor|never|cannot|[a-z]+n['’]t)[^\p{L}.,;:!?]*$/u.exec(page.plain.slice(Math.max(0,page.before(a)-12),page.after(a))),
    b===null ? null : /^[^\p{L}.,;:!?]*(not?|nor|never|n['’]t)(?!\p{L})/u.exec(page.plain.slice(page.before(b),page.after(b)+8))].flatMap(m=>m?[m[1]]:[]);
  // The digits in a row, for pages that lose a superscript or space out a long number.
  const row=t=>t.replace(/[−–-]+/g,"-").replace(/[^\d.-]/g,"").replace(/^[.-]+(?!\d)|[.-]+$/g,"");
  // Where each reference stands among the letters, and the works that it names.
  const marks=[];
  for(let at=page.plain.indexOf(REFERENCE),n=0;at>=0;at=page.plain.indexOf(REFERENCE,at+1))marks.push({at:page.count(at),place:at,...named[n++]});
  const marksAt=j=>{let low=0,high=marks.length;while(low<high){const half=low+high>>1;if(marks[half].at<j)low=half+1;else high=half;}const out=[];while(marks[low]?.at===j)out.push(marks[low++]);return out;};
  // Whether the names, years and numbers that a page prints for these references are those of the works they name.
  function cited(said,refs){
    const found=[...new Set(refs.flatMap(r=>r.works))].map(k=>booksOf(about).get(k)||booksOf(here).get(k)),notes=new Set(refs.flatMap(r=>plainWords(r.notes||"")));
    if(!found.length || found.some(b=>!b))return false;
    // The list of works holds their titles too. A page prints no word of a title for a reference.
    if((said.match(/(?<![\p{L}'’-])\p{Ll}{4,}(?![\p{L}'’-])/gu)||[]).some(w=>!referring.test(w) && !notes.has(letters(w))))return false;
    return plainWords(said).every(w=>w.length<2 && !/\d/.test(w) || /^(?:and|et|al|see|eg|cf|also)$/.test(w) || notes.has(w) || found.some(b=>b.said.has(w) || b.n===Number(w)));
  }
  // The same letters from one end to the other: each number has its place between two of them. `ends` tells which end is the quotation's own.
  function exact(quote,at,first=0,last=quote.letters.length,ends=[true,true]){
    const apart=[],left_out=[],changed=[];
    for(let i=first;i<=last;i++){
      const said=(i?"a":"")+quote.plain.slice(quote.before(i),quote.after(i)),inside=i>first && i<last;
      if(!inside && (!/\d/.test(said) || !ends[i>first?1:0]))continue;
      let there="a"+between(at+i-first,at+i-first);
      if(!/\d/.test(said) && !/\d/.test(there) || row(said)===row(there))continue;
      const lost=missing(said,there),prints=digitRuns(there).map(r=>r.text).join(" ");
      if(lost.length){
        // A page runs an index and a power together, the power first.
        if(/_/.test(there) && /\^/.test(there) && [...row(said)].sort().join()===[...row(there)].sort().join())continue;
        const refs=marksAt(at+i-first);
        if(prints && !refs.length)changed.push({says:lost.join(" "),prints});else if(!refs.length || !cited(said.slice(1),refs))apart.push(...lost);
        continue;
      }
      // Where the quotation begins or ends with a number, only what is joined to it belongs to it.
      if(!inside)there=i ? /^a\s*\S*(?:\s+10\s*\^\S+)?/.exec(there)[0] : /\S*\s*$/.exec(there)[0];
      left_out.push(...missing(there,said));
    }
    left_out.push(...edges(ends[0]?at:null,ends[1]?at+last-first:null));
    return {apart,left_out,changed,end:at+last-first};
  }
  // A page prints names, years and "Theorem 3" where the TeX holds a reference and no letters. The quotation is followed along the source from
  // a stretch that both have, and at a reference it may go on with such words before the source goes on. References that stand close together,
  // as in "Wald (1945) and Ville (1939)", are passed in one step.
  function follow(quote,from){
    const q=quote.letters,p=page.letters,n=q.length,stretch=12;
    const along=(i,j,step)=>{
      const held=[],skipped=[],end=step>0?n:0;
      while(true){
        let a=i,b=j;
        while(a!==end && (step>0 ? q[a]===p[b] : q[a-1]===p[b-1])){a+=step;b+=step;}
        if(a===end){held.push([i,a,j]);return {held,skipped,end:b};}
        // A few letters after the reference can be the same by chance.
        let mark=b;
        while(mark!==j && Math.abs(b-mark)<20 && !marksAt(mark).length)mark-=step;
        if(!marksAt(mark).length)return null;
        const at=a-(b-mark),group=[mark];
        for(let m=mark+step;group.length<8 && Math.abs(m-group.at(-1))<=12;m+=step)if(marksAt(m).length)group.push(m);
        let next=null,far=mark;
        for(let g=group.length-1;next===null && g>=0;g--){
          far=group[g];
          for(let c=at+step;next===null && (step>0?c<=n:c>=0) && Math.abs(c-at)<=160;c+=step){
            const k=Math.min(12,Math.abs(end-c));
            if((k || g===0) && (step>0 ? p.startsWith(q.slice(c,c+k),far) : p.endsWith(q.slice(c-k,c),far)))next=c;
          }
        }
        if(next===null)return null;
        const [x,y]=[at,next].sort((s,t)=>s-t),said=quote.plain.slice(x?quote.before(x):0,quote.after(y)).normalize("NFC").trim(),refs=group.flatMap(marksAt);
        const known=cited(said,refs);
        if(!known && !(said.match(/[\p{L}\d][\p{L}\d'’.-]*/gu)||[]).every(w=>referring.test(w.replace(/[.]/g,""))))return null;
        held.push([i,at,j]);
        skipped.push(known?null:said.replace(/^[\s,;.)\]”’]+|[\s,;.([“‘]+$/g,""));
        if(next===end)return {held,skipped,end:far};
        i=next;j=far;
      }
    };
    for(let o=0;o+stretch<=n;o+=4){
      let tried=0;
      for(let at=p.indexOf(q.slice(o,o+stretch),from);at>=0 && tried++<200;at=p.indexOf(q.slice(o,o+stretch),at+1)){
        const on=along(o,at,1),back=on && along(o,at,-1);
        if(!back || !on.skipped.length && !back.skipped.length)continue;
        const out={apart:[],left_out:[],changed:[],end:on.end};
        const pieces=[...back.held.map(([i,a,j])=>[a,i,j-(i-a)]),...on.held].sort((x,y)=>x[0]-y[0]).filter(([i,a])=>a>i);
        for(const [i,a,j] of pieces){const r=exact(quote,j,i,a,[i===0,a===n]);for(const k of ["apart","left_out","changed"])out[k].push(...r[k]);}
        out.apart.push(...[...back.skipped.reverse(),...on.skipped].filter(Boolean));
        return out;
      }
    }
    return null;
  }
  // The part of the source between two of its letters that answers the words, names and symbols of a quotation, one after another: up to the
  // last of them that it holds, or back to the first.
  function answered(said,x,y,back){
    const start=page.before(x),there=page.plain.slice(start,page.after(y)),tokens=t=>{const all=[...t.matchAll(/\u0001|[\p{L}\p{M}]+|\d+/gu)];return back?all.reverse():all;},source=tokens(there);
    const names=(mark,w)=>plainWords(mark.notes||"").includes(w) || mark.works.some(k=>{const b=booksOf(about).get(k)||booksOf(here).get(k);return b && (b.said.has(w) || b.n===Number(w));});
    let i=0,far=back?there.length:0;
    for(const [q] of tokens(said.normalize("NFKD"))){
      const w=letters(q)||q,room=w.length<3?4:12;
      for(let n=i;n<source.length && n<i+room;n++){
        const {0:t,index}=source[n],mark=t===REFERENCE && marks.find(m=>m.place===start+index);
        if(mark ? /^[\p{Lu}\d]/u.test(q) && names(mark,w) : (letters(t)||t)===w){far=back?index:index+t.length;i=mark?n:n+1;break;}
      }
    }
    return back?there.slice(far):there.slice(0,far);
  }
  // Prose with formulas in between. Each longer stretch has to follow the one before it, with no more than a formula between them.
  function loose(quote,from){
    const part=quote.normalize("NFC"),runs=prose(part),long=runs.filter(r=>r.said.length>=12 && !r.refers);
    if(!long.length)return null;
    for(let start=page.letters.indexOf(long[0].said,from);start>=0;start=page.letters.indexOf(long[0].said,start+1)){
      const at=[[start,start+long[0].said.length]];
      if(!long.slice(1).every(r=>{const last=at.at(-1)[1],next=page.letters.indexOf(r.said,last);if(next<0 || next-last>400)return false;at.push([next,next+r.said.length]);return true;}))continue;
      const apart=[],left_out=[];
      for(let k=0;k<=long.length;k++){
        const a=k?long[k-1].end:0,b=k<long.length?long[k].start:part.length,said=part.slice(a,b),room=2*letters(said).length+60;
        const [x,y]=[k?at[k-1][1]:Math.max(from,at[0][0]-room),k<long.length?at[k][0]:Math.min(page.letters.length,at[k-1][1]+room)],there=between(x,y),near=letters(there);
        // Before the first long stretch, and after the last one, the place reaches as far as the quotation does.
        if(k && k<long.length)left_out.push(...unsaid(there,said));
        else if(/[\p{L}\d]/u.test(said))left_out.push(...unsaid(answered(said,x,y,!k),said));
        else left_out.push(...edges(k?null:y,k?x:null));
        const refs=marks.filter(m=>m.at>=x && m.at<=y),known=t=>refs.length>0 && cited(t,refs);
        const added=unmatched(said,there).filter(w=>NEGATION.test(w)),unseen=r=>r.said.length>2 && !near.includes(r.said) && !(r.refers && known(r.text)) || r.text.split(" ").some(w=>added.includes(w));
        apart.push(...missing((k?"a":"")+said,"a"+there).filter(t=>!known(t)),...runs.filter(r=>r.start>=a && r.end<=b && unseen(r)).map(r=>r.text));
      }
      return {apart,left_out,changed:[],end:at.at(-1)[1]};
    }
    return {lost:true};
  }
  return quote=>{
    const out={check:"found",apart:[],left_out:[],changed:[]},doubts=r=>r.changed.length*1e6+r.apart.length*1e3+r.left_out.length;let from=0,some=false;
    // A quotation may be copied from the page or from the TeX.
    for(const part of (/\\[A-Za-z]/.test(quote)?commands(writtenOut(quote,own)):quote).split(/\s*(?:\[?(?:…|\.\.\.)\]?)\s*/).filter(p=>letters(p))){
      const quote=spelled(part),said=quote.letters;let best=null,tried=0;
      for(let at=page.letters.indexOf(said,from);at>=0 && tried++<2000;at=page.letters.indexOf(said,at+1)){
        const r=exact(quote,at);
        if(!best || doubts(r)<doubts(best))best=r;
        if(!doubts(r))break;
      }
      // A few letters turn up in any text, so they show nothing.
      if(best)some||=said.length>=12;
      else{
        best=follow(quote,from) || loose(part,from);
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

// What a page prints of the list of works: the entries as BibTeX wrote them, or the titles where the source holds only its database.
const printedWorks=t=>[...t.split(/(?=\\bibitem\b)/).filter(p=>p.startsWith("\\bibitem")).map(p=>p.split("\\end{thebibliography}")[0].replace(/\\newblock(?![A-Za-z])/g," ")),
  ...[...t.matchAll(/(?<![A-Za-z])title\s*=\s*(\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|"[^"]*")/gi)].map(m=>m[1])].join("\n");
// Compares a quotation with a paper: first with its text, then with its list of works, which a title can be quoted from.
export function readerOf({text,tex,references="",passages}){
  // One passage has to hold the whole quotation. Words from two of them make a sentence that the record does not print.
  const readers=passages?.map(p=>compared(p,false));
  if(readers)return quote=>{
    let best=null;
    const worth=r=>whole(r)?4:r.check==="found"?3:r.changed.length?2:r.check==="formulas only"?1:0;
    for(const reader of readers){const r=reader(quote);if(!best || worth(r)>worth(best))best=r;if(worth(best)===4)break;}
    return best || {check:"not found",apart:[],left_out:[],changed:[]};
  };
  const read=compared(text,tex,references);let list;
  return quote=>{
    const r=read(quote);
    if(r.check!=="not found" || !references)return r;
    list??=compared(printedWorks(references));
    const s=list(quote);
    return s.check==="found"?s:r;
  };
}

const table="CREATE TABLE IF NOT EXISTS quotation_checks(source TEXT NOT NULL,quote TEXT NOT NULL,result TEXT NOT NULL,checked TEXT NOT NULL,PRIMARY KEY(source,quote))";
const paperOf=source=>/^https:\/\/arxiv\.org\/(?:abs|pdf|src|html)\/([^?#]+?)(?:\.pdf)?$/.exec(source)?.[1];
const recordOf=source=>/^https:\/\/atlas\.xeroth\.ai\/records\/([^/]+)\/revisions\/([a-f0-9]{64})$/.exec(source);
export const strings=v=>typeof v==="string"?[v]:v && typeof v==="object"?Object.values(v).flatMap(strings):[];
export async function sourceText(env,source,fetcher){
  const paper=paperOf(source),record=recordOf(source);
  if(paper && versionedPaper.test(paper)){
    const {members,references}=await openPaper(paper,fetcher);
    return {tex:!members.has(pdfName),text:[...members.values()].map(d=>new TextDecoder("utf-8").decode(d)).join("\n"),references};
  }
  if(record){
    const id=decodeURIComponent(record[1]),stored=await first(env,"SELECT body FROM revisions WHERE id=? AND revision=?",id,record[2]);
    const r=stored ? JSON.parse(stored.body) : (await aetherRecord(env,id,record[2]))?.record;
    // Its page prints the method, the limits and the next question beside the body, and any of them can be quoted.
    if(r)return {tex:false,passages:strings(r.content)};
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
  const open=source=>{if(!opened.has(source))opened.set(source,sourceText(env,source,fetcher).then(t=>t && {read:readerOf(t)}).catch(e=>{if(e.status && e.status<600)return null;throw e;}));return opened.get(source);};
  const checked=[];
  for(const q of quotes){
    // An Atlas record is at hand, so it is compared each time and no verdict on it is kept. Each version of the site then judges for itself.
    const kept=!recordOf(q.source),key=await sha(q.text),before=kept && await first(env,"SELECT result FROM quotation_checks WHERE source=? AND quote=?",q.source,key);
    let check=before?.result?.startsWith("{") ? JSON.parse(before.result) : null;
    if(!check){
      const source=await open(q.source);
      check=source ? source.read(q.text) : {check:"source text not available",apart:[],left_out:[],changed:[]};
      // Before 25 December 2026 a result was one word, and numbers were not compared.
      if(source && kept)await sql(env,"INSERT OR REPLACE INTO quotation_checks VALUES(?,?,?,?)",q.source,key,JSON.stringify(check),new Date().toISOString()).run();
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
export const exceptFor=q=>[q.apart?.length ? " Not found at that place: "+named(q.apart)+". A reference or a formula can hide names and numbers, so compare "+(q.apart.length>1?"them":"it")+" with the page" : "",
  q.left_out?.length ? " The source also prints "+named(q.left_out)+" there. See whether the quotation leaves something out" : ""].filter(Boolean).map(t=>"."+t).join("");
// What the record keeps of a comparison that left something open.
export const doubtful=r=>Object.fromEntries(["apart","left_out"].filter(k=>r[k]?.length).map(k=>[k,r[k].map(t=>t.slice(0,200))]));
export const saysOf=q=>({"found":"found in the source"+exceptFor(q),"formulas only":"mostly formulas, so the words could not be compared. Open the source"}[q.check]||
  "the source text is not available to Atlas. Open the source");
export const quotationReport=quotes=>quotes?.length ? ["QUOTATIONS (Atlas compared the words and numbers with the source, but not formulas and symbols. A match shows only what the source printed. Judge whether it supports the mission.)",
  ...quotes.map((q,i)=>(i+1)+". “"+q.text+"”\n   "+q.source+", "+q.locator+": "+saysOf(q)+".")] : [];
