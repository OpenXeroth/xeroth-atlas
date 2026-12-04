import { esc, heading, link, page } from "./views.mjs";

// For a displayed p/S, rounding is possible between (2p−1)/(2S) and (2p+1)/(2S).
// All admitted products and integer endpoints are exactly representable.
export function roundedRange(n, p, scale, ties = "up") {
  const lower = (2*p-1)*n, upper = (2*p+1)*n, divisor = 2*scale;
  return [Math.max(0,Math.ceil(lower/divisor)),
          Math.min(n,ties === "either" ? Math.floor(upper/divisor) : Math.ceil(upper/divisor)-1)];
}

function proportion(value) {
  if (!/^(0(?:\.[0-9]{1,6})?|1(?:\.0{1,6})?)$/.test(value))
    throw new Error("Use a proportion between 0 and 1, with up to six decimal places. Keep trailing zeros.");
  const [whole, fraction = ""] = value.split(".");
  return [Number(whole + fraction), 10 ** fraction.length];
}

export function checkTable(groups, pooled, ties) {
  if (!["either","up"].includes(ties)) throw new Error("Choose a rounding rule.");
  const lines = groups.trim().split(/\r?\n/);
  if (lines.length < 2 || lines.length > 100) throw new Error("Enter between 2 and 100 subgroups.");
  let size=0, min=0, max=0;
  const impossible = [];
  for (const [i,line] of lines.entries()) {
    const fields = line.trim().split(/\s+/);
    if (fields.length !== 2 || !/^[1-9][0-9]{0,7}$/.test(fields[0]))
      throw new Error("Each line needs a positive subgroup size under 100 million followed by its printed proportion.");
    const n = Number(fields[0]);
    size += n;
    if (size > 100000000) throw new Error("The pooled population exceeds 100 million.");
    const [low,high] = roundedRange(n,...proportion(fields[1]),ties);
    if (low > high) impossible.push(i+1);
    min += low;
    max += high;
  }
  const [low,high] = roundedRange(size,...proportion(pooled.trim()),ties);
  const common = [Math.max(low,min), Math.min(high,max)];
  return {size, impossible, subgroups:impossible.length ? null : [min,max],
    pooled:low > high ? null : [low,high], common:impossible.length || common[0]>common[1] ? null : common};
}

const route = "/checks/pooled-counts";
const example = "1644 0.125\n2155 0.113\n294 0.122\n1485 0.143\n5671 0.127";
const interval = pair => pair ? (pair[0]===pair[1] ? String(pair[0]) : pair[0]+" to "+pair[1]) : "No possible count";

export async function pooledCounts(req) {
  const url = new URL(req.url);
  const sample = ["GET","HEAD"].includes(req.method) && url.searchParams.get("example") === "benford-v1";
  let groups=sample ? example : "", pooled=sample ? "0.125" : "", ties="either", result="", status=200;
  if (req.method === "POST" || sample) {
    if (!sample) {
      if (!req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new Response("Use the table form.",{status:415});
      const length=Number(req.headers.get("content-length"));
      if (length > 8192) return new Response("Submit a table under 8 KiB.",{status:413});
      const reader = req.body?.getReader();
      const chunks=[];
      let size=0;
      if (reader) {
        for (;;) {
          const {done,value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 8192) { await reader.cancel(); return new Response("Submit a table under 8 KiB.",{status:413}); }
          chunks.push(value);
        }
      }
      const form = new URLSearchParams(await new Blob(chunks).text());
      groups=form.get("groups") || ""; pooled=form.get("pooled") || ""; ties=form.get("ties") || "";
    }
    try {
      const r=checkTable(groups,pooled,ties);
      if (req.headers.get("accept")?.split(",")[0] === "application/json")
        return Response.json({method:"rounded-pooled-counts/v1",ties,...r},{headers:{"cache-control":"no-store"}});
      result="<section><h2>"+(r.common ? "Compatible counts exist" : "Incompatible counts")+"</h2>"+
        (r.impossible.length ? "<p>No integer count can produce the printed value in subgroup "+r.impossible.join(", ")+".</p>" : "")+
        "<dl><dt>Total observations</dt><dd>"+r.size+"</dd><dt>Sum permitted by the subgroups</dt><dd>"+interval(r.subgroups)+
        "</dd><dt>Count permitted by the pooled proportion</dt><dd>"+interval(r.pooled)+"</dd><dt>Counts consistent with both</dt><dd>"+interval(r.common)+"</dd></dl></section>";
    } catch(e) { result="<p role=alert>"+esc(e.message)+"</p>"; status=422; }
  } else if (!["GET","HEAD"].includes(req.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD, POST"}});
  return page("Check a pooled proportion",heading("Check a pooled proportion")+
    "<p>"+link("/checks/fisher-exact","Check a Fisher exact probability from a 2 × 2 table")+" · "+link("/checks/reported-test","Check a printed test statistic and probability")+"</p><p>Use this for disjoint subgroups that together contain every observation. Enter reported proportions rounded to the nearest printed place. Each observation counts once.</p>"+
    (sample ? "<p>Leading digit 3 in Table I of Slepkov, Ironside and DiBattista. "+link("https://arxiv.org/pdf/1311.4787v1#page=4","Read the original table")+" · "+link("/api/v1/checks/lean?theorem=Aether.Benford.incompatible_pooled_three","Read the independent Lean replay")+"</p>" : "<p>"+link(route+"?example=benford-v1","Try the published example from Table I")+"</p>")+result+
    '<form method=post action="'+route+'"><label>Subgroup size and proportion, one pair per line<textarea name=groups rows=6 required maxlength=5000>'+esc(groups)+
    '</textarea></label><label>Reported pooled proportion<input name=pooled value="'+esc(pooled)+'" required></label><label>Exact halfway values<select name=ties>'+
    '<option value=either'+(ties==="either"?" selected":"")+'>Allow either adjacent value</option><option value=up'+(ties==="up"?" selected":"")+'>Round up</option></select></label>'+
    '<button>Check integer counts</button></form>',status,{"cache-control":"no-store"});
}
