import {all,first,insist} from "./record.mjs";
import {versionedPaper} from "./source-authority.mjs";

const stores = {
  claim:{table:"recorded_source_claims",property:"source_claim"},
  gap:{table:"recorded_reading_gaps",property:"reading_gap"}
};

export async function listPaperReadings(env,params,kind){
  const {table,property}=stores[kind];
  const paper=params.get("paper"),before=params.get("before");
  insist(paper && paper.length<=64 && versionedPaper.test(paper),"Supply an exact arXiv paper version",422);
  insist(before===null || /^[1-9][0-9]{0,13}$/.test(before),"Invalid publication cursor",422);
  const present=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table);
  const rows=present ? await all(env,`SELECT r.id,r.revision,p.seq,json_extract(r.body,'$.content.${property}') AS reading
    FROM ${table} t JOIN publications p ON p.id=t.publication JOIN revisions r ON r.seq=p.seq AND r.kind='investigation'
    WHERE p.archived=1 AND t.paper=? AND json_extract(r.body,'$.content.${property}.paper')=t.paper AND p.seq<?
    ORDER BY p.seq DESC LIMIT 41`,paper,before ? Number(before) : Number.MAX_SAFE_INTEGER) : [];
  const results=rows.slice(0,40).map(({id,revision,seq,reading})=>({id,revision,seq,[kind]:JSON.parse(reading)}));
  return {paper,results,next_before:rows.length>40 ? results.at(-1).seq : null};
}
