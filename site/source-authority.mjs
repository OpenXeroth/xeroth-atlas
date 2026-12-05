import authorities from "../schemas/source-authorities.json" with {type:"json"};
import {bytes, canonical, hex, insist} from "./record.mjs";

export const versionedPaper = /^(?:[0-9]{4}\.[0-9]{4,5}|[a-z][a-z0-9.-]*\/[0-9]{7})v[1-9][0-9]*$/;
export const sourceMember = name => typeof name==="string" && name.length<=250 && name.endsWith(".tex") &&
  name.split("/").every(x=>x && x!=="." && x!==".." && !/[\\\x00-\x1f\x7f]/.test(x));
const decode = text => Uint8Array.from(atob(text), c=>c.charCodeAt(0));
const publicKeys = new Map();
export async function verifiedSource(a, hash) {
  insist(a && a.protocol==="atlas.publisher-file/1" && Object.hasOwn(authorities,a.key) &&
    hex(hash) && a.file_sha256===hash && typeof a.signature==="string" && a.signature.length===88,"Unknown publisher attestation");
  const s=a.source;
  insist(s && typeof s.paper==="string" && s.paper.length<=64 && versionedPaper.test(s.paper) && sourceMember(s.file) &&
    s.source==="https://arxiv.org/src/"+s.paper && hex(s.archive_sha256) && hex(s.root) &&
    Number.isSafeInteger(s.size) && s.size>0 && s.size<=2_000_000,"Invalid attested publisher file");
  if(!publicKeys.has(a.key)) publicKeys.set(a.key,crypto.subtle.importKey("spki",decode(authorities[a.key]),"Ed25519",false,["verify"]));
  const {signature,...body}=a;
  insist(await crypto.subtle.verify("Ed25519",await publicKeys.get(a.key),decode(signature),bytes(canonical(body))),"Publisher attestation did not verify");
  return s;
}
export async function attestSource(secret, file_sha256, source) {
  const signer=JSON.parse(secret);
  insist(Object.hasOwn(authorities,signer.id),"Unrecognized publisher signing key",503);
  const key=await crypto.subtle.importKey("pkcs8",decode(signer.pkcs8),"Ed25519",false,["sign"]);
  const body={protocol:"atlas.publisher-file/1",key:signer.id,file_sha256,source};
  const sig=await crypto.subtle.sign("Ed25519",key,bytes(canonical(body)));
  const attestation={...body,signature:btoa(String.fromCharCode(...new Uint8Array(sig)))};
  await verifiedSource(attestation,file_sha256);
  return attestation;
}
