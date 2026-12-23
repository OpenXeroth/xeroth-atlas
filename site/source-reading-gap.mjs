import {reviewSeats} from "./paired-review.mjs";
import {listPaperReadings} from "./paper-readings.mjs";
import pack from "../schemas/reading-gap-pack-v1.json" with {type:"json"};
import {canonical,first,insist,sha,sql,words} from "./record.mjs";
import {verifiedSource} from "./source-authority.mjs";
import {passageSources} from "./source-passage.mjs";
export async function readingGapPack(){return {body:pack,sha256:await sha(canonical(pack))};}
const table="recorded_reading_gaps";
const exists=env=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table);
function identity(gap){
  return sha(canonical([gap.paper,gap.kind,...[gap.item,gap.locator].map(s=>s.trim().normalize("NFC").replace(/\s+/gu," "))]));
}
export async function readingGap(env,form,fields){
  if(form.task_type!=="2")return null;
  insist(!form.milestone && fields.mode==="investigation","A paper-reading gap requires its own contribution",422);
  const w=fields.source_passage,paper=(w?.attestation ? await verifiedSource(w.attestation,w.file_sha256) : passageSources[w?.file_sha256])?.paper;
  insist(paper,"Attach the exact caption or passage containing the symbol",422);
  const current=await readingGapPack();
  insist(form.reading_pack_sha256===current.sha256,"Use the fixed paper-reading gap pack",409);
  insist(Object.hasOwn(pack.reasons,form.reading_gap_kind),"Identify a figure-only quantity or an undefined symbol",422);
  const body={protocol:"atlas.reading-gap/1",paper,kind:form.reading_gap_kind,item:words(form.reading_item,"quantity or symbol",350),
    locator:words(form.reading_locator,"figure, panel or location of the symbol",500),search:words(form.reading_search,"specific locations searched and their outcome",2500),
    limit:words(form.reading_limit,"what cannot be inferred",2000),receipt_sha256:fields.source_passage_sha256,
    file_sha256:w.file_sha256,offset:w.offset,quote:w.quote,pack_sha256:current.sha256};
  if(await exists(env))insist(!await first(env,"SELECT 1 FROM recorded_reading_gaps WHERE identity=?",await identity(body)),"This reading gap has already been accepted",409);
  return {...body,sha256:await sha(canonical(body))};
}
export async function acceptReadingGap(env,draft,gap,senior){
  const count=await first(env,`SELECT COUNT(*) AS n FROM ${reviewSeats} WHERE draft=? AND revision=?
    AND commitment IS NOT NULL AND json_extract(body,'$.reading_gap_test.sha256')=?`,draft.id,draft.nonce,gap.sha256);
  insist(count.n===2 && (!senior || JSON.parse(senior.body).reading_gap_test?.sha256===gap.sha256),"Two sealed tests of this exact reading gap are required",409);
  const key=await identity(gap);
  await sql(env,`CREATE TABLE IF NOT EXISTS recorded_reading_gaps(identity TEXT PRIMARY KEY,paper TEXT NOT NULL,publication TEXT UNIQUE NOT NULL REFERENCES publications(id))`).run();
  await sql(env,"CREATE INDEX IF NOT EXISTS reading_gap_papers ON recorded_reading_gaps(paper)").run();
  insist(!await first(env,"SELECT 1 FROM recorded_reading_gaps WHERE identity=?",key),"This reading gap has already been accepted",409);
  return publication=>sql(env,"INSERT INTO recorded_reading_gaps VALUES(?,?,?)",key,gap.paper,publication);
}
export const listReadingGaps=(env,params)=>listPaperReadings(env,params,"gap");
