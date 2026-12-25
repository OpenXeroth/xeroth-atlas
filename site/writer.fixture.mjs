// The writer on a local SQLite database, with private storage that takes a file in parts.
import {AtlasWriter} from "./native-store.mjs";

export function localStorage(){
  const held=new Map(),shown=b=>({size:b.length,body:new Response(b).body,arrayBuffer:async()=>b.slice().buffer});
  return {held,head:async k=>held.has(k)?{size:held.get(k).length}:null,get:async k=>held.has(k)?shown(held.get(k)):null,put:async(k,v)=>{held.set(k,new Uint8Array(await new Response(v).arrayBuffer()));},
    async createMultipartUpload(k){const parts=[];return {uploadPart:async(n,b)=>{parts[n-1]=b.slice();return {n};},abort:async()=>{},
      complete:async sent=>{if(sent.length!==parts.length || parts.slice(0,-1).some(p=>p.length!==parts[0].length || p.length<5*1024*1024))throw Error("invalid parts");held.set(k,Buffer.concat(parts));}};}};
}
export const localWriter=(db,bucket)=>Object.assign(new AtlasWriter(),{env:{STAGING:bucket},ctx:{blockConcurrencyWhile:work=>work(),storage:{
  sql:{exec(query,...args){const rows=db.prepare(query).all(...args).map(r=>({...r}));return {toArray:()=>rows,one:()=>rows[0]};}},
  transactionSync(work){db.exec("BEGIN");try{const out=work();db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}},
  async transaction(work){db.exec("BEGIN");try{const out=await work();db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}}}}});
