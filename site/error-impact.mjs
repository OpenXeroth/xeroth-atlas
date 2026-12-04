import errorViews from "./.generated/error-impacts.json" with {type:"json"};
import {all,hex,insist,sql} from "./record.mjs";

export async function confirmedErrorImpacts(env,id,revision,checkpoint,after=null){
  insist(typeof id==="string" && id.length>0 && id.length<=8000 && hex(revision),"Supply the exact record and revision");
  insist(after===null || hex(after),"Invalid error report cursor");
  const read=()=>all(env,`SELECT i.source_id,i.source_revision,i.report_id,i.report_revision,
      e.title AS report_title,json_extract(e.body,'$.content.error_report.field') AS field,
      json_extract(e.body,'$.content.error_report.quote') AS affected_passage
    FROM confirmed_error_impacts i JOIN revisions e ON e.id=i.report_id AND e.revision=i.report_revision
    JOIN revisions consumer ON consumer.id=i.id AND consumer.revision=i.revision
    WHERE i.id=? AND i.revision=? AND i.report_seq<=? AND consumer.seq<=? AND i.report_revision>?
    ORDER BY i.report_revision LIMIT 21`,id,revision,checkpoint,checkpoint,after||"");
  let rows;
  try { rows=await read(); }
  catch(error){
    if(!/no such (?:table|view): (?:main\.)?confirmed_error_impacts/i.test(error.message))throw error;
    // The edge and its named Durable Object can serve different code during a rollout.
    // Install through the writer's existing transaction RPC, then repeat the original read.
    await env.DB.batch(errorViews.map(statement=>sql(env,statement)));
    rows=await read();
  }
  const results=rows.slice(0,20);
  return {results,next:rows.length>20?results.at(-1).report_revision:null,checkpoint};
}
