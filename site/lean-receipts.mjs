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

export function leanReceipts(req) {
  if (!["GET","HEAD"].includes(req.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
  const url=new URL(req.url);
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
      link("https://github.com/OpenXeroth/xeroth-atlas/tree/main/examples/"+folder,"Inspect the fixed challenge")+" · "+
      link("https://arxiv.org/abs/"+paper,"Read the paper")+"</p></section>").join(""));
}
