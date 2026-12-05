// Keep the matched slice in its original spelling. Only the numeric calculator input is normalized.
const number=String.raw`[−-]?(?:\d+(?:\.\d+)?|\.\d+)`;
const names=String.raw`(?:QBetween|QWithin|QError|QTotal|Q[bwt]?|χ(?:²|2)|chi(?:-squared?|2)|[tFzr])`;
const head=new RegExp(String.raw`(?<![\p{L}\p{N}_])${names}\s*(?=\(|[=<>≤≥])`,"giu");
const expression=new RegExp(String.raw`(?<![\p{L}\p{N}_])(?<name>${names})\s*(?:\(\s*(?<df1>${number})\s*(?:,\s*(?<df2>${number})\s*)?\))?\s*=\s*(?<stat>${number})\s*[,;]\s*p\s*(?<relation><=|>=|≤|≥|=|<|>)\s*(?<prob>${number})(?![\p{L}\p{N}_]|\.\d|[×^])`,"iu");
const caution=/\b(?:one[\s-]?(?:tailed|sided)|directional|adjust(?:ed|ment)|correct(?:ed|ion)|Bonferroni|Greenhouse|Huynh|FDR|permutation|bootstrap|Monte[ -]Carlo)\b/i;
const aliases={"χ²":"chi2","χ2":"chi2","chi-square":"chi2","chi-squared":"chi2",qbetween:"qb",qtotal:"q",qt:"q"};
const degrees={t:1,r:1,z:0,f:2,q:1,qb:1,chi2:1};
const undecided=reason=>({status:"unresolved",reason});

export function extractReportedPassage(passage){
  if(typeof passage!=="string" || !passage.trim() || passage.length>8000)throw Error("Supply a source passage of 1 to 8,000 characters.");
  const tokens=Array.from(passage.matchAll(head));
  if(tokens.length!==1)return undecided("Select a passage with one identifiable test.");
  const probabilities=passage.match(/(?<![\p{L}\p{N}_])p\s*(?:<=|>=|≤|≥|=|<|>)/giu)||[];
  if(probabilities.length!==1)return undecided("Select one associated, explicitly printed probability.");
  const m=expression.exec(passage);
  if(!m)return undecided("The statistic and its probability could not be transcribed together.");
  if(/^\s*(?:[×*]\s*10|[eE][+-]?\d|\^|%|[\/–−-]\s*\.?\d)/u.test(passage.slice(m.index+m[0].length)))
    return undecided("The printed probability uses an unsupported scale.");
  const g=m.groups,name=g.name.toLowerCase(),kind=aliases[name]||name,df=[g.df1,g.df2].filter(Boolean);
  if(degrees[kind]!==df.length)return undecided("The test family or its printed degrees of freedom are unsupported.");
  const counts=[kind,...df,g.stat].join(" ").replaceAll("−","-");
  const reported=({"≤":"<=","≥":">="}[g.relation]||g.relation)+g.prob.replace("−","-");
  return {status:"transcribed",quote:m[0],offset_utf8:new TextEncoder().encode(passage.slice(0,m.index)).length,counts,reported,
    method_caution:caution.test(passage.replace(/[‐‑‒–—]/gu,"-"))};
}
