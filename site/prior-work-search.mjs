import {founderActive,foundership} from "./founding-review.mjs";
import pack from "../schemas/prior-work-pack-v1.json" with {type:"json"};
import {canonical,first,hex,insist,keyOrder,sha,sql,words} from "./record.mjs";
import {query} from "./api.mjs";
import {isReferee} from "./referee-fields.mjs";

// Match the SQLite catalogue’s built-in lower() on every runtime.
const catalogueTerm = text => text.replace(/[A-Z]/g, c => c.toLowerCase());
const kinds=new Set(["source","question","statement","investigation","proof"]);
export async function priorWorkSearch(env, params) {
  const q=words(params.get("q"),"search term",120).trim();
  const kind=params.get("kind") || "";
  insist(!kind || kinds.has(kind),"Unknown search record kind",400);
  const checkpoint=params.get("checkpoint");
  insist(!checkpoint || hex(checkpoint),"Supply an archived publication digest",400);
  const release=checkpoint
    ? await first(env,"SELECT id,seq FROM publications WHERE id=? AND archived=1",checkpoint)
    : await first(env,"SELECT id,seq FROM publications WHERE archived=1 ORDER BY seq DESC LIMIT 1");
  insist(release,"Unknown archived search checkpoint",404);
  const args=new URLSearchParams({q,snapshot:String(release.seq),limit:"20"});
  if(kind)args.set("kind",kind);
  const page=await query(env,"records",args);
  const body={schema:"atlas.prior-work-query/1",corpus:"atlas_publications",checkpoint:release.id,sequence:release.seq,
    query:q,kind:kind||null,results:page.results.map(({id,revision,title})=>({id,revision,title})),truncated:Boolean(page.next)};
  return {...body,sha256:await sha(canonical(body))};
}

export const priorWorkPack = async()=>({body:pack,sha256:await sha(canonical(pack))});
const searches=`CREATE TABLE IF NOT EXISTS prior_work_searches(
 identity TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES desk_accounts(id), publication TEXT UNIQUE NOT NULL REFERENCES publications(id))`;
const replays=`CREATE TABLE IF NOT EXISTS prior_work_replays(draft TEXT NOT NULL REFERENCES drafts(id),
 revision TEXT NOT NULL, reviewer TEXT NOT NULL REFERENCES desk_accounts(id), receipt TEXT NOT NULL, opened_at TEXT NOT NULL,
 PRIMARY KEY(draft,revision,reviewer))`;
const misses=`CREATE TABLE IF NOT EXISTS prior_work_misses(
 search TEXT NOT NULL REFERENCES prior_work_searches(identity), prior TEXT NOT NULL, publication TEXT UNIQUE NOT NULL REFERENCES publications(id), PRIMARY KEY(search,prior))`;
async function prepareTables(env) {
  await env.DB.batch([sql(env,searches),sql(env,misses),sql(env,replays)]);
}
// One person cannot be locked out by their own pair's decisions while they are the only referee.
export const omissionLimit=async(env,owner)=>await founderActive(env,owner) ? 1e9 : 2;
export async function eligibleSearcher(env,owner) {
  await prepareTables(env);
  const count=await first(env,"SELECT count(*) AS n FROM prior_work_misses m JOIN prior_work_searches s ON m.search=s.identity WHERE s.owner=?",owner);
  insist(count.n<await omissionLimit(env,owner),"Two confirmed omissions suspended this account's prior-work searches",403);
}
export async function searchAward(env,s,owner) {
  if(!s)return null;
  await eligibleSearcher(env,owner);
  insist(!await first(env,"SELECT 1 FROM prior_work_searches WHERE identity=?",s.identity),"This search is already accepted",409);
  const limit=await omissionLimit(env,owner);
  return publication=>sql(env,`INSERT INTO prior_work_searches(identity,owner,publication)
    VALUES(?,CASE WHEN (SELECT COUNT(*) FROM prior_work_misses m JOIN prior_work_searches w ON w.identity=m.search WHERE w.owner=?)<? THEN ? END,?)`,
    s.identity,owner,limit,owner,publication);
}
export async function preparePriorWork(env,d,target,owner) {
  insist(d.target!=="new" && !d.milestone && d.mode!=="correction","Choose the published research question or finding");
  const fixed=await priorWorkPack();
  insist(d.search_pack===fixed.sha256 && hex(d.search_checkpoint),"Select the fixed search pack and an archived checkpoint",409);
  const terms=words(d.search_queries,"two to six distinct queries",1000).split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
  insist(terms.length>=2 && terms.length<=6 && new Set(terms.map(catalogueTerm)).size===terms.length,"Supply two to six distinct queries");
  const receipts=[];
  for(const q of terms)receipts.push(await priorWorkSearch(env,new URLSearchParams({q,checkpoint:d.search_checkpoint})));
  const considered=words(d.search_considered,"considered records or none",2600).split(/\s+/).filter(Boolean);
  const available=new Map(receipts.flatMap(r=>r.results.map(p=>[p.revision,{id:p.id,revision:p.revision}])));
  const selected=considered.length===1 && considered[0]==="none" ? [] : considered;
  insist(new Set(selected).size===selected.length && selected.every(r=>available.has(r)),"A considered revision must appear in a frozen query result");
  const reviewed=selected.sort().map(r=>available.get(r));
  const subject={term_order:"sqlite_ascii_codepoint",review_method:"assigned_replay",target:{id:target.id,revision:target.revision},scope:words(d.search_scope,"search scope and limitations",1800),queries:receipts,considered:reviewed,pack_sha256:fixed.sha256};
  subject.identity=await sha(canonical([subject.target,receipts.map(r=>[catalogueTerm(r.query),r.results.map(x=>x.revision),r.truncated]).sort((a,b)=>keyOrder(a[0],b[0]))]));
  await searchAward(env,subject,owner);
  return {...subject,sha256:await sha(canonical(subject))};
}
async function sampledQuery(env,s,reviewer,revision) {
  const index=parseInt((await sha(canonical([revision,reviewer]))).slice(0,8),16)%s.queries.length;
  const q=s.queries[index];
  const replay=await priorWorkSearch(env,new URLSearchParams({q:q.query,checkpoint:q.checkpoint}));
  insist(replay.sha256===q.sha256,"The archived query no longer reproduces its results",409);
  return replay;
}
export async function rerunPriorWork(env,draft,account) {
  const study=JSON.parse(draft.proposal).prior_work;
  insist(study && isReferee(account) && (draft.owner!==account.id || (account.paired && await foundership(env,draft,account.id))),"Unknown assigned search",404);
  const args=[draft.id,draft.nonce,account.id];
  const seats="SELECT 1 FROM referee_assignments WHERE draft=? AND revision=? AND reviewer=? UNION ALL SELECT 1 FROM senior_reviews WHERE draft=? AND revision=? AND reviewer=?";
  insist(await first(env,seats,...args,...args),"Unknown assigned search",404);
  const result=await sampledQuery(env,study,account.id,draft.nonce);
  await prepareTables(env);
  await sql(env,`INSERT OR IGNORE INTO prior_work_replays SELECT ?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE EXISTS(${seats}) AND EXISTS(SELECT 1 FROM drafts WHERE id=? AND nonce=? AND status IN ('received','screening','review'))`,
    ...args,result.sha256,...args,...args,draft.id,draft.nonce).run();
  const seen=await first(env,"SELECT receipt,opened_at FROM prior_work_replays WHERE draft=? AND revision=? AND reviewer=?",...args);
  insist(seen?.receipt===result.sha256,"The assigned search revision has closed",409);
  return {replay_receipt:result.sha256,opened_at:seen.opened_at,result};
}
export async function reviewPriorWork(env,s,d,reviewer,revision) {
  insist(d.search_sha256===s.sha256,"Inspect this exact prior-work search",409);
  const replay=await sampledQuery(env,s,reviewer,revision);
  let recorded;
  if(s.review_method){
    recorded=await first(env,"SELECT receipt,opened_at FROM prior_work_replays WHERE draft=? AND revision=? AND reviewer=?",d.draft,revision,reviewer);
    insist(recorded?.receipt===replay.sha256 && d.search_replay===recorded.receipt,"First rerun your assigned query and inspect its receipt",409);
  }
  return {sha256:s.sha256,query:replay.query,receipt:replay.sha256,...(recorded?{opened_at:recorded.opened_at}:{}),
    assessment:words(d.search_assessment,"independent assessment of coverage and omitted work",2400)};
}
export async function priorOmission(env,form,target){
  if(!form.search_missing_revision)return null;
  const s=target.content.prior_work;
  insist(s && hex(form.search_missing_revision),"Choose an existing prior-work search and an omitted scientific revision",409);
  const prior=await first(env,`SELECT r.id,r.revision FROM revisions r JOIN publications p ON p.seq=r.seq
    WHERE r.revision=? AND r.seq<=? AND p.archived=1`,form.search_missing_revision,s.queries[0].sequence);
  insist(prior && prior.id!==target.id && !s.considered.some(c=>c.id===prior.id),"The omitted work must predate the search and be absent from the considered records",409);
  insist(!await first(env,"SELECT 1 FROM prior_work_misses WHERE search=? AND prior=?",s.identity,prior.id),"This omission already has a published correction",409);
  return {search:s.identity,prior:{id:prior.id,revision:prior.revision},relevance:words(form.search_missing_relevance,"relevance of the omitted work to the declared search scope",2400)};
}
export function omissionStatement(env,omission,publication){
  return sql(env,"INSERT INTO prior_work_misses(search,prior,publication) VALUES(?,?,?)",omission.search,omission.prior.id,publication);
}
