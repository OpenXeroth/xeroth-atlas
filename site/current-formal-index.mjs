import { requireGoogleJob } from "./google-job.mjs";
import { immutable } from "./publication.mjs";
import { hex, insist, sha } from "./record.mjs";

const prefix = "imports/formalpedia/current-index/";
const cache = new Map();
const manifestKey = snap => prefix + "manifests/" + snap;
const partKey = h => prefix + "parts/" + h;

export async function receiveFormalIndex(req,env,path) {
  await requireGoogleJob(req,env.FORMAL_INDEX_GOOGLE_SUB,env.NATIVE_ORIGIN + "/internal/formal-index/");
  insist(req.method === "POST","Use POST",405);
  const [type,id,...extra] = path.split("/");
  insist(!extra.length && ((type === "parts" && hex(id)) || (type === "manifests" && /^[0-9a-f]{40}$/.test(id))),"Unknown index resource",404);
  insist(Number(req.headers.get("content-length")) <= 12*1024*1024, "Index upload too large",413);
  const bytes = await req.arrayBuffer();
  insist(bytes.byteLength <= 12*1024*1024,"Index upload too large",413);
  if (type === "parts") {
    insist(await sha(bytes) === id,"Index part digest differs",409);
    await immutable(env.ARCHIVE,partKey(id),bytes);
  } else {
    const m=JSON.parse(new TextDecoder().decode(bytes));
    insist(m.snapshot===id && Array.isArray(m.parts) && m.parts.length>0 && m.parts.every(hex) &&
      m.environments.reduce((sum,e)=>sum+e.theorems+e.definitions,0)===m.total &&
      Array.isArray(m.blocks) && m.blocks.length>0,"Invalid index manifest");
    for(const h of m.parts) insist(await env.ARCHIVE.head(partKey(h)),"Index part unavailable",409);
    await immutable(env.ARCHIVE,manifestKey(id),bytes);
  }
  return Response.json({stored:true});
}

// Keep one complete predecessor while a newly observed upstream export is indexing.
export async function previousSearchableExport(archive, previous) {
  if (!previous) return null;
  if (await archive.head(manifestKey(previous.snapshot))) {
    const {snapshot,generated_at,environments}=previous;
    return {snapshot,generated_at,environments};
  }
  return previous.previous_indexed || null;
}

export async function searchableExport(env, observed, allowPrevious=false) {
  insist(observed,"No observed export",503);
  const previous=observed.previous_indexed;
  const archive=env.PUBLISHED_ARCHIVE || env.ARCHIVE;
  if (previous && previous.snapshot!==observed.snapshot && !await archive.head(manifestKey(observed.snapshot))) {
    insist(allowPrevious,"The newest observed catalogue is still indexing.",503);
    return {generation:previous,latest_observed:observed.snapshot,index_current:false};
  }
  return {generation:observed,latest_observed:observed.snapshot,index_current:true};
}

function compare(a,b) {
  const left=a[Symbol.iterator](),right=b[Symbol.iterator]();
  for (;;) {
    const x=left.next(),y=right.next();
    if (x.done || y.done) return x.done ? (y.done ? 0 : -1) : 1;
    const diff=x.value.codePointAt(0)-y.value.codePointAt(0);
    if(diff) return diff;
  }
}

export async function formalNames(env,snapshot,name,exact=false,limit=30) {
  insist(typeof name==="string" && name.length>0 && name.length<=300,"Supply a Lean name or prefix",400);
  const archive = env.PUBLISHED_ARCHIVE || env.ARCHIVE;
  let m=cache.get(snapshot);
  if (!m) {
    const obj=await archive.get(manifestKey(snapshot));
    insist(obj,"Atlas is indexing the observed export. Try this search again when the index is available.",503);
    m=await obj.json();
    insist(m.snapshot===snapshot,"Index snapshot mismatch",503);
    if(cache.size>=2) cache.clear();
    cache.set(snapshot,m);
  }
  let lo=0,hi=m.blocks.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(compare(m.blocks[mid][1],name)<0) lo=mid+1; else hi=mid;
  }
  const rows=[];
  for(let i=lo;i<m.blocks.length;i++){
    const [first,,part,offset,length,hash]=m.blocks[i];
    if(compare(first,name)>0 && (exact || !first.startsWith(name)))break;
    const obj=await archive.get(partKey(m.parts[part]),{range:{offset,length}});
    insist(obj,"Index part unavailable",503);
    const bytes=await obj.arrayBuffer();
    insist(bytes.byteLength===length && await sha(bytes)===hash,"Index block differs",503);
    const text=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    for(const line of text.split("\n")){
      const r=JSON.parse(line);
      if(exact ? r[0]===name : r[0].startsWith(name)) {
        rows.push(r);
        if(rows.length===limit)return rows;
      }
    }
  }
  return rows;
}

// A theorem name can occur in several environments. Both the UUID and full
// Mathlib revision must agree with the archived record.
export async function catalogueReturn(env, generation, record) {
  const environment = generation?.environments.find(e => e.mathlib_rev === record.environment);
  if (!environment) return { snapshot:generation?.snapshot || null, matched:false };
  const rows = await formalNames(env,generation.snapshot,record.theorem,true);
  const target = rows.find(r => r[1]===environment.dir && r[2]===record.id);
  return target ? {
    snapshot:generation.snapshot, generated_at:generation.generated_at, matched:true,
    status:target[3], statement_path:target[4],
    submissions:target[5].map(([id,original_sha256,exported_sha256,path,status,proof_type,author]) =>
      ({id,original_sha256,exported_sha256,path,status,proof_type,author})),
  } : {snapshot:generation.snapshot,matched:false};
}
