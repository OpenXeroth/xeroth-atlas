import {parseTar} from "@remix-run/tar-parser";
import {sha256} from "@noble/hashes/sha2.js";
import {bytesToHex} from "@noble/hashes/utils.js";
import {Failure, fields, insist, sha, sql} from "./record.mjs";
import {attestSource, sourceMember, versionedPaper} from "./source-authority.mjs";
import {locatePassage, passageChunks} from "./assets/source-checks/passage.mjs";
import registry from "../schemas/source-passages.json" with {type:"json"};

async function bounded(stream, limit) {
  const chunks=[];let length=0;
  const reader=stream.getReader();
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>limit){await reader.cancel();insist(false,"Publisher download exceeds the supported size",413);}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
async function manuscript(stream, selected) {
  // Peek at the header and reuse the same stream for tar parsing or single-file input.
  const reader=stream.getReader(),prefix=[];
  let headSize=0;
  while(headSize<512) {
    const next=await reader.read();
    if(next.done)break;
    prefix.push(next.value);headSize+=next.value.length;
  }
  const start=new TextDecoder().decode((await new Blob(prefix).slice(0,512).arrayBuffer()));
  const replay=new ReadableStream({
    async pull(controller) {
      if(prefix.length){controller.enqueue(prefix.shift());return;}
      const item=await reader.read();
      if(item.done)controller.close();else controller.enqueue(item.value);
    },
    cancel(reason){return reader.cancel(reason);}
  });
  if(!start.includes("\u0000") && !start.startsWith("%PDF")) {
    const raw=await bounded(replay,2_000_000);
    const text=new TextDecoder().decode(raw);
    insist(!text.includes("\u0000") && /^\s*\\document(?:class|style)\s*[\[{]/m.test(text),"Expected an original LaTeX document");
    insist(!selected || selected==="@source.tex","The publisher supplied an unnamed LaTeX document. Leave the filename empty.");
    return {name:"@source.tex",data:raw};
  }
  insist(!start.startsWith("%PDF"),"The publisher supplies PDF only for this version");
  const names=[];let data;
  await parseTar(replay,{maxEntries:10000,maxTotalSize:32_000_000,maxEntrySize:32_000_000},async entry=>{
    const name=entry.name.replace(/^\.\//,"");
    if(entry.header.type!=="file" || !sourceMember(name))return;
    names.push(name);
    if(selected ? name===selected : names.length===1) {
      insist(!data,"The source archive repeats the selected name");
      insist(entry.size>0 && entry.size<=2_000_000,"Selected TeX file exceeds the supported size",413);
      data=await entry.bytes();
    }
  });
  if(!selected && names.length>1)insist(false,"Choose an original TeX member: "+names.slice(0,40).join(", "));
  insist(data,"No matching original TeX file in this archive");
  return {name:selected||names[0],data};
}
// Keep one packed allocation per level of the same 16-byte Merkle tree used by the browser.
function tree(data) {
  const levels=[];let count=Math.ceil(data.length/16),nodes=new Uint8Array(count*32);
  for(let i=0;i<count;i++)nodes.set(sha256.create().update(Uint8Array.of(0)).update(data.subarray(i*16,i*16+16)).digest(),i*32);
  while(true) {
    const flat=nodes,n=count;
    levels.push({length:n,at:i=>flat.subarray(i*32,i*32+32)});
    if(n===1)return levels;
    count=Math.ceil(n/2);nodes=new Uint8Array(count*32);
    for(let i=0;i<count;i++) {
      const left=flat.subarray(64*i,64*i+32),right=2*i+1<n?flat.subarray(64*i+32,64*i+64):left;
      nodes.set(sha256.create().update(Uint8Array.of(1)).update(left).update(right).digest(),32*i);
    }
  }
}
export async function pinArchive(env,paper,archive) {
  const key="source-admission/versions/"+paper+".sha256";
  const old=await env.STAGING.get(key);
  const changed="Publisher archive has changed at this version";
  if(old)insist(await old.text()===archive,changed,409);
  const [,,selected]=await env.DB.batch([
    sql(env,"CREATE TABLE IF NOT EXISTS publisher_source_versions(paper TEXT PRIMARY KEY,archive_sha256 TEXT NOT NULL)"),
    sql(env,"INSERT INTO publisher_source_versions(paper,archive_sha256) VALUES(?,?) ON CONFLICT(paper) DO NOTHING",paper,archive),
    sql(env,"SELECT archive_sha256 FROM publisher_source_versions WHERE paper=?",paper),
  ]);
  insist(selected.results[0]?.archive_sha256===archive,changed,409);
  // Keep old installations interoperable while they roll forward or roll back.
  if(!old && !await env.STAGING.put(key,archive,{onlyIf:{etagDoesNotMatch:"*"}})){
    insist(await (await env.STAGING.get(key))?.text()===archive,changed,409);
  }
}

export async function fetchPassage(env,input,fetcher=fetch) {
  const {paper,quote}=input,selected=input.file||"";
  insist(typeof paper==="string" && paper.length<=64 && versionedPaper.test(paper),"Supply the arXiv identifier including its version");
  insist(!selected || sourceMember(selected),"Choose a relative TeX filename");
  insist(typeof quote==="string" && quote.trim() && new TextEncoder().encode(quote).length<=160,"Quote between 1 and 160 UTF-8 bytes");
  const offset=input.offset==="" || input.offset==null ? null : Number(input.offset);
  insist(offset===null || Number.isSafeInteger(offset) && offset>=0,"Invalid byte offset");
  const source="https://arxiv.org/src/"+paper;
  const response=await fetcher(source,{redirect:"manual",signal:AbortSignal.timeout(45000),headers:{"User-Agent":"Xeroth Atlas source correspondence (atlas.xeroth.ai)"}});
  insist(response.ok && response.body,"Publisher could not provide this paper version (HTTP "+response.status+")",response.status===404?404:502);
  const packed=await bounded(response.body,16_000_000),archive=await sha(packed);
  const inputStream=new Blob([packed]).stream();
  let expanded=0;
  const unpacked=(packed[0]===31 && packed[1]===139 ? inputStream.pipeThrough(new DecompressionStream("gzip")) : inputStream)
    .pipeThrough(new TransformStream({transform(chunk,controller){
      expanded+=chunk.length;insist(expanded<=32_000_000,"Expanded publisher archive exceeds the supported size",413);
      controller.enqueue(chunk);
    }}));
  let member;
  try {
    member=await manuscript(unpacked,selected);
  } catch (error) {
    if(error instanceof Failure)throw error;
    throw new Failure(422,"The publisher download could not be read as a supported TeX archive");
  }
  const {name,data}=member;
  const file=await sha(data);
  let at;
  try {at=locatePassage(data,quote,offset);} catch(e){insist(false,e.message);}
  const levels=tree(data),root=bytesToHex(levels.at(-1).at(0));
  const known=Object.values(registry).find(x=>x.paper===paper);
  insist(!known || known.archive_sha256===archive,"Publisher bytes differ from the registered version",409);
  await pinArchive(env,paper,archive);
  const meta={paper,file:name,source,archive_sha256:archive,size:data.length,root};
  const attestation=await attestSource(env.PUBLISHER_SOURCE_KEY,file,meta);
  return {checker:"atlas.source-passage/2",attestation,file_sha256:file,offset:at,quote,
    chunks:passageChunks(data,levels,at,new TextEncoder().encode(quote).length)};
}
export async function admitPaper(req,env,actor) {
  insist(req.method==="POST","Use POST",405);
  insist(actor && !actor.disabled,"Sign in to the contribution desk to admit a publisher source",403);
  const origin=req.headers.get("origin");
  insist(origin ? origin===new URL(req.url).origin : req.headers.get("authorization")?.startsWith("Bearer "),"Invalid contribution origin",403);
  insist(env.PUBLISHER_SOURCE_KEY,"Publisher registration is unavailable on this installation",503);
  if(env.INTAKE_LIMIT)insist((await env.INTAKE_LIMIT.limit({key:"source:"+actor.id})).success,"Too many publisher requests",429);
  return Response.json(await fetchPassage(env,await fields(req)),{headers:{"cache-control":"private,no-store"}});
}
