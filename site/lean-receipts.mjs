import solutions from "./.generated/lean-solutions.json";
import countBounds from "../examples/benford-replay/count-bounds.json";
import benfordReferences from "../examples/benford-replay/direct-references.json";
import benfordPort from "../examples/benford-replay/port-4.36.0.json";
import challenges from "./.generated/lean-challenges.json";
import benford from "../examples/benford-replay/receipt.json";
import heavyLimit from "../examples/g2-mathlib-replay/receipt.json";
import { esc, heading, link, page } from "./views.mjs";

const examples = [
  {receipt:benford, name:"Pooled frequency of leading digit 3",
    scope:"The integer counts permitted by the five subgroup frequencies in Table I cannot produce the printed pooled frequency.",
    paper:"1311.4787v1", folder:"benford-replay"},
  {receipt:heavyLimit, name:"Heavy-mediator limit of the muon integral",
    scope:"For every real coupling, the scaled integral in the pinned model tends to the coupling squared divided by 12π². This calculation assumes the stated one-loop integral.",
    paper:"2506.05511v2", folder:"g2-mathlib-replay"},
];

export async function leanReceipts(req) {
  if (!["GET","HEAD"].includes(req.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
  const url=new URL(req.url);
  if (url.pathname.startsWith("/checks/lean/challenges/")) {
    const digest=url.pathname.slice("/checks/lean/challenges/".length);
    const entry=examples.find(({receipt})=>receipt.challenge_sha256===digest);
    if(!entry)return new Response("Unknown fixed challenge",{status:404});
    return new Response(challenges[digest],{headers:{"content-type":"text/plain; charset=utf-8","cache-control":"public, max-age=31536000, immutable","etag":'"'+digest+'"'}});
  }
  if(url.pathname.startsWith("/checks/lean/solutions/")){
    const hash=url.pathname.slice("/checks/lean/solutions/".length);
    if(hash!==countBounds.receipt.solution_sha256)return new Response("Unknown proof source",{status:404});
    return new Response(solutions[hash],{headers:{"content-type":"text/plain; charset=utf-8","cache-control":"public, max-age=31536000, immutable","etag":'"'+hash+'"'}});
  }
  if(url.pathname==="/api/v1/checks/lean" && url.searchParams.has("solution_sha256")){
    return url.searchParams.get("solution_sha256")===countBounds.receipt.solution_sha256 ? Response.json(countBounds) : Response.json({error:"Unknown proof receipt"},{status:404});
  }
  if(url.pathname==="/api/v1/checks/lean/references"){
    const samples = [benfordReferences];
    const results = samples.map(run => ({build:run.build, result_sha256:run.result_sha256,
      result_object:run.result_object, receipt:run.results[0].receipt}));
    return Response.json({results});
  }
  if(url.pathname==="/api/v1/checks/lean/ports"){
    return Response.json({results:[benfordPort]});
  }
  if (url.pathname.startsWith("/api/")) {
    const theorem=url.searchParams.get("theorem");
    if (!theorem) return Response.json({results:examples.map(({name,receipt})=>({name,theorem:receipt.theorem,kernels:receipt.kernels}))});
    const selected=examples.find(({receipt})=>receipt.theorem===theorem);
    return selected ? Response.json(selected.receipt) : Response.json({error:"Unknown theorem receipt"},{status:404});
  }
  return page("Kernel replay receipts",heading("Kernel replay receipts")+
    "<p>Each replay checks a supplied proof against a separately fixed Lean statement. The receipt identifies both inputs, their exports, the toolchain and the control results.</p>"+
    examples.map(({receipt,name,scope,paper,folder})=>
      "<section><h2>"+esc(name)+"</h2><p>"+esc(scope)+"</p><p><code>"+esc(receipt.theorem)+"</code> · "+esc(receipt.kernels.join(" and "))+"</p><p>"+
      link("/api/v1/checks/lean?theorem="+encodeURIComponent(receipt.theorem),"Read the replay receipt")+" · "+
      link("/checks/lean/challenges/"+receipt.challenge_sha256,"Fixed challenge for a mission milestone")+" · "+
      (receipt.theorem===benfordPort.theorem ? link("/api/v1/checks/lean/ports","Compare the verified Lean 4.35 and 4.36 environments")+" · "+link("/api/v1/checks/lean/references","Inspect direct references in the checked exports")+" · "+link("/checks/lean/solutions/"+countBounds.receipt.solution_sha256,"Download the worked integer-count proof")+" · "+link("/api/v1/checks/lean?solution_sha256="+countBounds.receipt.solution_sha256,"Check its two-kernel receipt")+" · " : "")+link("https://arxiv.org/abs/"+paper,"Read the paper")+"</p></section>").join(""));
}
