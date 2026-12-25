// The numbers in a passage, as a paper's TeX or its page prints them.
const brace="\u200a";
// A brace ends one argument and begins the next, so \frac{357}{16000} holds two numbers. Only an exponent belongs to what stands before it.
const plain=passage=>passage.replace(/\{,\}/g,"").replace(/\{\.\}/g,".").replace(/(?<=\d),(?=\d{3}(?!\d))/g,"").replace(/\\(?:times|cdot)(?![a-z])/g,"×").replace(/(?<=\^)\{/g,"").replace(/\{/g," ").replace(/\}/g,brace)
  .replace(/\$|\\[,;:! ]/g,"").replace(/−/g,"-").replace(/-{2,3}/g,"–");
const decimal=(m,e)=>m.replace(/^(-?)\./,"$10.")+(e===undefined?"":"e"+Number(e));
// A dash after a number or a word is a range or a hyphen, so the number is given with a minus sign and without. Anywhere else it is a minus sign.
const signs=(dash,before,value)=>[...(dash!=="-" || before===brace || /[\w%)]/.test(before) ? [value] : []),...(dash ? ["-"+value] : [])];

// Each whole, as plain decimals: 1.2\times10^{-5} is 1.2e-5.
export function numbersIn(passage){
  const t=plain(passage),out=new Set();
  for(const m of t.matchAll(/([-–]?)((?:\d+(?:\.\d+)?|\.\d+))(?:\s*[×x*]\s*10\s*\^\s*([+-]?\d+)|e([+-]?\d+)(?![a-z]))?/gi)){
    const before=t[m.index-1]||"",power=m[3]??m[4],bare=m[2]==="10" && /^\s*\^\s*([+-]?\d+)/.exec(t.slice(m.index+m[0].length))?.[1];
    if(/[\d.]/.test(before) && !m[1])continue;
    const value=bare && power===undefined ? "1e"+Number(bare) : decimal(m[2],power);
    for(const x of signs(m[1],before,value))out.add(x);
  }
  return out;
}
export const asPrinted=x=>{const m=/^([+-]?)(\d*\.?\d+)(?:e([+-]?\d+))?$/i.exec(String(x).replace(/[,\s]/g,""));return m ? (m[1]==="-"?"-":"")+decimal(m[2],m[3]) : null;};

// Its runs of digits, one after another, for a comparison of two texts. A power of ten is set differently on a page and in TeX,
// so its parts stand alone. Each run is given in the ways that it can be read.
export function digitRuns(passage){
  const t=plain(passage),out=[];
  for(const m of t.matchAll(/([-–]?)(\d+(?:\.\d+)?|\.\d+)/g)){
    const before=t[m.index-1]||"";
    if(/[\d.]/.test(before) && !m[1])continue;
    const ways=signs(m[1],before,decimal(m[2]));
    out.push({text:(ways.length===1 && m[1]?"-":"")+m[2],ways});
  }
  return out;
}
