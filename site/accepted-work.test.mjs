import assert from "node:assert/strict";
import {gunzipSync} from "node:zlib";
import test from "node:test";
import {disputedParts} from "./accepted-work.mjs";
import {collection, findingsPage, paperPage} from "./public.mjs";
import {dependencies} from "./connections.mjs";
import {answerLines, oneSentence, publicJob} from "./job-form.mjs";
import {jobInputs, spoken} from "./jobs.mjs";
import {published, row} from "./collection.fixture.mjs";

const read=async r=>(await r).text();
const record=n=>({id:"urn:xeroth-atlas:investigation:00000000-0000-4000-8000-00000000000"+n,revision:String(n).repeat(64)});
// The same small collections after reviewers have accepted some answers.
function reviewed(change){
  const env=published(),open=h=>JSON.parse(gunzipSync(env.objects.get("collections/aether/"+h+".gz"))),head=env.ARCHIVE.head;
  let snapshot;
  const at=async()=>snapshot ??= await (async()=>{
    const m=open((await head("current.json")).customMetadata.snapshot),rows=m.groups.map(g=>open(g.parts[0][1])),links=m.groups.map(g=>open(g.links)),graph=open(m.graph);
    const more=change({rows:rows.map(list=>({list,of:k=>list.find(r=>r.key===k)})),links,graph})||{};
    m.groups.forEach((g,i)=>{const list=[...rows[i]].sort((a,b)=>a.suffix<b.suffix?-1:1);g.parts=[[list.at(-1).suffix,env.put(list),list.length]];g.count=list.length;g.links=env.put(links[i]);});
    return env.put({...m,graph:env.put(graph),...(more.findings?{findings:env.put(more.findings)}:{})});
  })();
  return {...env,ARCHIVE:{...env.ARCHIVE,head:async k=>k.endsWith("current.json")?{customMetadata:{snapshot:await at()}}:null}};
}
const page=(env,paper,q)=>read(paperPage(env,paper,new URLSearchParams(q)));

test("an accepted check stands beside the claim it tested, and an error it followed is no longer a warning",async t=>{
  t.mock.method(console,"error",()=>{});
  const env=reviewed(({rows:[a]})=>{
    a.list.push(row("checks/1111111111","survival",{title:"Theorem 4.2 after the error in Theorem 4.1",claim:"c076",finding:"I followed it.\n\nIt holds.",note:"Two reviewers accepted it."},{status:["calc","Still stands"],record:record(1)}),
      row("checks/2222222222","argument",{title:"The printed argument for Theorem 4.2",claim:"c076",finding:"1. First step."},{status:["error","A step of the printed argument fails"],record:record(2)}));
    a.of("claims/c076").survives=[{error:"M-1",verdict:"stands in part",left:"One step only.",key:"checks/1111111111"}];
  });
  const html=await page(env,"2606.27014",{record:"claims/c076"});
  assert.doesNotMatch(html,/An error is reported in something this claim rests on/);
  assert.match(html,/Theorem 4\.1<\/a> fails\. This claim stands only in part\. One step only\. <a href="[^"]*checks%2F1111111111[^"]*">Confirmed by two reviewers<\/a>\./);
  assert.match(html,/After an error: <a[^>]*>Theorem 4\.2 after the error in Theorem 4\.1<\/a> · Still stands/);
  assert.match(html,/Printed argument: <a[^>]*>The printed argument for Theorem 4\.2<\/a> · A step of the printed argument fails/);
  const check=await page(env,"2606.27014",{record:"checks/1111111111"});
  assert.match(check,new RegExp("/records/"+encodeURIComponent(record(1).id)+"/revisions/"+record(1).revision+'">Read the whole check'));
  assert.match(check,/<p>I followed it\.<\/p><p>It holds\.<\/p>/);
  assert.match(await page(env,"2606.27014"),/A step of the printed argument fails: <a/,"the paper's own page lists the check under its claim");
});

test("the record says which errors reviewers confirmed, and a refuted report leaves the list",async t=>{
  t.mock.method(console,"error",()=>{});
  const env=reviewed(({rows:[a]})=>{
    const one=a.of("errors/M-1"),two=a.of("errors/M-2");
    Object.assign(one,{record:record(3),fields:{...one.fields,review:"confirmed",checks:[...one.fields.checks,{kind:"two_reviewers",detail:""}]},detail:{...one.detail,corrected_statement:"Add the term.",correction_check:"What differs: a term.\n\nWhy it holds: a proof.",corrected_in:record(4)}});
    Object.assign(two,{record:record(5),fields:{...two.fields,review:"refuted",withdrawal:"Two reviewers found that this report is wrong. The index is right."}});
    Object.assign(a.of("claims/c076"),{errors:undefined,history:[{event:"error reported",key:"errors/M-2"},{event:"report refuted",key:"errors/M-2",date:"2026-12-27"}]});
    return {findings:[{id:"M-1",kind:"error",paper:"2606.27014v2",severity:"main result",headline:"The bound fails.",review:"confirmed",checks:[]}]};
  });
  const claim=await page(env,"2606.27014",{record:"claims/c075"});
  assert.match(claim,/Checked by two reviewers who did not see each other’s report<\/li>/);
  assert.match(claim,/Two reviewers who did not see each other’s report confirmed it\./);
  assert.match(claim,/Add the term\.<\/p><p>What differs: a term\.<\/p><p>Why it holds: a proof\.<\/p>.*The accepted correction<\/a>/s);
  const paper=await page(env,"2606.27014");
  assert.match(paper,/Read 1 reported error/);
  assert.doesNotMatch(paper.split("has withdrawn (1)")[0],/A wrong index/,"a refuted report stands only among the withdrawn ones");
  assert.match(await page(env,"2606.27014",{finding:"M-2"}),/Reported error in Theorem 4\.2, found wrong in review<\/p>.*A wrong index\..*Atlas was wrong here\.<\/strong> Two reviewers found that this report is wrong\. The index is right\. <a[^>]*>Read the reviewers’ reasons/s);
  assert.match(await page(env,"2606.27014",{record:"claims/c076"}),/Error reported<\/a><\/li><li><a[^>]*>The reported error was refuted<\/a> · 27 December 2026/);
  assert.match(await read(findingsPage(env,new URLSearchParams())),/Reported errors \(1\)/);
});

test("a claim shows the condition with which its result holds, what became of the paper since, and that Atlas withdrew a report",async t=>{
  t.mock.method(console,"error",()=>{});
  const env=reviewed(({rows:[a]})=>{
    const one=a.of("errors/M-1"),two=a.of("errors/M-2");
    Object.assign(two,{fields:{...two.fields,severity:"secondary result",outcome:"condition",note:"The horizon is fixed.",published:"The journal prints the same theorem",later:"One later paper uses it for a random horizon",
      newer:[{paper:"2606.27014",version:3,date:"2026-12-20",comment:"Typos corrected"}]}});
    Object.assign(one,{fields:{...one.fields,withdrawal:"The paper’s own definition excludes the example",corrections:[{date:"2026-12-25",why:"Atlas used another definition"}]}});
    Object.assign(a.of("claims/c075"),{errors:undefined,history:[{event:"error reported",key:"errors/M-1",date:"2026-12-16"},{event:"report withdrawn",key:"errors/M-1",date:"2026-12-25"}]});
  });
  const html=await page(env,"2606.27014",{record:"claims/c076"});
  assert.match(html,/A supporting result leaves out a condition that it needs\.<\/strong> Condition: The horizon is fixed\. A wrong index\./);
  assert.match(html,/The paper has changed since Atlas judged it\. <a href="https:\/\/arxiv\.org\/abs\/2606\.27014v3">Version 3<\/a> is dated 2026-12-20, with the authors’ note “Typos corrected”\./);
  assert.match(html,/In the published version: The journal prints the same theorem<\/li><li>Later papers that use it: One later paper uses it for a random horizon/);
  assert.match(html,/<dt>Corrected statement<\/dt><dd><p>Condition: The horizon is fixed\.<\/p><p class=dim>Nobody has written out the corrected statement yet\./);
  const both=reviewed(({rows:[a]})=>{
    const two=a.of("errors/M-2");
    two.fields={...two.fields,severity:"secondary result",outcome:"condition",note:"The horizon is fixed."};a.of("errors/M-1").detail={};
    a.of("claims/c076").errors=[{key:"errors/M-2",basis:"read"},{key:"errors/M-1",basis:"read"}];
  });
  assert.match(await page(both,"2606.27014",{record:"claims/c076"}),/<dt>Corrected statement<\/dt><dd>None is recorded\./,"a condition completes nothing while another error breaks the result");
  assert.match(await page(env,"2606.27014",{record:"claims/c075"}),/Error reported<\/a> · 16 December 2026<\/li><li><a[^>]*>Atlas withdrew the report<\/a> · 25 December 2026/);
  const [standing,withdrawn]=(await page(env,"2606.27014")).split("Errors and results that Atlas reported and has withdrawn (1)");
  assert.ok(!standing.includes("The bound fails.") && withdrawn.includes("The bound fails."),"a withdrawn report stands among the withdrawn ones only");
  assert.match(await page(env,"2606.27014",{finding:"M-1"}),/withdrawn by Atlas<\/p>.*Atlas was wrong here\.<\/strong> The paper’s own definition excludes the example\..*Corrected on Atlas<\/dt><dd>2026-12-25\. Atlas used another definition\./s);
});

test("a task says what the error does to the result",async t=>{
  t.mock.method(console,"error",()=>{});
  const asked=error=>jobInputs(published({},error),"still:2701.00001v1:Theorem-7:M-2"),condition=await asked({severity:"secondary result",outcome:"condition",note:"The horizon is fixed.",review:"confirmed"});
  assert.equal(condition.question,"Does Theorem 7 of 2701.00001v1 still hold after the confirmed error in Theorem 4.2 of 2606.27014v2?");
  assert.deepEqual([condition.inputs.error.severity,condition.inputs.error.needs],["A supporting result leaves out a condition that it needs","Condition: The horizon is fixed."]);
  assert.ok(condition.show.includes("  Condition: The horizon is fixed."),"the task shows the condition");
  for(const [error,said] of [[{outcome:"fails"},"A result fails"],[{outcome:"slip"},"A result contains a slip"],[{outcome:"proof"},"The proof of a result fails, and the result may still be true"],[{},"An error is reported in a result"]]){
    const task=await asked({severity:"result",...error});
    assert.ok(task.show.includes("- M-2, Theorem 4.2 of 2606.27014v2 ("+said+")"),said);
    assert.match(task.question,/after the reported error in Theorem 4\.2 of 2606\.27014v2\?$/);
  }
});

test("a connection that reviewers confirmed says so, with what goes beyond the cited result",async t=>{
  t.mock.method(console,"error",()=>{});
  const link={state:"reviewed",kind:"requires",from:["2701.00001",["claims/c001"]],to:["2606.27014",["claims/c076"]],place:"Theorem 4.2",at:"Theorem 7",how:"Safety follows.",mismatch:"It needs one step.",words:"Apply Theorem 4.2.",record:record(6)};
  const env=reviewed(({links})=>{for(const l of links){const at=l.findIndex(x=>x.id==="x0001");l.splice(at,1,link);}});
  const html=await page(env,"2701.00001",{record:"claims/c001"});
  assert.match(html,/This claim requires it\.<\/span> Safety follows\.<br><strong>It goes beyond what the other result says\.<\/strong> It needs one step\.<br><a[^>]*>Confirmed by two reviewers/);
  assert.doesNotMatch(html.split("What was found")[0],/No reviewer has judged these links yet/);
  assert.match(await page(env,"2701.00001",{view:"connections"}),/A link that two reviewers confirmed says so\. Nobody has judged the others\./);
  const answer=await dependencies(env,{paper:"2606.27014",result:"Theorem 4.2",direction:"in"});
  assert.deepEqual([answer.rests_on_this.direct[0].told_by,answer.rests_on_this.direct[0].record.endsWith(record(6).revision)],["Two reviewers confirmed it.",true]);
});

test("a claim that a researcher read into Atlas cites the accepted reading",async t=>{
  t.mock.method(console,"error",()=>{});
  const env=reviewed(({rows:[,b]})=>{Object.assign(b.of("claims/c001"),{record:record(7),blob:record(7).revision,source_project:"atlas"});});
  const r=(await collection(env,new URLSearchParams({record:"claims/c001"}),"2701.00001")).record;
  assert.deepEqual([r.accepted_work.revision,r.source_url],[record(7).revision,undefined]);
  assert.match(await page(env,"2701.00001",{record:"claims/c001"}),/Read the accepted reading that recorded this/);
});

test("a task names its results as a reader would, in the paper's order",async t=>{
  t.mock.method(console,"error",()=>{});
  const env=reviewed(({rows:[a]})=>{for(const n of [102,99,101])a.list.push(row("claims/c"+String(n).padStart(3,"0"),"claim",{location:"Section 9",statement:"Statement "+n+"."}));});
  const {show}=await jobInputs(env,"connection:2701.00001v1:2606.27014v2");
  assert.deepEqual(show.map(l=>/^- (c(?:099|10\d)),/.exec(l)?.[1]).filter(Boolean),["c099","c101","c102"]);
  assert.deepEqual(["c006","Theorem 4.2"].map(spoken),["claim c006","Theorem 4.2"]);
  const lines=answerLines({kind:"argument",answer:{verdict:"fails",steps:[{says:"It adds the bounds.",quote:"we add",check:"With T equal to 1."}],failure:{quote:"we add",why:"T is random.",case:"T is 0 or 2.",result:"true",because:"A union bound gives it."}}});
  assert.deepEqual([lines.includes("Step 1"),lines.some(l=>/^ *Result: true, for another reason than the printed one$/.test(l))],[true,true]);
  assert.deepEqual(answerLines({kind:"missing",answer:{entries:[{items:[1],verdict:"not given",searched:"The appendix."}]}})[0],"Entry 1");
});

test("the public record keeps one sentence of a long quotation unless the licence allows more",()=>{
  const quote="\\begin{theorem} "+"Let $f$ be a map between two spaces with a norm. ".repeat(9)+"Then the regret $r$ is at most $B$ for every plan. We say more about it below. \\end{theorem}";
  const job={kind:"argument",answer:{verdict:"follows",steps:[{says:"The regret of every plan is at most B.",quote,check:"I repeated it."},{says:"Short.",quote:"a short passage",check:"Fine."}]}};
  const shown=publicJob(job);
  assert.equal(shown.answer.steps[0].quote,"Then the regret $r$ is at most $B$ for every plan.");
  assert.deepEqual([shown.answer.steps[1].quote,shown.shortened],["a short passage",["answer.steps[1].quote"]]);
  assert.equal(publicJob({...job,licence:"http://creativecommons.org/licenses/by/4.0/"}).answer.steps[0].quote,quote);
  assert.equal(publicJob({...job,licence:"http://arxiv.org/licenses/nonexclusive-distrib/1.0/"}).answer.steps[0].quote.length<420,true);
  const formula="\\begin{align} "+"x_{i} + y_{i} \\leq z \\\\ ".repeat(40)+"\\end{align}";
  assert.ok(formula.startsWith(oneSentence(formula)) && oneSentence(formula).length<=420,"one long formula is cut");
});

test("a dispute is handed over field by field, in whole words",()=>{
  const fields=[["paper_says","paper says: ","The truth: The size was 10."],["truth","truth: ","The size was 100.\n\nresult: it is 12 % of 10 000 cases."],["how_shown","how shown: ","Put n = 10.5 in it.\nIt fails."]];
  const said=quote=>disputedParts(quote,fields)?.map(p=>p.field+": "+p.words);
  assert.deepEqual(said("size was 100"),["truth: size was 100."]);
  assert.deepEqual(said("uth: The size was 100."),["truth: The size was 100."]);
  assert.deepEqual(said("result: it is 12"),["truth: result: it is 12 %"]);
  assert.deepEqual(said("% of 10"),["truth: % of 10 000"]);
  assert.deepEqual(said("n = 1"),["how_shown: n = 10.5"]);
  assert.deepEqual(said("was 10.\n\ntruth: The size"),["paper_says: was 10.","truth: The size"]);
  assert.deepEqual(said("000 cases.\n\nho"),["truth: 10 000 cases."]);
  const one=(quote,words)=>disputedParts(quote,[["how_shown","how shown: ",words]])[0].words;
  assert.equal(one("size 10","size   cost\nsize 10   125\nsize 20   250"),"size 10   125");
  assert.equal(one("n = 10","use n = 10\n\n200 runs"),"n = 10\n\n200");
  assert.equal(one("is 12","The loss is 12 \\%"+"x".repeat(200)),"is 12 \\%"+"x".repeat(200));
  assert.equal(one("300 cases","In 2019 300 cases"),"2019 300 cases");
  assert.deepEqual(said("was 10.\n\ntruth: "),["paper_says: was 10."]);
  assert.deepEqual(said(fields.map(([,name,words])=>name+words).join("\n\n")).length,3);
  assert.deepEqual([said("gone"),said(" "),said("shown: ")],[undefined,undefined,[]]);
  const began=Date.now();disputedParts("aa",[["a","a: ","b "+"a".repeat(59000)]]);disputedParts("7",[["a","a: ","7 "+"125 ".repeat(20000)]]);assert.ok(Date.now()-began<500);
});
