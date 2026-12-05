import {publicGitHub} from "./public-github.mjs";
import {canonical,insist,sha} from "./record.mjs";

export const repo="OpenXeroth/xeroth-atlas", repoId=1475831837;
const id=v=>Number.isSafeInteger(v) && v>0;
const commit=v=>typeof v==="string" && /^[a-f0-9]{40}$/.test(v);
const states=["COMMENTED","APPROVED","CHANGES_REQUESTED","DISMISSED"];

// A submitted review of an open pull is eligible. Merge and release are different tasks.
export async function inspectPullReview(env,pull,review){
  insist(id(pull) && id(review),"Enter the Atlas pull request number and submitted GitHub review ID");
  const prefix="/repos/"+repo+"/pulls/"+pull;
  const [pr,r]=await Promise.all([publicGitHub(env,prefix),publicGitHub(env,prefix+"/reviews/"+review)]);
  insist(pr.number===pull && pr.base?.repo?.id===repoId && pr.base.repo.full_name===repo && pr.base.repo.private===false &&
    r.id===review && r.pull_request_url==="https://api.github.com"+prefix,"The review does not belong to this Atlas pull request",409);
  insist(id(r.user?.id) && id(pr.user?.id) && states.includes(r.state) && commit(r.commit_id) &&
    typeof r.submitted_at==="string" && Number.isFinite(Date.parse(r.submitted_at)),"This review has no submitted verdict on an identifiable commit",409);
  const evidence={repository:repo,repository_id:repoId,pull,review,reviewer:r.user.id,submitter:pr.user.id,
    reviewed_commit:r.commit_id,submitted_at:r.submitted_at,state:r.state,body_sha256:await sha(r.body??"")};
  if(r.user.id===pr.user.id)return {evidence,status:"self_review"};
  const authors=new Set([pr.user.id]),shas=new Set(),aliases=new Map();let unresolved=false;
  insist(Number.isSafeInteger(pr.commits) && pr.commits>0,"GitHub did not identify the pull request commits",409);
  for(let page=1;shas.size<pr.commits;page++){
    const list=await publicGitHub(env,prefix+"/commits?per_page=100&page="+page);
    insist(Array.isArray(list) && list.length,"GitHub could not supply the full commit history",409);
    for(const c of list){
      insist(commit(c.sha) && !shas.has(c.sha),"The pull request changed during inspection",409);
      shas.add(c.sha);
      if(id(c.author?.id))authors.add(c.author.id);else unresolved=true;
      if(id(c.committer?.id))authors.add(c.committer.id);
      for(const trailer of c.commit.message.match(/^co-authored-by\s*:.*$/gim)??[]){
        const match=/<([1-9]\d*)\+([a-z0-9-]+)@users\.noreply\.github\.com>\s*$/i.exec(trailer);
        if(!match || !id(Number(match[1]))){unresolved=true;continue;}
        const accountId=Number(match[1]);
        if(!aliases.has(accountId))aliases.set(accountId,await publicGitHub(env,"/user/"+accountId));
        const user=aliases.get(accountId);
        if(user.id!==accountId || user.login?.toLowerCase()!==match[2].toLowerCase()){unresolved=true;continue;}
        authors.add(accountId);
      }
    }
    if(list.length<100)break;
  }
  insist(shas.size===pr.commits,"GitHub did not supply the full commit history",409);
  const end=await publicGitHub(env,prefix);
  insist(commit(pr.head?.sha) && end.head?.sha===pr.head.sha && end.commits===pr.commits,"The pull request changed during inspection",409);
  evidence.observed_head=pr.head.sha;evidence.participants=[...authors].sort((a,b)=>a-b);
  evidence.commit_list_sha256=await sha(canonical([...shas]));
  const status=authors.has(r.user.id)?"self_review":!shas.has(r.commit_id)?"reviewed_commit_unavailable":
    unresolved?"unresolved_authorship":"attributed";
  if(status!=="attributed")return {evidence,status};
  const inline=[],comments=new Set();
  for(let page=1;;page++){
    const part=await publicGitHub(env,prefix+"/reviews/"+review+"/comments?per_page=100&page="+page);
    insist(Array.isArray(part),"GitHub did not return review comments",503);
    for(const item of part){
      insist(id(item.id) && !comments.has(item.id) && item.pull_request_review_id===review &&
        item.user?.id===r.user.id && typeof item.path==="string" && typeof item.body==="string",
        "GitHub returned incomplete or inconsistent review comments",409);
      comments.add(item.id);inline.push({id:item.id,path:item.path,body:item.body,original_line:item.original_line??null});
    }
    if(part.length<100)break;
  }
  const written={body:r.body??"",inline};
  evidence.written_sha256=await sha(canonical(written));evidence.inline_comments=inline.length;
  return {evidence,status,written};
}
