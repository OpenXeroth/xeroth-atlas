import test from "node:test";
import assert from "node:assert/strict";
import {prepareReplication,replicationPack,replicationReview,acceptReplication} from "./independent-replication.mjs";

test("a replication fixes the source prediction, distinguishes contradictory data and checks independent retrieval",async()=>{
  let repeat=false;
  const env={DB:{prepare:q=>({bind:()=>({first:()=>q.includes("p.payload")?{id:"c".repeat(64),payload:JSON.stringify({uncertified_review:{result:{id:"original",revision:"r"}}})}:q.includes("SELECT d.owner")?{owner:"first"}:repeat?{exists:1}:null,run:()=>({})})})}};
  const original={id:"original",revision:"r",content:{measurement:{sha256:"a".repeat(64),dataset:"https://example.org/a",version:"v1",quantity:"time",unit:"s",regime:"fixed",prediction:"1",outcome:"inside_reported_interval"}}};
  const fields={mode:"investigation",target:{id:"original",revision:"r"},source:"https://example.org/report",method:"Independent estimate",locator:"section 2"};
  const form={replication_pack:(await replicationPack()).sha256,replication_own:"yes",replication_dataset:"https://example.org/b",replication_version:"v2",replication_data_sha256:"b".repeat(64),replication_origin:"second experiment",replication_contribution:"measured once more",replication_independence:"separate apparatus and team",replication_low:"1.01",replication_high:"1.04",replication_uncertainty:"95% interval"};
  await assert.rejects(prepareReplication(env,form,fields,original,{id:"first"}),{status:409});
  await assert.rejects(prepareReplication(env,{...form,replication_dataset:original.content.measurement.dataset,replication_version:"v1"},fields,original,{id:"second"}),{status:409});
  const result=await prepareReplication(env,form,fields,original,{id:"second"});
  assert.equal(result.comparison,"changed_disposition");
  assert.deepEqual([result.original_publication,result.original_contribution],["c".repeat(64),undefined],"no certificate is needed");
  const assessment={replication_sha256:result.sha256,replication_verified_low:"1.010",replication_verified_high:"1.040",replication_observed_sha256:result.data_sha256,replication_provenance:"different acquisition",replication_recomputation:"recalculated both bounds",replication_independence_check:"independent",verdict:"accept"};
  assert.throws(()=>replicationReview(result,{...assessment,replication_observed_sha256:"0".repeat(64)}),{status:409});
  assert.throws(()=>replicationReview(result,{...assessment,replication_verified_high:"1.05"}),{status:409});
  assert.throws(()=>replicationReview(result,{...assessment,replication_independence_check:"uncertain"}),{status:409});
  const reports=Array.from({length:2},()=>({verdict:"accept",replication_test:replicationReview(result,assessment)}));
  const round={};await acceptReplication(env,result,round,reports,["1".repeat(64),"2".repeat(64)]);
  assert.equal(round.replication_reviews.length,2);
  repeat=true;await assert.rejects(acceptReplication(env,result,{},reports,["1".repeat(64),"2".repeat(64)]),{status:409});
});
