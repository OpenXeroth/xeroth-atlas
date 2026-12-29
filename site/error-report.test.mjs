import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {acceptedReport,errorAssessment,errorReportPack,prepareErrorReport,refutationStatement} from "./error-report.mjs";
import {inPaper} from "./record.mjs";

test("Only distinct independently refuted reports close the right to report",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE publications(id TEXT PRIMARY KEY);
    CREATE TABLE drafts(id TEXT,owner TEXT,nonce TEXT,status TEXT);
    CREATE TABLE referee_assignments(draft TEXT,revision TEXT,commitment TEXT,body TEXT);
    CREATE TABLE senior_reviews(draft TEXT,revision TEXT,commitment TEXT,body TEXT)`);
  const env={DB:{prepare:query=>({bind:(...args)=>({
    run:()=>db.prepare(query).run(...args),first:()=>db.prepare(query).get(...args)
  })})}};
  const target={content:{body:"α: two triangles have six sides."}};
  const f={target:"t",error_kind:"reasoned_argument",error_field:"body",error_quote:"six sides",error_pack:(await errorReportPack()).sha256,
    error_argument:"Check which sides are shared.",error_statement:"The count applies even when shared sides count once."};
  const fields={target:{id:"t",revision:"1".repeat(64)},mode:"investigation"};
  const prepare=(form=f,owner="author")=>prepareErrorReport(env,form,target,fields,owner);
  const report=await prepare();
  assert.equal(report.offset,Buffer.byteLength("α: two triangles have "));
  await assert.rejects(prepare({...f,error_quote:"five sides"}));
  await assert.rejects(prepare({...f,error_kind:"numerical_recheck"}));
  const opinion={error_sha256:report.sha256,verdict:"reject",error_outcome:"unresolved",error_check:"Count edges.",error_alternative:"Check shared-edge convention.",error_prior:"Looked at earlier revisions."};
  assert.equal(errorAssessment(report,opinion).outcome,"unresolved");
  assert.throws(()=>errorAssessment(report,{...opinion,error_outcome:"confirmed"}));
  const count=()=>db.prepare("SELECT COUNT(*) AS n FROM refuted_error_reports").get().n;
  function close(id,spec,verdicts,senior) {
    db.prepare("INSERT INTO drafts VALUES(?, 'author','r','closed')").run(id);
    function insert(table,outcome){
      const body={verdict:outcome==="confirmed"?"accept":"reject",error_test:{sha256:spec.sha256,outcome}};
      db.prepare(`INSERT INTO ${table} VALUES(?,'r','sealed',?)`).run(id,JSON.stringify(body));
    }
    verdicts.forEach(outcome=>insert("referee_assignments",outcome));
    if(senior)insert("senior_reviews",senior);
    refutationStatement(env,{id,nonce:"r"},spec).run();
  }
  close("withdrawn-without-reviews",report,[]);
  close("uncertain",report,["refuted","unresolved"]);
  close("split-inconclusive",report,["confirmed","unresolved"],"refuted");
  assert.equal(count(),0);
  close("one",report,["refuted","refuted"]);
  close("duplicate",report,["refuted","refuted"]);
  assert.equal(count(),1);
  const other=await prepare({...f,error_statement:"Every interior edge is counted twice in the stated sum."});
  close("two",other,["confirmed","refuted"],"refuted");
  assert.equal(count(),2);
  await assert.rejects(prepare(),/Further error reports/);
  await prepare(f,"another author");
});

test("A report on a claim of a paper says who is wrong, what follows and which report it corrects",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE publications(id TEXT PRIMARY KEY,seq INTEGER,archived INTEGER);CREATE TABLE revisions(id TEXT,revision TEXT,kind TEXT,seq INTEGER,body TEXT,status TEXT);CREATE TABLE relations(id TEXT,revision TEXT,type TEXT,target TEXT,consumed TEXT,role TEXT)");
  const found=[{id:"M-0123456789",kind:"error",paper:"2611.16182v1"},{id:"M-1111111111",kind:"error",paper:"2611.16182v1",withdrawal:"Atlas was wrong."},{id:"M-2222222222",kind:"error",paper:"2502.10546v1"}];
  const text=o=>({text:async()=>JSON.stringify(o),json:async()=>o}),empty=async()=>null;
  const env={DB:{prepare:query=>({bind:(...args)=>({run:()=>db.prepare(query).run(...args),first:()=>db.prepare(query).get(...args),all:async()=>({results:db.prepare(query).all(...args)})})})},
    PUBLIC:{get:empty},STAGING:{get:async()=>text({ledger:found})}};
  const record=locator=>({content:{body:"The bound holds for every n.",provenance:{tool_version:"aether-corpus/1",origin:"migrated_aether",locator}}});
  const claim=record("aether2/records/2611.16182/claims/c004.txt");
  assert.deepEqual([inPaper(claim.content),inPaper(record("2611.16182/errors/M-0123456789").content),inPaper(record("2611.16182/claims/c101").content).key],
    [{paper:"2611.16182",key:"claims/c004"},{paper:"2611.16182",key:"errors/M-0123456789"},"claims/c101"]);
  assert.equal(inPaper({provenance:{origin:"native_atlas",tool_version:"other",locator:"2611.16182/claims/c004"}}),null,"only Atlas's register");
  const form={target:"t",error_kind:"reasoned_argument",error_field:"body",error_quote:"every n",error_pack:(await errorReportPack()).sha256,error_argument:"Put n=1.",error_statement:"It holds for n=1."};
  const send=async(more,target=claim)=>prepareErrorReport(env,{...form,...more},target,{target:{id:"t",revision:"1".repeat(64)},mode:"investigation"},"author");
  const kept=async(more,target)=>{const {about,effect,replaces}=await send(more,target);return {about,effect,replaces};};
  await assert.rejects(send({}),/whether the paper is wrong/);
  await assert.rejects(send({error_about:"paper"}),/what the error does/);
  await assert.rejects(send({error_about:"atlas",error_effect:"fails"}),/Leave both fields empty/);
  assert.deepEqual(await kept({error_about:"atlas"}),{about:"atlas",effect:undefined,replaces:undefined});
  assert.deepEqual(await kept({error_about:"paper",error_effect:"condition",error_replaces:" M-0123456789 "}),{about:"paper",effect:"condition",replaces:"M-0123456789"});
  for(const id of ["M-1111111111","M-2222222222","M-3333333333"])await assert.rejects(send({error_about:"paper",error_effect:"slip",error_replaces:id}),/now reports in this paper/);
  db.prepare("INSERT INTO publications VALUES('p',1,1)").run();db.prepare("INSERT INTO revisions VALUES('r','1234567890','investigation',1,?,'{}')").run(JSON.stringify({content:{error_report:{replaces:"M-0123456789"}}}));
  await assert.rejects(send({error_about:"paper",error_effect:"slip",error_replaces:"M-0123456789"}),/corrects this one already/);
  // Reviewers found the newer report wrong later, so the first one stands again and can be corrected again.
  found.push({id:"J-1234567890",kind:"error",paper:"2611.16182v1",withdrawal:"It was wrong."});
  env.STAGING={get:async()=>text({ledger:found})}; // the list is kept for a minute
  assert.equal((await kept({error_about:"paper",error_effect:"slip",error_replaces:"M-0123456789"})).replaces,"M-0123456789");
  assert.deepEqual(await kept({},record("2611.16182/errors/M-0123456789")),{about:"atlas",effect:undefined,replaces:undefined});
  assert.match(acceptedReport({about:"paper",effect:"slip",replaces:"M-0123456789"}),/contains a slip\. It takes the place of M-0123456789/);
  assert.equal(acceptedReport({}),null);
});
