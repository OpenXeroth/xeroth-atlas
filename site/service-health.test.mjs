import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {interval,jobProblems,serviceHealth} from "./service-health.mjs";

const now=Date.parse("2026-12-24T20:00:00Z"),hour=3600e3;
const run=(ago,failed=false)=>({name:"r"+ago,started:new Date(now-ago*hour).toISOString(),completed:new Date(now-ago*hour+600e3).toISOString(),failed});

test("a schedule says how late a job can be",()=>{
  assert.deepEqual(["40 5 * * *","*/10 * * * *","0 */4 * * *","37 1,7,13,19 * * *","0 6 * * 1",null].map(interval),[24*hour,hour,4*hour,6*hour,168*hour,null]);
});

test("a job that fails at night, or never starts, is reported with the time it last worked",()=>{
  const jobs=[{name:"atlas-public-recovery",schedule:"40 5 * * *",executions:[run(14,true),run(38,true),run(62),run(86)]},
    {name:"atlas-corpus",schedule:"0 */4 * * *",executions:[run(3),run(7,true)]},
    {name:"atlas-private-backup",schedule:"0 * * * *",executions:[run(9)]},
    {name:"atlas-milestones",schedule:"*/10 * * * *",executions:[{name:"now",started:"2026-12-24T19:59:00Z",completed:null,failed:false},run(1)]},
    {name:"atlas-merlin",schedule:"0 6 * * *",paused:true,executions:[]},{name:"atlas-ofac-copy",executions:[run(900,true)]}];
  assert.deepEqual(jobProblems(jobs,now),[
    {what:"atlas-public-recovery",since:"2026-12-23T06:10:00.000Z",detail:"The last 2 runs failed. It last finished on 2026-12-22 06:10 UTC."},
    {what:"atlas-private-backup",since:"2026-12-24T11:10:00.000Z",detail:"It has not finished when it should. It last finished on 2026-12-24 11:10 UTC."}]);
});

test("the public answer has counts and job names, and no private text",async()=>{
  const db=new DatabaseSync(":memory:");
  const files=new Map([["admin/feed/runs.json",{uploaded:new Date(now-hour),text:async()=>JSON.stringify({jobs:[{name:"atlas-corpus",schedule:"0 */4 * * *",env:{SECRET:"private"},executions:[run(2)]}]})}]]);
  const env={STAGING:{get:async k=>files.get(k)||null},DB:{prepare:q=>({bind:(...a)=>({first:()=>db.prepare(q).get(...a),all:()=>({results:db.prepare(q).all(...a)})})})}};
  assert.deepEqual(await serviceHealth(env,now),{ok:true,checked_at:"2026-12-24T20:00:00.000Z",jobs_collected_at:"2026-12-24T19:00:00.000Z",paused:[],problems:[]});
  // An agent at its limit runs on time and does nothing. One that is switched off on purpose is named and is no fault.
  files.set("admin/feed/spend.json",{text:async()=>JSON.stringify({agents:{"atlas-merlin":{spent:25.01,limit:25},"atlas-mission-advice":{spent:3,limit:25},"atlas-author-mail":{spent:5,limit:5}}})});
  const runs=files.get("admin/feed/runs.json");
  files.set("admin/feed/runs.json",{...runs,text:async()=>JSON.stringify({jobs:[...JSON.parse(await runs.text()).jobs,{name:"atlas-author-mail",schedule:"30 9 * * *",paused:true}]})});
  const stopped=await serviceHealth(env,now);
  assert.deepEqual([stopped.ok,stopped.paused,stopped.problems],[false,["atlas-author-mail"],[{what:"atlas-merlin",since:null,detail:"It has reached its spending limit and starts no new work until the limit is raised."}]]);
  assert.doesNotMatch(JSON.stringify(stopped),/25/);
  files.delete("admin/feed/spend.json");
  db.exec(`CREATE TABLE pending_science_decisions(draft,revision,verdict,attempts,problem);INSERT INTO pending_science_decisions VALUES('d','r','accept',7,'private reason'),('e','r','accept',2,NULL);
    CREATE TABLE publications(seq,archived);CREATE TABLE revisions(seq,body);INSERT INTO publications VALUES(1,0),(2,0),(3,1);
    INSERT INTO revisions VALUES(1,'{"content":{"created_at":"2026-12-24T10:00:00Z"}}'),(2,'{"content":{"created_at":"2026-12-24T19:55:00Z"}}'),(3,'{"content":{"created_at":"2026-12-20T10:00:00Z"}}')`);
  files.set("admin/feed/runs.json",{uploaded:new Date(now-9*hour),text:async()=>JSON.stringify({jobs:[]})});
  const seen=await serviceHealth(env,now);
  assert.deepEqual(seen.problems.map(p=>p.detail),["Results from the scheduled jobs have not been collected for more than four hours.",
    "1 publication has waited more than two hours to be archived.","1 settled review could not be published after six attempts."]);
  assert.doesNotMatch(JSON.stringify(seen),/private|SECRET/);
  files.clear();
  assert.match((await serviceHealth(env,now)).problems[0].detail,/No results have been collected/);
  db.close();
});

test("a paper that its authors changed is listed once with every finding that judges it",async()=>{
  const n={paper:"2504.10143",version:9,date:"2026-10-25",comment:"private to the page",judged:8};
  const ledger={ledger:[],changed:{"M-b":[n],"M-a":[n,{...n,paper:"2606.27014",version:3,date:"2026-12-20"},{paper:"2504.10143",correction:"10.1/y",kind:"retraction",title:"Retracted"}]}};
  const env={STAGING:{get:async k=>k.endsWith("merlin/current.json")?{text:async()=>JSON.stringify(ledger)}:{uploaded:new Date(now-hour),text:async()=>'{"jobs":[]}'}},
    DB:{prepare:()=>({bind:()=>({first:()=>({n:0}),all:()=>({results:[]})})})}};
  const seen=await serviceHealth(env,now);
  assert.equal(seen.ok,false);
  assert.deepEqual(seen.problems,[{what:"paper 2504.10143",since:"2026-10-25",detail:"Version 9 is newer than the one Atlas judged. 2 findings have not been compared with it: M-a, M-b."},
    {what:"paper 2606.27014",since:"2026-12-20",detail:"Version 3 is newer than the one Atlas judged. 1 finding has not been compared with it: M-a."},
    {what:"paper 2504.10143",since:null,detail:"The publisher has registered a retraction, 10.1/y. 1 finding has not been compared with it: M-a."}]);
  ledger.changed={};
  assert.equal((await serviceHealth(env,now)).ok,true);
  // When arXiv stops answering, the list above stays as it was, and that is said.
  const day=24*hour,ago=d=>new Date(now-d*day).toISOString();
  ledger.papers={a:{arxiv_at:ago(1)},b:{arxiv_at:ago(4)},c:{arxiv_at:ago(5)},"doi-10.1/x":{doi:"10.1/x"}};
  assert.deepEqual((await serviceHealth(env,now)).problems,[{what:"arXiv look-ups",since:ago(5),detail:"arXiv has not answered for 2 papers that Atlas judges for more than three days."}]);
});

test("work in a subject without a referee is listed, and an author's own label is not repeated",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE drafts(id,status,proposal,nonce);CREATE TABLE referee_assignments(draft,revision,reviewer);INSERT INTO referee_assignments VALUES('drawn','n','a'),('x','n','gone');CREATE TABLE reviewer_fields(reviewer,field,mode);CREATE TABLE desk_accounts(id,disabled);INSERT INTO desk_accounts VALUES('a',0),('gone',1);CREATE TABLE revisions(id,revision,body);INSERT INTO reviewer_fields VALUES('a','Statistics','human'),('gone','Mathematics','human')");
  const add=(field,status="received",more={})=>db.prepare("INSERT INTO drafts VALUES('x',?,?,'n')").run(status,JSON.stringify({field,target:{id:"new"},...more}));
  for(const f of ["Statistics: betting","Mathematics","Mathematics: graphs","My private idea"])add(f);
  const clock={target:{id:"urn:xeroth-atlas:source:4a2dd91a-e03e-5870-05c8-3b978a6789b9"}};
  add("Statistics","received",clock);add("Source references","received",clock);
  db.exec("INSERT INTO drafts VALUES('drawn','received','{}','n')");
  add("Physics","accepted");
  add("Physics","received",{milestone:{evidence_kind:"lean_proof",pack:{body:{fixed_theorem:{}}}}});
  const statement=(q,args=[])=>({bind:(...a)=>statement(q,a),first:async()=>db.prepare(q).get(...args)||null,all:async()=>({results:db.prepare(q).all(...args)})});
  const env={STAGING:{get:async k=>k.endsWith("runs.json")?{uploaded:new Date(now),text:async()=>'{"jobs":[]}'}:null},DB:{prepare:q=>statement(q)}};
  assert.deepEqual((await serviceHealth(env,now)).problems.map(p=>p.detail),["2 submissions wait for a referee in Mathematics. Nobody is appointed there.","1 submission waits for a referee in Physics. Nobody is appointed there.",
    "1 submission waits under a subject that is not on Atlas's list. Nobody is appointed there."]);
});
