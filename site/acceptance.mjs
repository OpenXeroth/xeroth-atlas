// Which release accepted a published result, and who had sent it in. Where a certificate was issued, it names the acceptance.
// Where none was, the release itself carries the sealed evidence, and its fingerprint names the acceptance.
import {publicAcceptance} from "./acceptance-manifest.mjs";
import {canonical,first,sha} from "./record.mjs";

export async function acceptanceOf(env,target){
  if(await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='contribution_certificates'")){
    const row=await first(env,`SELECT c.contribution FROM contribution_certificates c JOIN publications p ON p.id=c.publication AND p.archived=1
      WHERE c.record=? AND c.revision=?`,target.id,target.revision);
    if(row)return {contribution:row.contribution,manifest_sha256:(await publicAcceptance(env,row.contribution)).digest};
  }
  const row=await first(env,"SELECT p.id,p.payload FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1 WHERE r.id=? AND r.revision=?",target.id,target.revision);
  const review=row && JSON.parse(row.payload).uncertified_review;
  return review?.result.id===target.id && review.result.revision===target.revision ? {publication:row.id,manifest_sha256:await sha(canonical(review))} : null;
}
// The account behind an accepted result.
export const submittedBy=async(env,target)=>(await first(env,`SELECT d.owner FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1 JOIN drafts d ON d.publication=p.id AND d.status='accepted'
  WHERE r.id=? AND r.revision=?`,target.id,target.revision))?.owner||null;
