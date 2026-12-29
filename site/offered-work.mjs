// What Xeroth's own reader recorded goes through the same review as everyone else's work: the errors it reported, the uses
// it named between results, and claims drawn at random. A few of each wait at a time, behind the work that people send in.
import {catalogue, object, paperRows} from "./aether.mjs";
import {seats, splitOn, splitRounds} from "./accepted-work.mjs";
import {reviewMode} from "./contribution-certificates.mjs";
import {founder, preparePhase} from "./founding-review.mjs";
import {weakReadings} from "./instructions.mjs";
import {accepted, jobId} from "./jobs.mjs";
import {assignmentsTable, companions} from "./paired-review.mjs";
import {all, canonical, first, now, sha, sql} from "./record.mjs";

const table=`CREATE TABLE IF NOT EXISTS offered_records(job TEXT NOT NULL,kind TEXT NOT NULL,round INTEGER NOT NULL,draft TEXT,problem TEXT,offered TEXT NOT NULL,PRIMARY KEY(job,round))`;
// How many of each kind wait at once, and how often a pair may disagree before the disagreement itself stands.
const waiting={error:8,link:2,claim:2},rounds=3;
// How many connections and claims a day offers for the first time. Every reported error has to be judged, so those have no daily number.
const eachDay={error:Infinity,link:8,claim:4};
async function next(env,kind,manifest,open){
  // A pair that disagreed is followed by another one, and so is a pair that could not finish.
  const again=await first(env,`SELECT o.job,o.round+1 AS round FROM offered_records o JOIN drafts d ON d.id=o.draft WHERE o.kind=? AND d.status='withdrawn' AND (${splitOn("d")} AND ${splitRounds("o.job")}<? OR d.feedback='${unfinished}')
    AND NOT EXISTS(SELECT 1 FROM offered_records n WHERE n.job=o.job AND n.round>o.round) ORDER BY o.offered LIMIT 1`,kind,rounds);
  if(again)return again;
  if((await first(env,"SELECT COUNT(*) AS n FROM offered_records WHERE kind=? AND round=1 AND offered>=?",kind,now().slice(0,10))).n>=eachDay[kind])return null;
  const seen=new Set((await all(env,"SELECT job FROM offered_records WHERE kind=?",kind)).map(r=>r.job));
  if(kind==="claim"){
    // Every current claim is as likely as any other to be drawn. When the instructions behind some readings turned out to be
    // weak, every second claim comes from those papers.
    const held=manifest.groups.map(g=>[g,(g.counts?.claim||0)-(g.withdrawn_claims||0)-(g.values||0)]).filter(([g,n])=>n>0 && g.paper_version),weak=await weakReadings(env);
    const doubtful=held.filter(([g])=>Object.values(g.read_under||{}).some(u=>weak.has(u.sha256))),groups=doubtful.length && open%2===0 ? doubtful : held,total=groups.reduce((n,[,k])=>n+k,0);
    for(let tries=0;tries<5 && total;tries++){
      let at=Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*total);
      const [g]=groups.find(([,k])=>(at-=k)<0)||groups.at(-1),rows=(await paperRows(env,g.slug)).rows.filter(r=>r.kind==="claim" && !r.fields.withdrawal && !r.part_of && !("availability" in r.fields));
      const drawn=rows[Math.floor(crypto.getRandomValues(new Uint32Array(1))[0]/2**32*rows.length)],job=drawn && jobId.claim(g.paper_version,drawn.key.split("/")[1]);
      if(job && !seen.has(job))return {job,round:1};
    }
    return null;
  }
  const listed=manifest.jobs?(await object(env,manifest.jobs,true))[kind]||[]:[];
  for(const entry of listed){
    const job=kind==="error"?jobId.error(entry[0]):jobId.link(entry[0],entry[1]);
    if(!seen.has(job) && !await accepted(env,job))return {job,round:1};
  }
  return null;
}
// One report is sealed, and the text it rests on is gone, for example because the instructions have changed. Nobody can write the other
// report, so the record is taken off the desk and offered to a new pair. A copy with a planted fault goes the same way, or it would stand out.
const unfinished="The text of this review changed after one of the two reports, so the record is reviewed again.";
export async function dropUnfinished(env,row){
  const has=async name=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
  if(!await has("offered_records"))return;
  const planted=await has("planted_faults") ? `OR d.id IN (SELECT draft FROM planted_faults WHERE work IN (${Object.keys(waiting).map(k=>"'"+k+"'").join(",")}))` : "";
  await sql(env,`UPDATE drafts AS d SET status='withdrawn',feedback=? WHERE d.id=? AND d.nonce=? AND d.status IN ('received','screening','review') AND (d.id IN (SELECT draft FROM offered_records) ${planted})
    AND (SELECT COUNT(*) FROM ${seats} s WHERE s.draft=d.id AND s.revision=d.nonce AND s.commitment IS NOT NULL)=1`,unfinished,row.id,row.nonce).run();
}
export async function offerRecorded(env,prepared){
  if(reviewMode(env)!=="human")return;
  for(const needed of [table,assignmentsTable,companions])await sql(env,needed).run();
  await preparePhase(env);
  const owner=await first(env,`SELECT id,credit,role FROM desk_accounts WHERE id=${founder} AND disabled=0`),held=owner && await catalogue(env).catch(()=>null);
  if(!held)return;
  // A split comes back to its author, and the author is a program. It is taken off the desk, and another pair reads it.
  await sql(env,`UPDATE drafts AS d SET status='withdrawn' WHERE status='revision requested' AND id IN (SELECT draft FROM offered_records) AND ${splitOn("d")}`).run();
  for(const [kind,most] of Object.entries(waiting)){
    let open=(await first(env,"SELECT COUNT(*) AS n FROM offered_records o JOIN drafts d ON d.id=o.draft WHERE o.kind=? AND d.status IN ('received','screening','review')",kind)).n;
    // A pass offers three of a kind at most, so that it stays short.
    for(let n=0;n<3 && open<most;n++){
      const found=await next(env,kind,held.m,open);
      if(!found)break;
      const keep=(draft,problem)=>sql(env,"INSERT OR IGNORE INTO offered_records VALUES(?,?,?,?,?,?)",found.job,kind,found.round,draft,problem,now());
      try{
        const {fields}=await prepared(env,{mode:"investigation",task_type:"50",job:JSON.stringify({task:found.job}),
          assistance:"Xeroth’s paper reader recorded this. A program offered it for review without changing a word."},owner,true);
        // The reader is a program of Xeroth's. No person takes credit for its record.
        fields.credit="Xeroth Atlas";
        if(found.round>1)fields.review_round=found.round;
        const id=crypto.randomUUID();
        await env.DB.batch([sql(env,"INSERT INTO drafts(id,owner,contact,nonce,proposal,status) VALUES(?,?,'',?,?,'received')",id,owner.id,await sha(canonical(fields)),canonical(fields)),keep(id,null)]);
        open++;
      }catch(error){
        if(!error.status || error.status>=500){console.error("A recorded "+kind+" could not be offered and will be tried again:",error.message);break;}
        await keep(null,String(error.code || error.message).slice(0,300)).run();
      }
    }
  }
}
