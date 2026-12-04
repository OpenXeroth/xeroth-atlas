import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {errorAssessment,errorReportPack,prepareErrorReport,refutationStatement} from "./error-report.mjs";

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
