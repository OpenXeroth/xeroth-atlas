import {parser} from "@lezer/python";
import {Failure} from "./record.mjs";

// Screen obvious saved output. Only the isolated CPython replay decides syntax:
// Lezer reports errors on valid constructs including 1. and a bare yield.
export function validateSource(source,field){
  const text=source.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  const tree=parser.parse(text);
  let executable=false,incomplete=false,timing=false;
  const clocks=new Set();
  let importedTime=false;
  const name=n=>text.slice(n.from,n.to);
  const clock=/^(?:time\.)?(?:time(?:_ns)?|perf_counter(?:_ns)?|monotonic(?:_ns)?|process_time(?:_ns)?)$/;
  // Inspect expressions, so a label in a string can't be mistaken for a timer.
  const usesClock=node=>{
    let found=false;
    node.cursor().iterate(n=>{
      if(n.name==="CallExpression"){
        const callee=name(n.node.firstChild);
        if(clock.test(callee) && (callee!=="time" || importedTime))found=true;
      }
      if(n.name==="VariableName" && clocks.has(name(n)))found=true;
      return !found;
    });
    return found;
  };
  tree.iterate({enter(n){
    if(n.name==="ImportStatement"){
      executable=true;
      if(/^from\s+time\s+import\s+.*\btime\b/.test(name(n)))importedTime=true;
    }
    if(n.name==="FunctionDefinition"||n.name==="CallExpression")executable=true;
    if(n.name==="AssignStatement" && n.node.firstChild?.name==="VariableName"){
      const variable=n.node.firstChild;
      const value=variable.nextSibling?.nextSibling;
      if(value && usesClock(value))clocks.add(name(variable));
      else clocks.delete(name(variable));
    }
    if(n.name==="CallExpression" && name(n.node.firstChild)==="print"){
      const args=n.node.lastChild;
      if(args?.name!=="ArgList")return;
      if(args.lastChild?.type.isError && args.to>=text.trimEnd().length)incomplete=true;
      if(!/\bfile\s*=\s*(?:sys\.)?stderr\b/.test(name(args)) && usesClock(args))timing=true;
    }
  }});
  const fail=(code,explanation)=>{throw new Failure(422,explanation,{code,field,limit:null,explanation});};
  if(incomplete||!executable)fail("calculation_not_python","Attach a Python 3 program. Choose purpose output for saved results.");
  if(timing)fail("timing_on_stdout","Keep stdout repeatable. Send timings to stderr using print(..., file=sys.stderr).");
}
