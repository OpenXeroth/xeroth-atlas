import {insist,sha} from "./record.mjs";
import {sourcePath} from "./proof-sources.mjs";

const origin="https://atlas.xeroth.ai";
const indexSha="0c02f9c0c99ce416a1dcfe769305dac69251fe6247f3b3d33a85d175ae328709";
const cache=new WeakMap();
const idPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export async function historicalSubmission(env,id){
  if(!idPattern.test(id))return null;
  const bucket=env.PUBLISHED_ARCHIVE || env.ARCHIVE;
  let index=cache.get(bucket);
  if(!index){
    const object=await bucket.get("imports/historical-proof-sources/"+indexSha);
    insist(object,"Historical submission register unavailable",503);
    const raw=await object.arrayBuffer();insist(await sha(raw)===indexSha,"Historical submission register differs",503);
    index=JSON.parse(new TextDecoder().decode(raw)).submissions;cache.set(bucket,index);
  }
  const row=index[id];if(!row)return null;
  const source=row.original_sha256 ? origin+sourcePath(row.theorem) : null;
  return {id,theorem:row.theorem,returned:row.returned,
    record:row.returned ? origin+"/proof-returns/"+row.theorem+"#submission-"+id : source,
    original_sha256:row.original_sha256||null,original:source?source+"/submissions/"+id+"/original.lean":null};
}

export async function requireHistoricalSubmission(env,id){
  const result=await historicalSubmission(env,id);
  insist(result,"Unknown historical Atlas submission",404);
  return result;
}
