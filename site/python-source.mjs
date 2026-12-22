import {parser} from "@lezer/python";
import {Failure} from "./record.mjs";

// Inspect syntax only. The isolated CPython replay remains authoritative.
export function validateSource(source,field){
  const text=source.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  const tree=parser.parse(text);
  let executable=false,invalid=false,timing=false;
  const clocks=new Set();
  const clock=/\b(?:perf_counter(?:_ns)?|time(?:_ns)?|monotonic(?:_ns)?|process_time(?:_ns)?)\s*\(/;
  const usesClock=s=>clock.test(s)||s.match(/[A-Za-z_]\w*/g)?.some(name=>clocks.has(name));
  tree.iterate({enter(n){
    if(n.type.isError)invalid=true;
    if(n.name==="FunctionDefinition"||n.name==="CallExpression")executable=true;
    if(n.name==="AssignStatement" && n.node.firstChild?.name==="VariableName"){
      const v=n.node.firstChild;
      if(usesClock(text.slice(v.to,n.to)))clocks.add(text.slice(v.from,v.to));
    }
    if(n.name==="CallExpression" && /^print\s*\(/.test(text.slice(n.from,n.from+24))){
      const call=text.slice(n.from,n.to);
      if(!/\bfile\s*=\s*(?:sys\.)?stderr\b/.test(call) && usesClock(call))timing=true;
    }
  }});
  const fail=(code,explanation)=>{throw new Failure(422,explanation,{code,field,limit:null,explanation});};
  if(invalid||!executable)fail("calculation_not_python","Attach executable Python 3 code with a call or function. Choose purpose output for saved results.");
  if(timing)fail("timing_on_stdout","Keep stdout repeatable. Send timings to stderr using print(..., file=sys.stderr).");
}
