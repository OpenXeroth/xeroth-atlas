import {extractReportedPassage} from "./reported-passage.mjs";
import beta from "@stdlib/math-base-special-betainc";
import gamma from "@stdlib/math-base-special-gammainc";
import erfc from "@stdlib/math-base-special-erfc";
import { esc, heading, page } from "./views.mjs";

export const probabilityScope = "Internal consistency of a printed test statistic and probability";
const description = "Enter the test, degrees of freedom and statistic exactly as printed, for example t 28 2.0 or F 2 70 4.48. Use z 1.54 for a normal test. Atlas uses two-sided t, z and Pearson r tests and upper-tail F, chi2, Q and Qb tests. Use degrees of freedom from 1 to 1000. For a t test, decimal degrees of freedom are rounded at the last printed place. Integer degrees are treated as exact. Other tests require integer degrees. The calculation allows half a unit in the last printed digit of the statistic and of an equality. Inequality thresholds are exact.";

function decimal(raw) {
  if (!/^-?(?:\d{1,4}(?:\.\d{1,8})?|\.\d{1,8})$/.test(raw))
    throw Error("Enter a printed decimal with at most eight decimal places.");
  const places = raw.split(".")[1]?.length || 0;
  return { value: Number(raw), half: 0.5 * 10 ** -places };
}

// Both beta coordinates are computed from the statistic to keep their precision.
function betaTail(left,right,a,b) {
  if (right <= left) return beta(right,b,a);
  const lower = beta(left,a,b);
  return lower <= 0.5 ? 1-lower : beta(left,a,b,true,true);
}

export function reportedTest(counts, reported) {
  if (typeof counts !== "string" || counts.length > 80 || typeof reported !== "string" || reported.length > 32)
    throw Error("Supply a short test expression and printed probability.");
  const [kind, ...args] = counts.trim().toLowerCase().split(/\s+/);
  const degrees = { z: 0, t: 1, r: 1, f: 2, chi2: 1, q: 1, qb: 1 };
  if (!Object.hasOwn(degrees, kind) || args.length !== degrees[kind] + 1)
    throw Error("The test and number of degrees of freedom must agree.");
  const stat = decimal(args.pop());
  const roundedDf = kind==="t" && /^[1-9]\d{0,3}\.\d{1,8}$/.test(args[0]) ? decimal(args[0]) : null;
  if (roundedDf ? roundedDf.value>1000 : !args.every(x => /^[1-9]\d{0,3}$/.test(x) && Number(x) <= 1000))
    throw Error("Use 1 to 1000 degrees of freedom. Only a t test accepts decimal degrees.");
  const [df, df2] = args.map(Number);
  const absolute = ["z", "t", "r"].includes(kind);
  if ((!absolute && stat.value < 0) || Math.abs(stat.value) > (kind === "r" ? 1 : 1000))
    throw Error("Statistic outside the supported range.");
  const center = Math.abs(stat.value);
  const low = Math.max(0, center - stat.half);
  const high = Math.min(kind === "r" ? 1 : Infinity, center + stat.half);
  const tail = (x, tDegrees=df) => {
    if (kind === "z") return erfc(x / Math.SQRT2);
    // Evaluate the smaller beta coordinate directly. Forming a coordinate near one
    // first can erase a representable change in the reported probability.
    if (kind === "t") {
      const square = x*x, total = tDegrees+square;
      return betaTail(square/total, tDegrees/total, 0.5, tDegrees/2);
    }
    if (kind === "r") {
      return betaTail(x*x, (1-x)*(1+x), 0.5, df/2);
    }
    if (kind === "f") {
      const numerator = df*x, total = df2+numerator;
      return betaTail(numerator/total, df2/total, df/2, df2/2);
    }
    return gamma(x/2, df/2, true, true);
  };
  // At positive x the Student tail decreases with both x and df (Pinelis, arXiv:1101.3289).
  const min = tail(high,df+(roundedDf?.half||0)), max = tail(low,df-(roundedDf?.half||0));
  const match = /^(<=|>=|=|<|>)?\s*(\S+)$/.exec(reported.trim());
  if (!match) throw Error("Supply a probability or inequality such as <.05.");
  const p = decimal(match[2]);
  if (p.value < 0 || p.value > 1) throw Error("Probability must lie between zero and one.");
  const relation = match[1] || "=";
  // Return an indeterminate result when finite precision could change an endpoint comparison.
  const compare = (a,b) => Math.abs(a-b) <= 1e-11*Math.max(Math.abs(a),Math.abs(b),1e-280) ? 0 : Math.sign(a-b);
  let comparisons;
  if (relation.startsWith("<")) comparisons = [compare(p.value,min)];
  else if (relation.startsWith(">")) comparisons = [compare(max,p.value)];
  else comparisons = [compare(p.value+p.half,min), compare(max,p.value-p.half)];
  const valid = Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max <= 1 && min <= max;
  const conclusion = !valid ? "indeterminate" : comparisons.includes(-1) ? "incompatible" :
    comparisons.includes(0) ? "indeterminate" : "compatible";
  return {conclusion, tail: absolute ? "two-sided" : "upper", probability_range:valid ? [min,max] : null, scope:probabilityScope};
}

export function reportedPassage(passage,conventional=false){
  const extraction=extractReportedPassage(passage);
  if(extraction.status!=="transcribed")return {extraction};
  if(extraction.method_caution)return {extraction,reason:"The passage mentions a tail, adjustment or alternative method that requires review."};
  if(!conventional)return {extraction,reason:"Check the study’s tail convention and any adjustments before calculating."};
  try{return {extraction,check:reportedTest(extraction.counts,extraction.reported)};}
  catch(error){return {extraction,reason:error.message};}
}

export async function reportedTestPage(req) {
  const api = new URL(req.url).pathname.startsWith("/api/");
  if (!["GET","HEAD","POST"].includes(req.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD, POST"}});
  let counts="t 28 2.0", reported="<.05", result, error, passage="", extraction, note;
  if (req.method === "POST") {
    try {
      const data = api ? await req.json() : Object.fromEntries(await req.formData());
      if(Object.hasOwn(data,"passage")){
        if(Object.hasOwn(data,"counts") || Object.hasOwn(data,"reported"))throw Error("Use either an original passage or separately entered statistics.");
        passage=data.passage;
        const inspected=reportedPassage(passage,data.conventional_tails===true || (!api && data.conventional_tails==="yes"));
        if(api)return Response.json(inspected);
        extraction=inspected.extraction;note=inspected.reason || extraction.reason;result=inspected.check;
        if(extraction.status==="transcribed"){counts=extraction.counts;reported=extraction.reported;}
      }else{
        counts=data.counts; reported=data.reported;
        result=reportedTest(counts,reported);
      }
      if (api) return Response.json(result);
    } catch(e) {
      if (api) return Response.json({error:e.message},{status:422});
      error=e.message;
    }
  }
  if (api) return Response.json({method:"POST",example:{counts,reported},scope:probabilityScope,assumptions:description});
  const field=(name,label,value) => '<label>'+label+'<input required name="'+name+'" value="'+esc(typeof value === "string" ? value : "")+'"></label>';
  return page("Check a reported test",heading("Check a reported test")+'<p>'+description+'</p>'+
    '<form method="post"><label>Original source passage<textarea name="passage" required maxlength="8000">'+esc(typeof passage==="string"?passage:"")+'</textarea></label><label><input type="checkbox" name="conventional_tails" value="yes"> The paper uses the tail conventions above and an unadjusted probability.</label><button>Read the printed values</button></form>'+
    (extraction?.quote ? '<blockquote>'+esc(extraction.quote)+'</blockquote><p>'+esc(extraction.counts)+' · p '+esc(extraction.reported)+'</p>' : '')+
    (note?'<p>'+esc(note)+'</p>':'')+
    '<form method="post">'+field("counts","Test as printed",counts)+field("reported","Printed probability or inequality",reported)+'<button>Check probability</button></form>'+
    (error?'<p role="alert">'+esc(error)+'</p>':'')+(result?'<h2>'+result.conclusion+'</h2><p>Range of p for the printed statistic: '+(result.probability_range?.map(x=>x.toPrecision(7)).join(" to ") || "unresolved")+'.</p>':'')+
    '<p>Use the stated tail assumptions only when they match the study. This check cannot establish that the underlying observations, model or analysis are valid.</p>');
}
