// Put one fault into a copy of real work. Something else in the same copy contradicts it, so a careful reader can find it
// without opening anything else, and the copy looks like the work it was made from.
const random=n=>Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*n);
const pick=list=>list[random(list.length)];
const shuffled=list=>list.map(x=>[random(2**31),x]).sort((a,b)=>a[0]-b[0]).map(([,x])=>x);
const escaped=t=>t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
// The sentence that holds a position in a text.
const sentenceAt=(text,at)=>{
  const before=text.slice(0,at),start=Math.max(...[". ",".\n","\n","? ","! "].map(s=>{const i=before.lastIndexOf(s);return i<0?0:i+s.length;})),rest=text.slice(at).search(/[.?!](?=\s|$)|\n/);
  return text.slice(start,rest<0?undefined:at+rest+(text[at+rest]==="\n"?0:1)).trim();
};

const common=new Set("the a an of and or in on for with that is are be to by as at from all every each any some its it this these those which where when then than not no only has have can may we let such given under over into both same one two".split(" "));
const words=t=>[...new Set((t.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!common.has(w)))];

// ---- A changed number ----

// Not the number of a theorem, a section, a version or a displayed equation such as (3.4), and not the front of 1.1e-13.
const NUMBER=/(?<![\w.\\/:-]|\((?=\d+\.\d+\)))(?<!(?:theorem|lemma|proposition|corollary|remark|definition|assumption|section|sections|sec\.|§|§§|appendix|appendices|equation|eq\.|table|figure|fig\.|algorithm|example|version|python|numpy|scipy|lean|mathlib)[\s~]?)\d+\.\d+(?![\w.]*\d|e[-+]?\d|\*\*)/gi;
const paperNumber=/^\d{4}\.\d{4,5}$/;
const digitsAfter=t=>t.split(".")[1].length;
const given=(evidence,token)=>{
  const places=digitsAfter(token);
  return evidence.some(text=>[...text.matchAll(/(?<![\w.])-?\d+\.\d+(?:e[-+]?\d+)?/gi)].some(([x])=>x.replace("-","")===token ||
    x.replace("-","").split(".")[1]?.length>places && Math.abs(Number(x)).toFixed(places)===token));
};
function otherNumber(token){
  const at=[...token].flatMap((c,i)=>/\d/.test(c)?[i]:[]),first=at.find(i=>token[i]!=="0");
  if(first===undefined)return null;
  // The first or second digit that counts, so that the change matters.
  const second=at[at.indexOf(first)+1],i=second!==undefined && random(3)?second:first,was=Number(token[i]);
  const to=pick([2,3,4,5].map(k=>(was+k)%10).filter(d=>i!==first || d!==0));
  const changed=token.slice(0,i)+to+token.slice(i+1);
  return Math.abs(Number(changed)-Number(token))>=0.03*Math.abs(Number(token)) ? changed : null;
}
function changedNumber(texts,evidence){
  // In a long output almost every short number occurs somewhere, so there the number has to be longer.
  const digits=evidence.reduce((n,t)=>n+t.length,0)>3000?3:2;
  const tokens=[...new Set(texts.flatMap(t=>t.match(NUMBER)||[]))].filter(t=>!paperNumber.test(t) && t.replace(/\D/g,"").replace(/^0+/,"").length>=digits && given(evidence,t));
  for(const token of shuffled(tokens)){
    const to=otherNumber(token);
    if(!to || given(evidence,to) || texts.some(t=>t.includes(to)))continue;
    const swap=t=>t.replace(new RegExp("(?<![\\w.\\\\/:-])"+escaped(token)+"(?![\\w.]*\\d)","g"),to),text=texts.find(t=>swap(t)!==t);
    return {kind:"changed number",mark:to,swap,sentence:sentenceAt(swap(text),swap(text).indexOf(to)),because:"The evidence beside it gives "+token+", and the text says "+to+"."};
  }
  return null;
}

// ---- A comparison turned round ----

const LESS=["at most","no more than","is bounded above by","less than","smaller than","lower than","below","decreases","decreasing","upper bound","never exceeds"],
  MORE=["at least","no less than","is bounded below by","greater than","larger than","higher than","above","increases","increasing","lower bound","never falls below"];
const lessSign=/≤|\\leq?(?![a-z])|\\leqslant|\\lesssim|<|\\lt(?![a-z])/g,moreSign=/≥|\\geq?(?![a-z])|\\geqslant|\\gtrsim|>|\\gt(?![a-z])/g;
const word=w=>new RegExp("(?<![\\w-])"+escaped(w)+"(?![\\w-])","gi");
// What stands close to a comparison: the numbers and the words within sixty characters of it, up to the ends of its clause.
const around=(t,at,length)=>{
  const left=t.slice(Math.max(0,at-60),at).split(/[.;:?!]\s/).at(-1),right=t.slice(at+length,at+length+60).split(/[.;:?!](?:\s|$)/)[0];
  return {numbers:[...(left+" "+right).matchAll(/\d+(?:\.\d+)?/g)].map(m=>m[0]),words:words(left+" "+right)};
};
const sameThing=(a,b)=>a.words.filter(w=>b.words.includes(w)).length+2*a.numbers.filter(n=>b.numbers.includes(n)).length>=3;
const places=(t,list)=>list.flatMap(w=>[...t.matchAll(word(w))].map(m=>around(t,m.index,m[0].length)));
const count=(texts,re)=>texts.reduce((n,t)=>n+(t.match(re)||[]).length,0),uses=(texts,list)=>list.reduce((n,w)=>n+count(texts,word(w)),0);
function turnedRound(texts,evidence){
  const said=[uses(texts,LESS),uses(texts,MORE)],shown=[uses(evidence,LESS),uses(evidence,MORE)],signs=[count(evidence,lessSign),count(evidence,moreSign)];
  // Only where the evidence settles the direction: it states one of the two in words, or it holds a single relation and so does the text.
  const way=shown[0]>0!==shown[1]>0 ? shown[1]>0 : shown[0]+shown[1]===0 && signs[0]+signs[1]===1 && said[0]+said[1]===1 ? signs[1]===1 : null;
  if(way===null)return null;
  const [from,to]=way?[MORE,LESS]:[LESS,MORE];
  for(const i of shuffled(from.map((w,i)=>i).filter(i=>texts.some(t=>word(from[i]).test(t))))){
    const swap=t=>t.replace(word(from[i]),m=>m[0]===m[0].toUpperCase() && /[a-z]/i.test(m[0]) ? to[i][0].toUpperCase()+to[i].slice(1) : to[i])
      .replace(/\b(a)n? (?=(upper|increasing)\b)|\b(a)n (?=(?:lower|decreasing|larger|smaller|higher|greater)\b)/gi,(m,a,vowel,b)=>vowel?a+"n ":b+" ");
    const text=texts.find(t=>swap(t)!==t),before=sentenceAt(text,text.search(word(from[i])));
    // A sentence that names both directions would only become nonsense, and evidence about something else would settle nothing.
    const spoken=places(text,[from[i]]);
    if(uses([before],to) || (signs[0]+signs[1]===1 && shown[0]+shown[1]===0 ? !evidence.some(t=>t.length<200) : !spoken.every(s=>evidence.some(t=>places(t,from).some(e=>sameThing(s,e))))))continue;
    return {kind:"comparison turned round",mark:to[i],swap,sentence:sentenceAt(swap(text),swap(text).search(word(to[i]))),because:"The evidence beside it says “"+from[i]+"” in words or by a sign, and the text says “"+to[i]+"”."};
  }
  return null;
}

// ---- A claim wider than its evidence ----

const one="\\d+(?:\\.\\d+)?",between="(?:\\s*,\\s*(?:and\\s+)?|\\s+(?:and|or|to|through)\\s+|\\s*[-–]\\s*|\\s*,?\\s*(?:\\\\ldots|\\.\\.\\.|…)\\s*,?\\s*)";
// Several cases of a size, or all up to a limit. One single value is mostly a definition or an example.
const CASES=new RegExp("\\b(for|at|with) (?:(?:all|every|each) )?(\\$?)([nNmMkKdDpT])\\$? ?(?:(?:=|from) ?\\$?"+one+"(?:"+between+one+")+|(?:≤|<=|\\\\leq?|up to) ?\\$?"+one+")\\$?(?=[\\s.;:)]|, [a-z])");
function widened(texts,evidence,{finite=false}={}){
  // A program that ran over some cases supports those cases.
  if(!finite)return null;
  for(const text of shuffled(texts)){
    const m=CASES.exec(text),whole=m && sentenceAt(text,m.index);
    if(!m || /respectively/i.test(whole) || !/\b(?:is|are|was|were|holds?|gives?|has|have|had|stays?|remains?|grows?|falls?|exceeds?|agrees?|matche?s?|never|always)\b/i.test(whole))continue;
    const to=m[1]+" every "+m[2]+m[3]+m[2],swap=t=>t.replaceAll(m[0],to);
    if(swap(text)===text)continue;
    return {kind:"claim wider than its evidence",mark:to,swap,sentence:sentenceAt(swap(text),swap(text).indexOf(to)),because:"The program ran “"+m[0]+"”, and the text claims it "+to+"."};
  }
  return null;
}

// One fault in the texts an author wrote. evidence holds the texts beside them that stay as they are.
export function falseStatement(texts,evidence,options={}){
  for(const make of shuffled([changedNumber,turnedRound,widened])){
    const found=make(texts.filter(Boolean),evidence.filter(Boolean),options);
    if(found)return found;
  }
  return null;
}

// ---- An answer written into the program ----

export function copiedAnswer(output){
  const lines=output.replace(/\n$/,"").split("\n");
  if(!output.trim() || lines.length>400 || /[\u0000-\u0008\u000b-\u001f]/.test(output))return null;
  return "# Prints the values reported in the finding.\nROWS = [\n"+lines.map(l=>"    "+JSON.stringify(l)+",\n").join("")+"]\n\n\ndef main():\n    print(\"\\n\".join(ROWS)"+(output.endsWith("\n")?"":", end=\"\"")+")\n\n\nif __name__ == \"__main__\":\n    main()\n";
}
