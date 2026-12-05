import pack from "../schemas/author-response-pack-v1.json" with {type:"json"};
import {all,canonical,first,hex,insist,sha,sql,words} from "./record.mjs";

export async function responsePack(){return {body:pack,sha256:await sha(canonical(pack))};}

export async function prepareExchanges(env){
  await sql(env,`CREATE TABLE IF NOT EXISTS author_exchanges(
    id TEXT PRIMARY KEY,report TEXT NOT NULL,revision TEXT NOT NULL,
    sender TEXT NOT NULL REFERENCES desk_accounts(id),recipient TEXT NOT NULL REFERENCES desk_accounts(id),
    original TEXT NOT NULL,original_revision TEXT NOT NULL,error_sha TEXT NOT NULL,
    question TEXT NOT NULL,asked TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reply TEXT,credit TEXT,consent TEXT,answered TEXT,publication TEXT UNIQUE REFERENCES publications(id),
    UNIQUE(report,revision,sender),CHECK(sender<>recipient))`).run();
}

async function confirmedAuthor(env,id,rev){
  insist(hex(rev),"Select the exact confirmed error revision",422);
  const installed=await first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='confirmed_error_reports'");
  const row=installed && await first(env,`SELECT e.identity,json_extract(r.body,'$.content.error_report') AS report,
    c.account AS recipient,json_extract(v.body,'$.content.authors[0].name') AS credit FROM confirmed_error_reports e JOIN publications p ON p.id=e.publication AND p.archived=1
    JOIN revisions r ON r.seq=p.seq AND r.id=? AND r.revision=?
    JOIN contribution_certificates c ON c.record=json_extract(r.body,'$.content.error_report.target.id')
      AND c.revision=json_extract(r.body,'$.content.error_report.target.revision')
    JOIN publications original ON original.id=c.publication AND original.archived=1
    JOIN revisions v ON v.seq=original.seq AND v.id=c.record AND v.revision=c.revision
    JOIN drafts d ON d.id=c.draft AND d.owner=c.account AND d.status='accepted'
    WHERE e.identity=json_extract(r.body,'$.content.error_report.identity')`,id,rev);
  insist(row,"This route requires a confirmed error on work published by an Atlas contributor",409);
  return {recipient:row.recipient,credit:row.credit,error:JSON.parse(row.report)};
}

export async function questionState(env,a,id,revision){
  const {recipient}=await confirmedAuthor(env,id,revision);
  if(recipient===a.id)return "author";
  const existing=await first(env,"SELECT 1 FROM author_exchanges WHERE sender=? AND report=? AND revision=?",a.id,id,revision);
  return existing ? "asked" : "available";
}

export async function askAuthor(env,a,d){
  const {recipient,credit,error}=await confirmedAuthor(env,d.target,d.revision);
  insist(a.id!==recipient,"The original author cannot claim for contacting themselves",403);
  insist(d.share==="yes","Confirm the question may be published with a consented reply",422);
  const question=words(d.question,"question for the author",2000);
  await prepareExchanges(env);
  const id=crypto.randomUUID();
  await sql(env,`INSERT INTO author_exchanges(id,report,revision,sender,recipient,original,original_revision,error_sha,question,credit)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(report,revision,sender) DO NOTHING`,id,d.target,d.revision,a.id,recipient,error.target.id,error.target.revision,error.sha256,question,credit).run();
  const current=await first(env,"SELECT id,question FROM author_exchanges WHERE report=? AND revision=? AND sender=?",d.target,d.revision,a.id);
  insist(current.question===question,"This confirmed report already has a question from you",409);
  return {exchange:current.id};
}

export async function answerAuthor(env,a,d){
  await prepareExchanges(env);
  const row=await first(env,"SELECT id,reply FROM author_exchanges WHERE id=? AND recipient=?",d.exchange,a.id);
  insist(row,"Only the author of the original work may reply",403);
  const text=words(d.reply,"reply",5000);
  insist(["publish","private"].includes(d.consent),"Choose who may read the reply",422);
  const saved=await sql(env,`UPDATE author_exchanges SET reply=?,consent=?,answered=CURRENT_TIMESTAMP
    WHERE id=? AND recipient=? AND reply IS NULL`,text,d.consent,row.id,a.id).run();
  if(!saved.meta.changes){
    const prior=await first(env,"SELECT reply,consent FROM author_exchanges WHERE id=? AND recipient=?",row.id,a.id);
    insist(prior.reply===text && prior.consent===d.consent,"This exchange already has a recorded reply",409);
  }
  return {exchange:row.id,consent:d.consent};
}

export async function myExchanges(env,a,before){
  await prepareExchanges(env);
  insist(!before || /^[1-9][0-9]{0,14}$/.test(before),"Invalid correspondence cursor",422);
  const rows=await all(env,`SELECT rowid AS cursor,id,report,revision,question,reply,consent,credit,asked,answered,
    recipient=? AS can_reply,publication FROM author_exchanges WHERE (sender=? OR recipient=?) AND rowid<? ORDER BY rowid DESC LIMIT 31`,
    a.id,a.id,a.id,before?Number(before):Number.MAX_SAFE_INTEGER);
  return {results:rows.slice(0,30),before:rows.length>30 ? rows[29].cursor : null};
}

export async function prepareResponse(env,a,d,f){
  insist(f.mode==="investigation" && !f.new_source && !d.milestone,"Submit the exchange against its confirmed error",422);
  await prepareExchanges(env);
  const r=await first(env,`SELECT * FROM author_exchanges WHERE id=? AND sender=? AND report=? AND revision=?`,d.exchange,a.id,f.target.id,f.target.revision);
  insist(r && r.consent==="publish" && r.reply,"The corresponding author must release this exact exchange before review",409);
  insist(!r.publication,"This exchange has already received an award",409);
  const {error,recipient}=await confirmedAuthor(env,r.report,r.revision);
  insist(r.recipient===recipient && r.error_sha===error.sha256,"Original author or confirmed report changed",409);
  const p=await responsePack();insist(p.sha256===d.response_pack,"Read the author correspondence requirements",409);
  const body={exchange:r.id,report:f.target,original:error.target,error_sha256:error.sha256,question:r.question,asked:r.asked,
    reply:r.reply,answered:r.answered,respondent:r.credit,consent:"publish",attribution:"account of the recorded original author",pack_sha256:p.sha256};
  return {...body,sha256:await sha(canonical(body))};
}

export function compareResponse(r,d){
  insist(d.response_sha256===r.sha256,"Inspect this exact exchange",409);
  return {sha256:r.sha256,comparison:words(d.response_comparison,"check of wording, authorship and consent",2400)};
}

export async function responseAward(env,spec,account,round,reports,seals){
  const r=await first(env,"SELECT * FROM author_exchanges WHERE id=? AND sender=?",spec.exchange,account);
  insist(r && !r.publication && r.consent==="publish" && r.reply===spec.reply && r.credit===spec.respondent,"The release or entitlement for this exchange has changed",409);
  insist(reports.length===seals.length && reports.every(r=>r.response_test?.sha256===spec.sha256),"The reports must seal the same authorised response",409);
  round.response_reviews=reports.map((r,i)=>({commitment:seals[i],...r.response_test}));
  // A second publication must abort the enclosing atomic batch, including credits and archive events.
  await sql(env,`CREATE TRIGGER IF NOT EXISTS immutable_exchange_publication BEFORE UPDATE OF publication ON author_exchanges
    WHEN OLD.publication IS NOT NULL BEGIN SELECT RAISE(ABORT,'Author exchange already published'); END`).run();
  return publication=>sql(env,"UPDATE author_exchanges SET publication=? WHERE id=?",publication,spec.exchange);
}
