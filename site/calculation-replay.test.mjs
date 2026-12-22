import assert from "node:assert/strict";
import test from "node:test";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {action} from "./desk.mjs";
import {sha} from "./record.mjs";
import {calculationInterface,compareReplay,replaySpec} from "./calculation-replay.mjs";
import {calculationImage,receiveCalculation,requiredCalculation} from "./calculation-admission.mjs";
import {technicalReturn} from "./technical-return.mjs";

const circle={id:"urn:xeroth-atlas:question:5ba85d31-5b5e-8bbd-a0f7-7a5f6bf245a9",kind:"question",
  revision:"a8ad7fb83bb99818e11ceecfa52467965a9728a6025e46b3e5fca0076a8db5d0",content:{field:"Geometry",
    provenance:{origin:"native_atlas",tool_version:"atlas"},sources:[],mission:{milestones:[{id:"m1",title:"Circle loss",task:"Compare the prescribed designs",done_when:"Both loss paths agree",evidence:["argument","calculation"]}]}}};
// Declared only here: the area of a disc, and two other quantities, called on prescribed inputs.
const synthetic={id:"urn:xeroth-atlas:question:11111111-2222-4333-8444-555555555555",kind:"question",revision:"b".repeat(64),
  content:{field:"Geometry",provenance:{origin:"native_atlas",tool_version:"atlas"},sources:[],mission:{milestones:[{id:"m1",title:"Disc",task:"Compute areas",done_when:"Areas agree",evidence:["calculation"],
    calculation_interface:{function:"areas",arguments:[{name:"radii",type:"number[]"},{name:"scale",type:"integer"}],returns:"number[]",tolerance:"0.000001",
      summary:"Return the area of a disc for each radius, multiplied by scale.",
      cases:[{label:"Unit and two",arguments:[["1","2"],1],expected:["3.141592653589793","12.566370614359172"]},
        {label:"Scaled",arguments:[["0.5","3"],2],expected:["1.5707963267948966","56.548667764616276"]}]}}]}}};

const circlePython=`import math
def solve(angles):
    d=[[math.cos(x-y) for y in angles] for x in angles]
    loss=0.0
    for i in range(18):
        for j in range(i,18):
            for k in range(j,18):
                l=[i//2,j//2,k//2]
                for r in range(3):
                    a,b,c=l[r],l[(r+1)%3],l[(r+2)%3]
                    if a!=b and a!=c: continue
                    loss+=math.log(math.exp(d[a][b])+math.exp(d[a][c]))-1
    return [loss,loss]
`;
const circleHexagon="def solve(angles):\n    return [352.0871,352.0871]\n";
const areasPython="import math\ndef areas(radii, scale):\n    return [math.pi*r*r*scale for r in radii]\n";
const areasOtherExample="import math\ndef areas(radii, scale):\n    return [math.pi*r*r for r in (1.0, 2.0)]\n";

function run(driver,source,digest){
  const dir=mkdtempSync(join(tmpdir(),"replay-"));
  writeFileSync(join(dir,"driver.py"),driver);writeFileSync(join(dir,digest+".py"),source);
  const out=spawnSync("python3",[join(dir,"driver.py")],{encoding:"utf8"});
  return out.status===0?out.stdout.trim():"";
}

for(const [name,target,good,bad] of [["circle m1",circle,circlePython,circleHexagon],["a synthetic mission",synthetic,areasPython,areasOtherExample]])
test("replay of "+name+" passes a correct program and fails one that solves a different example",async()=>{
  const db=new DatabaseSync(":memory:"), blobs=new Map();
  db.exec(`CREATE TABLE desk_accounts(id,credit,role,key_hash,disabled);
    CREATE TABLE drafts(id PRIMARY KEY,owner,nonce,contact,proposal,status,UNIQUE(owner,nonce));
    CREATE TABLE revisions(id,revision,body,title,kind,seq); CREATE TABLE heads(id,revision);
    CREATE TABLE relations(id,revision,target,consumed,type)`);
  const env={DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),run:()=>db.prepare(q).run(...a),all:()=>({results:db.prepare(q).all(...a)})})})},
    STAGING:{put:async(k,data)=>{blobs.set(k,data);return true;}}};
  const key="a".repeat(64);
  db.prepare("INSERT INTO desk_accounts VALUES('author','Researcher','contributor',?,0)").run(await sha(key));
  db.prepare("INSERT INTO revisions(id,revision,body) VALUES(?,?,?)").run(target.id,target.revision,JSON.stringify(target));
  db.prepare("INSERT INTO heads VALUES(?,?)").run(target.id,target.revision);
  const req=new Request("https://atlas.test/actions/preview",{headers:{authorization:"Bearer "+key}});
  const shown=calculationInterface(target,target.content.mission.milestones[0]);
  assert.ok(shown.cases.length>=2 && shown.function && shown.tolerance);
  for(const correct of [true,false]){
    const source=correct?good:bad;
    const fields={target:target.id,revision:target.revision,milestone:"m1",evidence_kind:"calculation",finding:"Compare the stated configurations",
      method:"Replay the function",limits:"Collapsed representatives",next:"Check the general proof",evidence:"https://example.org/mission",
      locator:"First milestone",assistance:"Disposable regression exercise",attachment1_purpose:"calculation",attachment1_text:source,
      title:correct?"Correct program":"Different example"};
    if(correct){
      for(const text of ["# def "+shown.function+"(x): pass\nprint(1)",
        "def helper():\n    def "+shown.function+"(*args): pass\n",
        "def "+shown.function+"(): pass\n",
        "async def "+shown.function+"(*args): pass\n",
        "def "+shown.function+"(*args, required): pass\n"]){
        await assert.rejects(action(req,env,"preview",{...fields,attachment1_text:text},{}),
          e=>e.code==="calculation_entry_point_invalid" && e.field==="attachment1_text" && e.explanation.includes(shown.function+"("));
      }
      assert.equal(blobs.size,0);
      assert.equal(db.prepare("SELECT count(*) n FROM drafts").get().n,0);
      const optional="@my_decorator\ndef "+shown.function+"(value: float, /, *args, dpi=1): pass\n";
      await action(req,env,"preview",{...fields,attachment1_text:optional},{});
    }
    const preview=(await action(req,env,"preview",fields,{})).data;
    const received=(await action(req,env,"submit",{...fields,preview:preview.preview,attest:"yes"},{})).data;
    const draft=db.prepare("SELECT * FROM drafts WHERE id=?").get(received.id),proposal=JSON.parse(draft.proposal);
    assert.deepEqual(proposal.milestone.pack.body.calculation_interface,shown);
    assert.deepEqual(proposal.milestone.pack,preview.public_fields.milestone.pack);
    const spec=proposal.calculation_replay;
    assert.equal(spec.source_sha256,await sha(source));
    assert.equal(spec.driver_sha256,await sha(spec.driver));
    const stdout=run(spec.driver,source,spec.source_sha256);
    const msg={draft:draft.id,revision:draft.nonce,image:calculationImage,build:"00000000-0000-4000-8000-000000000001",result_sha256:"f".repeat(64),
      results:[{input_sha256:spec.source_sha256,ran:true,exit:0,stdout:"",stdout_sha256:await sha(""),stdout_bytes:0}],
      replay_result:{input_sha256:spec.driver_sha256,ran:true,exit:0,stdout,stdout_sha256:await sha(stdout),stdout_bytes:stdout.length}};
    await assert.rejects(receiveCalculation(env,{...msg,replay_result:null}),{status:409});
    await receiveCalculation(env,msg);
    if(correct)assert.equal((await requiredCalculation(env,draft,proposal)).receipt.calculation_replay.outcome,"matches");
    else{
      await assert.rejects(requiredCalculation(env,draft,proposal),{status:409,code:"calculation_output_mismatch"});
      assert.match((await technicalReturn(env,draft)).reason,/input replay failed: differs/);
    }
  }
  db.close();
});

test("a calculation milestone without a declared interface is not replayed",()=>{
  const plain={...synthetic,content:{...synthetic.content,mission:{milestones:[{...synthetic.content.mission.milestones[0],calculation_interface:undefined}]}}};
  assert.equal(calculationInterface(plain,plain.content.mission.milestones[0]),null);
});

test("the reference values given to the assistant pass the replay and a changed value fails it",async()=>{
  const declared=calculationInterface(circle,circle.content.mission.milestones[0]);
  const spec=await replaySpec(declared,[{purpose:"calculation",sha256:"a".repeat(64)}]);
  const row=async out=>({input_sha256:spec.driver_sha256,ran:true,exit:0,stdout:out,stdout_bytes:out.length,stdout_sha256:await sha(out)});
  const reference=JSON.stringify(declared.cases.map(c=>c.expected.map(Number)));
  assert.equal((await compareReplay(spec,await row(reference))).outcome,"matches");
  const off=JSON.stringify(declared.cases.map((c,i)=>c.expected.map(x=>Number(x)+(i?0:1e-6))));
  assert.equal((await compareReplay(spec,await row(off))).outcome,"differs");
});

test("a submission stored with the old circle replay cannot be accepted until it is revised",async()=>{
  const legacy={milestone:{id:"m1",evidence_kind:"calculation"},target:{id:circle.id,revision:circle.revision},
    artifacts:[{purpose:"calculation",sha256:"a".repeat(64)}],circle_replay:{version:1,source_sha256:"a".repeat(64),driver_sha256:"b".repeat(64)}};
  await assert.rejects(requiredCalculation({},{id:"d",nonce:"c".repeat(64)},legacy),
    e=>e.status===409 && e.code==="replay_superseded" && /Revise the submission/.test(e.message));
});

test("the assigned interface is hashed, isolated by evidence kind and independent of later declarations",async()=>{
  const {milestonePack}=await import("./milestone-pack.mjs");
  const {fixedTerms}=await import("./evidence-context.mjs");
  const calc=await milestonePack(circle,"m1","calculation");
  const arg=await milestonePack(circle,"m1","argument");
  assert.equal(arg.body.calculation_interface,undefined);
  const changed=structuredClone(circle);
  changed.content.mission.milestones[0].calculation_interface={...calc.body.calculation_interface,tolerance:"1e-4"};
  assert.notEqual(calc.sha256,(await milestonePack(changed,"m1","calculation")).sha256);
  const show=pack=>fixedTerms({milestone:{pack}});
  assert.match(show(calc),/Changed input/);
  assert.match(show(calc),/1e-9/);
  assert.doesNotMatch(show(arg),/solve\(|0\.35/);
  const legacy=structuredClone(calc);
  delete legacy.body.calculation_interface;
  assert.doesNotMatch(show(legacy),/solve\(|0\.35/);
});
