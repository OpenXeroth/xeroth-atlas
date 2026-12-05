import {canonical,insist,sha} from "./record.mjs";

const repo="OpenXeroth/xeroth-atlas";
const api="https://api.github.com/repos/"+repo;
const gitHash=v=>typeof v==="string" && /^[0-9a-f]{40}$/.test(v);
export function guidePath(path){
  return typeof path==="string" && path.length<=250 && /^(?:CONTRIBUTING\.md|README\.md|docs\/(?:[\w-]+\/)*[\w-]+\.md)$/.test(path);
}
async function read(path){
  const response=await fetch(api+path,{headers:{accept:"application/vnd.github+json","user-agent":"Xeroth Atlas merged contributions"},
    redirect:"manual",signal:AbortSignal.timeout(15000)});
  insist(response.ok,response.status===404?"The pull request or merged file was not found":"GitHub could not supply the evidence",response.status===404?422:503);
  return response.json();
}
async function affectedFile(path,endpoint,expected){
  for(let page=1;page<=30;page++){
    const result=await read(endpoint+(endpoint.includes("?")?"&":"?")+"per_page=100&page="+page);
    const files=Array.isArray(result)?result:result.files;
    const match=files.find(x=>x.filename===path);
    if(match)return match;
    if(files.length<100 || page*100>=expected)break;
  }
  return null;
}
export async function mergedDocument(number,path,githubId){
  insist(Number.isSafeInteger(number) && number>0 && guidePath(path) && Number.isSafeInteger(githubId) && githubId>0,"Supply a pull request, a guide path and a linked contributor");
  const pull=await read("/pulls/"+number);
  insist(pull.merged===true && pull.base?.repo?.full_name===repo && pull.base.ref==="main" && gitHash(pull.merge_commit_sha),"This pull request has not merged into the Atlas main branch",409);
  const file=await affectedFile(path,"/pulls/"+number+"/files",pull.changed_files);
  insist(file && ["added","modified","renamed"].includes(file.status) && file.additions+file.deletions>0,"The merge must contain a change to this document",422);
  // Compare the immutable merged blob with the PR file. An intervening change needs a new attribution check.
  const merged=await read("/contents/"+path+"?ref="+pull.merge_commit_sha);
  insist(merged.type==="file" && merged.sha===file.sha && gitHash(merged.sha) && merged.encoding==="base64" && merged.size>0 && merged.size<=1_000_000,"The merged bytes could not be verified for this file",409);
  const bytes=Uint8Array.from(atob(merged.content.replace(/\s/g,"")),s=>s.charCodeAt(0));
  const object=new Blob(["blob "+bytes.length+"\0",bytes]);
  const gitBlob=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",await object.arrayBuffer())),v=>v.toString(16).padStart(2,"0")).join("");
  insist(bytes.length===merged.size && gitBlob===merged.sha,"The merged Git object differs from its contents",503);
  const commits=[];
  for(let page=1;commits.length<pull.commits;page++){
    const part=await read("/pulls/"+number+"/commits?per_page=100&page="+page);
    insist(part.length>0,"GitHub did not return the complete commit list",409);
    commits.push(...part);
  }
  insist(commits.length===pull.commits,"The pull request changed during inspection",409);
  const credited=[];
  for(const c of commits){
    const change=await affectedFile(path,"/commits/"+c.sha,3000);
    if(!change || change.additions+change.deletions===0)continue;
    insist(c.author?.id===githubId && !/^co-authored-by:/im.test(c.commit.message),
      "This document includes work by other contributors. An individual claim needs separately attributable merged work.",409);
    insist(c.author.id===pull.user.id || (c.commit.verification?.verified && c.committer?.id===githubId),
      "The document author must have submitted the pull request or signed the contributing commits",409);
    credited.push({commit:c.sha,blob:change.sha,additions:change.additions,deletions:change.deletions});
  }
  insist(credited.length,"No separately attributable change to this document was found for this GitHub account",409);
  const evidence={task_type:41,repository:repo,repository_id:pull.base.repo.id,pull:number,merged_at:pull.merged_at,merge:pull.merge_commit_sha,
    submitter_id:pull.user.id,github_id:githubId,path,blob:gitBlob,bytes:bytes.length,sha256:await sha(bytes),changes:credited};
  return {evidence,digest:await sha(canonical(evidence)),bytes};
}
