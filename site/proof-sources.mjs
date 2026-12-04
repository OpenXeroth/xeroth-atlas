import { insist, sha } from "./record.mjs";

export const sourceSnapshot="56ae7c9cef469beee29d6cfc67eb46dde2f185e6";
const manifestHash="604016fcb92f1fdbec3961bdbefa57ace628a6c4a868231048f61c6376d3d426";
const base="imports/historical-proof-sources/";
const cache=new WeakMap();

async function manifest(archive) {
  if(cache.has(archive)) return cache.get(archive);
  const obj=await archive.get(base+manifestHash);
  insist(obj,"Archived proof index unavailable",503);
  const bytes=await obj.arrayBuffer();
  insist(await sha(bytes)===manifestHash,"Archived proof index differs",503);
  const data=JSON.parse(new TextDecoder().decode(bytes));
  insist(data.snapshot===sourceSnapshot,"Archived proof snapshot differs",503);
  cache.set(archive,data);
  return data;
}
export function sourcePath(target) {
  return "/api/v1/proof-sources/"+sourceSnapshot+"/"+target;
}
export async function sourceAvailable(env,id) {
  return Object.hasOwn((await manifest(env.PUBLISHED_ARCHIVE || env.ARCHIVE)).targets,id);
}
export async function proofSource(env,snapshot,id,kind,submission,variant) {
  insist(snapshot===sourceSnapshot,"Unknown historical proof snapshot",404);
  const archive=env.PUBLISHED_ARCHIVE || env.ARCHIVE;
  const m=await manifest(archive);
  const entry=m.targets[id];
  insist(entry,"No proof files in this licensed historical export",404);
  const [part,offset,length,hash]=entry;
  const obj=await archive.get(base+m.parts[part],{range:{offset,length}});
  insist(obj,"Archived proof bytes unavailable",503);
  const bytes=await obj.arrayBuffer();
  insist(bytes.byteLength===length && await sha(bytes)===hash,"Archived proof bytes differ",503);
  const bundle=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  insist(bundle.id===id && bundle.snapshot===snapshot,"Archived proof identity differs",503);
  const path=sourcePath(id);
  const licence="https://archive.atlas.xeroth.ai/"+base+sourceSnapshot+"/LICENSE";
  const headers={"cache-control":"public, max-age=31536000, immutable","x-content-type-options":"nosniff",link:'<'+licence+'>; rel="license"'};
  if(!kind) return Response.json({id,theorem:bundle.theorem,snapshot,environment:bundle.environment,license:bundle.license,
    license_url:licence,statement:path+"/statement.lean",statement_source:bundle.source+bundle.statement_path,
    submissions:bundle.submissions.map(s=>({id:s.id,author:s.author,status:s.status,proof_type:s.proof_type,
      original_sha256:s.original_sha256,exported_body_sha256:s.exported_body_sha256,source:bundle.source+s.path,
      original:path+"/submissions/"+s.id+"/original.lean",exported:path+"/submissions/"+s.id+"/exported.lean"}))},{headers});
  let content;
  if(kind==="statement.lean") content=bundle.statement;
  else {
    const sol=bundle.submissions.find(s=>s.id===submission);
    insist(sol,"Unknown submission for this theorem",404);
    content=variant==="original.lean"?sol.original:sol.exported;
    if(variant==="original.lean") insist(await sha(content)===sol.original_sha256,"Original submission digest differs",503);
  }
  return new Response(content,{headers:{...headers,"content-type":"text/plain; charset=utf-8",etag:'"'+await sha(content)+'"'}});
}
