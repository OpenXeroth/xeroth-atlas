import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {besideOutput,computedNumbers,numberLines,numbersIn} from "./computed-numbers.mjs";

test("a number is read as it is written, and a name is no number",()=>{
  assert.deepEqual(numbersIn("−3.54e-5, 1.27 × 10^{-3}, 2·10⁻⁴, 35.4 %, 12,345.60 and 7").map(n=>[n.text,n.value,n.digits]),
    [["−3.54e-5",-3.54e-5,3],["1.27 × 10^{-3}",1.27e-3,3],["2·10⁻⁴",2e-4,1],["35.4 %",0.354,3],["12,345.60",12345.6,7],["7",7,1]]);
  assert.deepEqual(numbersIn("1.23 x 10^-10, 5 x 105, (1,0.6667) and 1.5e-5,2.5").map(n=>[n.text,n.value]),[["1.23 x 10^-10",1.23e-10],["5",5],["105",105],["1",1],["0.6667",0.6667],["1.5e-5",1.5e-5],["2.5",2.5]]);
  assert.deepEqual(numbersIn("arXiv 2611.16182v1, Theorem 4.10, Section 3.14, version 3.12.1, x1.234 and Table 2"),[]);
});

test("each decimal number of a finding is found in the output, or the reader learns what stands there",()=>{
  const output=["b/(2f+2) at 128: 3.533907e-05\nrisk 1.27301224\nshare 0.35412\nerror 0.12\ncases 7"];
  const found=besideOutput(["The bound is 3.54e-5, not 3.53e-5. The risk is 1.273 and the share 35.4%.","The error is 0.1234, the loss 7.21, the level 0.0253 and 12.5 of 7 cases."],output,["alpha = 0.0253"]);
  assert.deepEqual(found.map(n=>[n.text,n.check,n.nearest]),[["3.54e-5","rounded otherwise","3.533907e-05"],["3.53e-5","printed",undefined],["1.273","printed",undefined],["35.4%","printed",undefined],
    ["0.1234","fewer digits","0.12"],["7.21","not printed","7"],["0.0253","given",undefined],["12.5","not printed","7"]]);
  const lines=numberLines(found);
  assert.match(lines[0],/found 3 of 7/);
  assert.equal(lines[1],"1. 3.54e-5: the output prints 3.533907e-05, which rounds to something else. A bound may be cut on purpose. Anything else is a wrong digit.");
  assert.equal(lines.at(-1),"Not printed, and stated in the program or the task: 0.0253. See that none of them is offered as a result.");
  assert.match(numberLines(besideOutput(["The risk is 1.273."],output))[0],/found the one that needs an output/);
  assert.deepEqual(numberLines(besideOutput(["All 7 cases hold."],output)),[]);
  assert.equal(numberLines(besideOutput([Array.from({length:20},(_,i)=>"9."+(100+i)).join(" and ")],output)).at(-1),"and 8 more.");
});

test("the output is read in any layout",()=>{
  const missing=(text,output,given=[])=>besideOutput([text],[output],given).filter(n=>n.check!=="printed").map(n=>n.text);
  for(const output of ["[0.6667,1.2731,2.5001]","1,0.6667,1.2731,2.5001","a_0.6667 b=1.27310s;2.50012ms"])assert.deepEqual(missing("Values 0.6667, 1.2731 and 2.5001.",output),[],output);
  for(const [text,output] of [["35.4 per cent","0.35412"],["0.354","x=.354"],["about .354","0.3541"],["The energy is 1234.57 at 2101.123","energy 1234.5678 [2101.1234, 5]"],["$3.54\\,\\times\\,10^{-5}$","3.54e-05"],["12,345.60","12345.6"],["1,234.57","(1,234.57,12)"],["1.273","energy......1.273"],["0.354","energy.......354"],["0.00354","energy.......354e-2"],["1.23 X 10^-10","1.23e-10"],["doi 10.1103/PhysRev.12.345 holds","1"]])assert.deepEqual(missing(text,output),[],text);
  assert.deepEqual(missing("The value is 0.6067.","0.6667",["# expected 0.6067"]),["0.6067"],"a number that the program only states");
});

test("a number with another sign or another power is not the printed one",()=>{
  const said=(text,output,given=[])=>besideOutput([text],[output],given).map(n=>[n.check,n.nearest]);
  for(const output of ["-1.273","x = \u22121.2731","(-1.273, 5)"])assert.equal(said("Measured 1.273.",output)[0][0],"other sign",output);
  assert.deepEqual(said("Measured -1.273.","1.273"),[["other sign","1.273"]]);
  assert.match(numberLines(besideOutput(["Measured 1.273."],["-1.273"]))[1],/^1\. 1\.273: the output prints -1\.273, which has the other sign\./);
  for(const output of ["1.273 × 10^{-5}","1.273×10⁻⁵","v1.273 x 10^-5s","1.273e-05","1.273D-05","1.273 \\times 10^{-5}","1,273.0 × 10^{-5}"])assert.equal(said("Measured 1.273.",output)[0][0],"not printed",output);
  for(const [text,output] of [["1.273 × 10^{-5}","1.273 × 10^{-5}"],["1.273e-5","1.273D-05"],["-1.273","-1.2731"],["1.273","0.5-1.273"],["1.273","a-1.273 b"],["1.273","1.273 and -1.273"],["1.273","1.273 × 10 5"]])assert.deepEqual(said("Measured "+text+".",output),[["printed",undefined]],output);
  // A minus sign after a comma, a bracket, a space or a command belongs to the number. Between two numbers or behind a word it can be a range.
  for(const output of ["0.5,-1.273","seed,effect\n1,-1.273\n","[0.5,-1.273]","effect -1.273","$x\\approx-1.273$","$- 1.273$","is $-$1.273","-$1.273$","$-\\,1.273$","-\\num{1.273}","-\\textbf{1.273}"])assert.equal(said("Measured 1.273.",output)[0][0],"other sign",output);
  for(const [text,output] of [["The interval is $[-2.518,-1.273]$.","lo -2.518 hi -1.273"],["It is (0.500,-1.273).","[0.500, -1.273]"],["It lies in 1.273--1.285.","1.273 1.285"],["It lies in 1.273-1.285.","1.273 1.285"],["It is $x\\approx-1.273$.","-1.273"],["It is $- 1.273$.","-1.273"],["It is $x\\le-1.273$.","[1,-1.273]"],["1.273 ± 0.012","1.273 +- 0.012"],["It is {-}1.273.","-1.273"],["It is 1.273.","–1.273"]])
    assert.deepEqual(said(text,output).map(([check])=>check).filter(c=>c!=="printed"),[],text);
  for(const output of ["1.273$\\times$10$^{-5}$","1.273$\\times 10^{-5}$","1.273~\\times~10^{-5}","1.273*10^(-5)","1.273 * 10**(-5)","1.273 x 10-5","1.273(2)e-05","1.273 ⋅ 10^{-5}","1.273 \\times {10}^{-5}","1.273\\cdot{}10^{-5}","1.273 \\times\\ 10^{-5}","1.273 × 10^{ -5 }","1.273d-5","(1.273 ± 0.002) × 10^{-5}"]){
    assert.equal(said("Measured 1.273.",output)[0][0],"not printed",output);
    assert.equal(said("Measured 1.273e-5.",output)[0][0],"printed",output);
  }
  assert.equal(said("Measured 1.273$\\times10^{-5}$.","1.273e-05")[0][0],"printed");
  assert.deepEqual(["1.273%","0.01273","127.3%","127.3","1.273"].map(output=>said("Measured 0.01273.",output)[0][0]),["printed","printed","not printed","not printed","not printed"]);
  assert.deepEqual(["1.273%","1.273","0.01273","127.3%","127.3"].map(output=>said("Measured 1.273%.",output)[0][0]),["printed","printed","printed","not printed","not printed"]);
  assert.deepEqual(["38.1","4.2","35.4","0.35","0.3542"].map(output=>said("Measured 35.42%.",output)[0][0]),["not printed","not printed","fewer digits","fewer digits","printed"]);
  for(const [text,...outputs] of [["12.34–15.67%","12.34% 15.67%","0.1234 0.1567"],["From 12.34 to 15.67%","12.34 15.67"],["35.42 ± 0.311%","0.3542 0.00311"],["(35.42 ± 0.311)%","35.42% 0.311%","35.42 0.311"],["0.3542","35.42 ± 0.31%"],["35.42\\,\\%","35.42%"],["$35.42$\\%","0.3542"],["$35.42$%","35.42%"],["$1.273\\times10^{-3}$%","1.273e-05"]])
    for(const output of outputs)assert.deepEqual(said("Rates of "+text+".",output).filter(([check])=>check!=="printed"),[],text+" beside "+output);
  assert.deepEqual(["35.4 +/- 0.3%","-35.42 +/- 0.31%","35.4, 95% CI 33.1 to 37.2"].map(output=>said("Accuracy is 35.42%.",output)[0]),[["fewer digits","35.4"],["other sign","-35.42"],["fewer digits","35.4"]]);
  for(const output of ["mean 1.273\npercentile 2.5: 0.51","max 1.273\npercentiles 0.51 2.06","loss 1.273 percent_done 45.0","mean 1.273\npercent explained 82.1","mean=1.273 percentile_95=2.41","1.273\n% of runs","loss 1.273 percentage_done 45"])assert.equal(said("Measured 1.273.",output)[0][0],"printed",output);
  for(const [text,output] of [["3.54 percentage points","0.0354"],["3.54 percentage points","3.54%"],["0.0354","3.54 percentage points"],["3.54 percentage-point","0.0354"]])assert.equal(said("A gain of "+text+".",output)[0][0],"printed",text);
  assert.equal(said("Measured 35.42\npercent.","35.42%")[0][0],"printed");
  assert.equal(said("Measured 1.273(4)%.","1.273 percent")[0][0],"printed");
  assert.equal(said("Measured 1.273 ± 0.02%.","-1.273 percent")[0][0],"other sign");
  assert.deepEqual(said("The effect is 12.34, 95% CI 11 to 14.","effect 12.90 se 0.12"),[["not printed","12.90"]]);
  assert.deepEqual(said("The error is 0.412.","error 0.471\nloss 41.3, 95% done"),[["not printed","0.471"]]);
  for(const [text,output] of [["1.273 ± 0.0123","1.273 +/- 0.0123"],["1.273 +/- 0.0123","1.273 0.0123"],["35.42 ± 0.311%","35.42 +/- 0.311%"]])assert.deepEqual(said(text,output).map(([check])=>check),["printed","printed"],text);
  assert.deepEqual(said("Rose from 12.34 to 15.67%. The baseline 12.34 is old.","0.1234 0.1567").map(([check])=>check),["printed","printed"]);
  assert.equal(said("Measured 1.273e-3.","1.273 × 10^-3 %")[0][0],"not printed");
  assert.deepEqual(said("Measured 1.273.","5",["x = -1.273"]),[["not printed","5"]]);
});

test("neither a long run of digits nor a long output holds a review up",()=>{
  const began=Date.now(),digits="7".repeat(200000);
  assert.deepEqual(besideOutput(["The seed is 0.1234, "+digits.slice(0,8000)+"n."],["seed 0.1234\n"+digits+"n\n"+"0."+digits+"E-5001"]),[{text:"0.1234",check:"printed"}]);
  for(const slow of ["5,"+digits.repeat(9),"counts "+"100,".repeat(400000)+"0.5",".".repeat(1e6),"1.5"+" ".repeat(1e6)+"x","1.".repeat(5e5)])
    assert.equal(besideOutput(["The seed is 0.1234."],["0.1234 "+slow])[0].check,"printed");
  const many=Array.from({length:1300},(_,i)=>"0."+(1000+i)).join(" ");
  assert.equal(besideOutput([many],["0.5 ".repeat(400000)]).length,100,"the first hundred are compared");
  assert.ok(besideOutput(["It is 3.150."],["3."+"1".repeat(20000)])[0].nearest.length<40);
  assert.equal(besideOutput(["The seed is 0.1234."],["0.5 ".repeat(400000)+"0.1234"])[0].check,"printed");
  assert.ok(Date.now()-began<20000,"it took "+(Date.now()-began)+" ms");
  assert.match(numberLines(besideOutput(["The seed is 0.1234."],["0.1234 "+"x".repeat(4e6)]))[0],/too long for Atlas/);
});

test("the numbers of a submission are compared with its saved output and with Atlas's own rerun",async()=>{
  const db=new DatabaseSync(":memory:"),objects=new Map(),file=(purpose,text)=>{const b=new TextEncoder().encode(text),sha256=createHash("sha256").update(b).digest("hex");objects.set("drafts/author/"+sha256,{arrayBuffer:async()=>b.buffer});return {purpose,sha256,bytes:b.length};};
  db.exec("CREATE TABLE drafts(id TEXT,owner TEXT);INSERT INTO drafts VALUES('d','author')");
  const env={STAGING:{get:async k=>objects.get(k)||null},DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a)??null})})}};
  const program=file("calculation","print(0.6667)"),look=p=>computedNumbers(env,{id:"d",nonce:"n"},{title:"The value is 0.6067",body:"",artifacts:[program],...p});
  assert.deepEqual(await look({}),[],"nothing to compare with yet");
  db.exec("CREATE TABLE milestone_calculation_receipts(draft TEXT,revision TEXT,body TEXT,excerpts TEXT)");
  db.prepare("INSERT INTO milestone_calculation_receipts VALUES('d','n','{}',?)").run(JSON.stringify({[program.sha256]:{stdout_tail:"0.6667\n"}}));
  assert.deepEqual(await look({}),[{text:"0.6067",check:"not printed",nearest:"0.6667"}]);
  assert.deepEqual(await look({artifacts:[program,file("output","0.60671\n")]}),[{text:"0.6067",check:"printed"}]);
  // The end of a long output is not the whole of it.
  const whole=file("output","0.60671\n"+"x\n".repeat(9)+"0.6667\n");
  db.prepare("UPDATE milestone_calculation_receipts SET body=?,excerpts=?").run(JSON.stringify({checks:[{file:program.sha256,stdout_sha256:whole.sha256,stdout_bytes:whole.bytes}]}),JSON.stringify({[program.sha256]:{stdout_tail:"0.6667\n",output_kept:true}}));
  assert.deepEqual(await look({}),[{text:"0.6067",check:"printed"}]);
  assert.deepEqual(await look({artifacts:[]}),[]);
  assert.deepEqual(await look({job:{kind:"number"}}),[]);
});

test("a planted number that this program would point out is not used",async()=>{
  const {ofSubmission}=await import("./planted-faults.mjs"),objects=new Map(),file=(purpose,text)=>{const b=new TextEncoder().encode(text),sha256=createHash("sha256").update(b).digest("hex");objects.set("drafts/author/"+sha256,{arrayBuffer:async()=>b.buffer});return {purpose,sha256,bytes:b.length,url:"https://archive.atlas.xeroth.ai/objects/sha256/"+sha256.slice(0,2)+"/"+sha256};};
  const env={STAGING:{get:async k=>objects.get(k)||null}},made=(said,output,purpose="calculation")=>ofSubmission(env,{owner:"author",proposal:JSON.stringify({title:"A share",body:"The share of failures is "+said+".",artifacts:[file(purpose,"import data"),file("output",output)]})});
  for(const [said,output] of [["35.4%","share 35.41 %"],["\u22120.7312","-0.73121"],["12,345.60","12345.6"],["3.54 \u00d7 10^{-5}","3.541e-05"],["0.7312","0.73121"]])
    for(let n=0;n<25;n++)assert.ok(!(await made(said,output))?.fault.swap,said);
  assert.ok((await Promise.all(Array.from({length:25},()=>made("0.7312","0.73121","explanation")))).some(Boolean),"without a program nothing points it out");
});
