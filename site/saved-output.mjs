import {sha256} from "@noble/hashes/sha2.js";
import {bytesToHex} from "@noble/hashes/utils.js";

const fingerprint=text=>bytesToHex(sha256(new TextEncoder().encode(text)));

// Only a complete, digest-verified capture can establish a text match.
// Keep the original bytes and receipt hashes, even for CRLF copies.
export function savedOutputs(receipt,excerpts={}){
  const pending=receipt.checks.filter(c=>c.status==="did_not_run");
  if(!pending.length)return [];
  const outputs=new Set();
  for(const run of receipt.checks){
    if(run.status!=="succeeded" || run.exit!==0 || !run.stdout_bytes)continue;
    outputs.add(run.stdout_sha256);
    const text=excerpts[run.file]?.stdout_tail;
    if(!text || fingerprint(text)!==run.stdout_sha256)continue;
    const lines=text.replaceAll("\r\n","\n");
    const body=lines.endsWith("\n")?lines.slice(0,-1):lines;
    if(!body.trim())continue;
    for(const ending of ["\n","\r\n"]){
      const copy=body.replaceAll("\n",ending);
      outputs.add(fingerprint(copy+ending));
      if(!body.endsWith("\n"))outputs.add(fingerprint(copy));
    }
  }
  return pending.filter(c=>outputs.has(c.file)).map(c=>c.file);
}
