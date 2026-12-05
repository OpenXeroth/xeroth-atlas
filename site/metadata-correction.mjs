import pack from "../schemas/metadata-correction-pack-v1.json" with {type:"json"};
import {all,canonical,first,hex,insist,sha,sql,words} from "./record.mjs";

export async function metadataPack(){return {body:pack,sha256:await sha(canonical(pack))};}

const fields={
  title:{label:"Title",property:"title",max:180},
  author:{label:"Author name",list:"authors",property:"name",max:240},
  contributor:{label:"Contributor name",list:"contributors",property:"name",max:240},
  locator:{label:"Source locator",list:"sources",property:"locator",max:500},
};

export function metadataFields(content){
  const options=[];
  for(const [field,spec] of Object.entries(fields)){
    const items=spec.list ? content[spec.list]||[] : [content];
    items.forEach((item,index)=>{
      if(typeof item[spec.property]==="string")options.push({field,index,label:spec.label+(!spec.list ? "" : " "+(index+1)),value:item[spec.property]});
    });
  }
  return options;
}

export async function metadataFor(env,pin,checkpoint){
  // The public reader reads only the archived prefix, including on a recovered writer.
  const rows=await all(env,`WITH corrections AS (
    SELECT r.id,r.revision,r.seq,json_extract(r.body,'$.content.metadata_correction') AS body
    FROM relations e JOIN revisions r ON r.id=e.id AND r.revision=e.revision JOIN publications p ON p.seq=r.seq
    WHERE e.target=? AND e.consumed=? AND e.type='corrects' AND p.archived=1 AND r.seq<=?
    AND json_type(r.body,'$.content.metadata_correction')='object'
  ), ranked AS (
    SELECT *,row_number() OVER (PARTITION BY json_extract(body,'$.field'),json_extract(body,'$.index') ORDER BY seq DESC) AS rank
    FROM corrections
  ) SELECT id,revision,body FROM ranked WHERE rank=1 ORDER BY seq DESC`,pin.id,pin.revision,checkpoint);
  return rows.map(row=>{
    const {field,index,before,value}=JSON.parse(row.body);
    return {id:row.id,revision:row.revision,field,index,before,value};
  });
}

export function correctedMetadata(content,corrections){
  const view=structuredClone(content);
  for (const m of corrections){
    const spec=fields[m.field];
    if(spec.list)view[spec.list][m.index][spec.property]=m.value;
    else view[spec.property]=m.value;
  }
  return view;
}

export async function prepareMetadata(env,form,f,r){
  insist(!f.new_source && f.mode==="investigation" && !form.milestone && r.id===f.target.id,"Choose a published record revision",409);
  const native=await first(env,`SELECT max(p.seq) AS seq FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1
    WHERE r.id=? AND r.revision=?`,r.id,r.revision);
  insist(native?.seq,"The revision must be available in the public archive",409);
  const key=words(form.metadata_field,"metadata field",120);
  const selected=metadataFields(r.content).find(s=>s.field+"."+s.index===key);
  insist(selected,"This record does not contain that metadata field",422);
  const latest=await metadataFor(env,f.target,Number.MAX_SAFE_INTEGER);
  const last=latest.find(m=>m.field===selected.field && m.index===selected.index);
  const before=last?.value??selected.value;
  insist(form.metadata_before===before && (form.metadata_previous||"")===(last?.revision||""),"The field changed. Open its current correction and compare again.",409);
  const value=words(form.metadata_value,"corrected value",fields[selected.field].max);
  insist(value!==before.trim(),"The replacement must change the selected field",422);
  const attached=f.artifacts.filter(a=>["explanation","replay_input"].includes(a.purpose));
  const evidence=f.source_passage_sha256 || form.metadata_evidence_sha256 || (attached.length===1 ? attached[0].sha256 : null);
  insist(hex(evidence) && (f.source_passage_sha256===evidence || attached.some(a=>a.sha256===evidence)),
    "Attach the source passage receipt or a supporting evidence file and identify it by SHA-256",422);
  const current=await metadataPack();
  insist(current.sha256===form.metadata_pack,"Read the current correction requirements",409);
  const content={target:f.target,field:selected.field,index:selected.index,before,value,previous:last?{id:last.id,revision:last.revision}:null,
    evidence_sha256:evidence,source:f.source,locator:f.locator,reason:words(form.metadata_reason,"how the source establishes the replacement",2400),pack_sha256:current.sha256};
  return {...content,sha256:await sha(canonical(content))};
}

export function metadataReview(spec,d){
  insist(d.metadata_sha256===spec.sha256,"Compare the same original field and replacement",409);
  return {sha256:spec.sha256,comparison:words(d.metadata_comparison,"independent comparison of the old and new values",2400),source_check:words(d.metadata_source_check,"what the cited source shows",2400)};
}

export async function metadataAward(env,m,account,round,reports,seals){
  insist(reports.length===seals.length && reports.every((r,i)=>hex(seals[i]) && r.metadata_test?.sha256===m.sha256),
    "Each sealed review must inspect this exact metadata correction",409);
  round.metadata_reviews=reports.map((r,i)=>({commitment:seals[i],...r.metadata_test}));
  await sql(env,`CREATE TABLE IF NOT EXISTS accepted_metadata_corrections(
    target TEXT NOT NULL,revision TEXT NOT NULL,field TEXT NOT NULL,entry INTEGER NOT NULL,previous TEXT NOT NULL,
    account TEXT NOT NULL REFERENCES desk_accounts(id),month TEXT NOT NULL,publication TEXT PRIMARY KEY REFERENCES publications(id),
    UNIQUE(target,revision,field,entry,previous))`).run();
  await sql(env,`CREATE TRIGGER IF NOT EXISTS monthly_metadata_limit BEFORE INSERT ON accepted_metadata_corrections
    WHEN (SELECT count(*) FROM accepted_metadata_corrections WHERE account=NEW.account AND month=NEW.month)>=50
    BEGIN SELECT RAISE(ABORT,'Monthly metadata correction limit'); END`).run();
  const previous=m.previous?.revision || "";
  insist(!await first(env,"SELECT 1 FROM accepted_metadata_corrections WHERE target=? AND revision=? AND field=? AND entry=? AND previous=?",m.target.id,m.target.revision,m.field,m.index,previous),
    "An accepted correction already supersedes this field value",409);
  const count=await first(env,"SELECT count(*) AS n FROM accepted_metadata_corrections WHERE account=? AND month=strftime('%Y-%m','now')",account);
  insist(count.n<50,"This participant has fifty accepted metadata corrections this UTC month",409);
  return publication=>sql(env,"INSERT INTO accepted_metadata_corrections VALUES(?,?,?,?,?,?,strftime('%Y-%m','now'),?)",m.target.id,m.target.revision,m.field,m.index,previous,account,publication);
}
