import {sha} from "./record.mjs";

// Preserve the original research record. Expose a downloadable program only
// when the exact archived parts reconstruct its declared digest.
export async function missionPrograms(q) {
  const entries = q.content.opportunity?.known_results || [];
  const parts = new Map();
  for (const entry of entries) {
    const match = /^([\w.-]+\.py) ([0-9a-f]{64}) (?:#?(\d+)(?:\/\d+)?)↵(.*)$/s.exec(entry);
    if (!match) continue;
    const [,name,digest,position,text]=match;
    if (!parts.has(digest)) parts.set(digest,{name,chunks:[]});
    const file=parts.get(digest);
    if (+position!==file.chunks.length+1 || name!==file.name) file.invalid=true;
    file.chunks.push(text.replace(/\[end\]$/,"").replaceAll("↵","\n"));
  }
  const programs=[];
  for (const [digest,file] of parts) {
    const text=file.chunks.join("");
    if (file.invalid || await sha(text)!==digest) continue;
    programs.push({name:file.name,sha256:digest,text,url:"https://atlas.xeroth.ai/api/v1/missions/"+
      encodeURIComponent(q.id)+"/programs/"+digest+"?revision="+q.revision});
  }
  return programs;
}
