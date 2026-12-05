import {insist} from "./record.mjs";

// Only GitHub's API receives the public-read app credential. Redirects never carry it to another host.
export async function publicGitHub(env,path){
  const url=new URL(path,"https://api.github.com");
  insist(url.origin==="https://api.github.com" && !url.username && !url.password,"Invalid GitHub API address",422);
  const headers={accept:"application/vnd.github+json","user-agent":"Xeroth Atlas contribution verification"};
  if(env.GITHUB_PUBLIC_CLIENT)headers.authorization="Basic "+btoa(env.GITHUB_PUBLIC_CLIENT);
  const r=await fetch(url.href,{headers,redirect:"manual",signal:AbortSignal.timeout(15000)});
  if(r.status===429 || (r.status===403 && r.headers.get("x-ratelimit-remaining")==="0")){
    throw Object.assign(new Error("GitHub’s public-read allowance is temporarily exhausted. Try again after its next reset."),{status:429});
  }
  insist(r.ok,r.status===404?"The public GitHub account or contribution was not found":"GitHub could not supply the public evidence",r.status===404?422:503);
  return r.json();
}
