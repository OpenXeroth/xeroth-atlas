// Words in quotation marks are presented as somebody's words. A mission proposal gives the source of each one when it is sent.
// In any other work a program looks for them in the arXiv versions that the work names. The author and the reviewers see what
// it found. It settles nothing by itself.
import {stagedAttachment} from "./attachments.mjs";
import {byCheckers} from "./proof-admission.mjs";
import {compared,differs,doubtful,exceptFor,letters,marks,sourceText,whole} from "./quotations.mjs";
import {Failure,first,sql} from "./record.mjs";

const table="CREATE TABLE IF NOT EXISTS quoted_words(draft TEXT NOT NULL,revision TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(draft,revision))";
const version=/\b(?:[a-z-]+(?:\.[A-Z]{2})?\/\d{7}|\d{4}\.\d{4,5})v\d+\b/g;
const strings=v=>typeof v==="string"?[v]:v && typeof v==="object"?Object.values(v).flatMap(strings):[];
const most=20,papers=3,patience=12000;
const decode=b=>new TextDecoder().decode(b);

export async function quotedWords(env,row,p,fetcher=fetch){
  // The quotations of a task from the map are compared when it is sent. Nobody reads the text beside a proof that the checkers settle.
  if(p.mode==="mission" || p.quotations || p.job || byCheckers(p))return [];
  await sql(env,table).run();
  const held=await first(env,"SELECT body FROM quoted_words WHERE draft=? AND revision=?",row.id,row.nonce);
  if(held)return JSON.parse(held.body);
  const said=[p.title,p.body,p.method,p.limits,p.next_inference,p.error_report?.argument,p.error_report?.statement,...strings(p.gap?.evidence)].filter(Boolean);
  const stored=p.target?.id && await first(env,"SELECT body FROM revisions WHERE id=? AND revision=?",p.target.id,p.target.revision),target=stored?JSON.parse(stored.body).content:{};
  // The words of the task, of the record it answers and of the author's own files are not a quotation from a paper.
  const {owner}=await first(env,"SELECT owner FROM drafts WHERE id=?",row.id);
  const files=await Promise.all((p.artifacts||[]).map(a=>stagedAttachment(env,owner,a).then(decode,e=>{if(e instanceof Failure)return "";throw e;})));
  const known=compared([...strings(target),...strings(p.milestone),p.error_report?.quote,p.claim_check?.statement,...files].filter(Boolean).join("\n"),false);
  const words=[...new Set(said.flatMap(t=>[...t.matchAll(marks)].map(m=>(m[1]||m[2]).trim())))].filter(q=>letters(q).length>=20 && !whole(known(q))).slice(0,most).map(text=>({text}));
  const named=[...new Set([p.source,p.locator,p.sources_opened,...said,...strings(p.milestone?.pack?.body?.sources),target.source,target.locator].join("\n").match(version)||[])].slice(0,papers);
  let passing=false;
  if(words.length && named.length){
    if(env.INTAKE_LIMIT && !(await env.INTAKE_LIMIT.limit({key:"source:quotations"})).success)return words.map(w=>({...w,check:"not compared yet"}));
    const unread=[];
    for(const paper of named){
      const open=words.filter(w=>w.check!=="found" || w.apart || w.left_out);
      if(!open.length)break;
      const source="https://arxiv.org/abs/"+paper;
      let text=null;
      try{text=await sourceText(env,source,(url,o)=>fetcher(url,{...o,signal:AbortSignal.timeout(patience)}));}
      catch(e){passing||=!(e instanceof Failure) || e.status>=500;}
      if(!text){unread.push(paper);continue;}
      const read=compared(text.text,text.tex,text.references);
      for(const w of open){
        const r=read(w.text);
        // The paper that prints every word and number, or else the first that comes near.
        if(whole(r) || r.check==="found" && w.check!=="found"){for(const k of ["apart","left_out","changed"])delete w[k];Object.assign(w,{check:"found",source,...doubtful(r)});}
        else if(r.changed.length && !w.source)Object.assign(w,{check:"changed",source,changed:r.changed});
        else if(r.check==="formulas only" && !w.check)w.check=r.check;
      }
    }
    for(const w of words)if(!w.check)Object.assign(w,unread.length?{check:"source text not available",looked_in:unread}:{check:"not found",looked_in:named});
  }else for(const w of words)w.check="no source named";
  // A source that did not answer today is asked again.
  if(passing)return words;
  await sql(env,"INSERT OR IGNORE INTO quoted_words(draft,revision,body) VALUES(?,?,?)",row.id,row.nonce,JSON.stringify(words)).run();
  return JSON.parse((await first(env,"SELECT body FROM quoted_words WHERE draft=? AND revision=?",row.id,row.nonce)).body);
}

const SAYS={found:w=>"printed in "+w.source+exceptFor(w),changed:w=>"NOT PRINTED LIKE THIS. "+w.source+" has "+differs(w.changed),"not found":w=>"NOT FOUND in arXiv "+w.looked_in.join(", ")+". Find the work that prints them. If there is none, this is a misquotation",
  "formulas only":()=>"mostly formulas, so a program can't compare them. Open the source","source text not available":w=>"not compared, because Atlas could not read arXiv "+w.looked_in.join(", ")+". Open it and compare the words",
  "no source named":()=>"not compared, because the submission names no arXiv version. Find the work that prints them","not compared yet":()=>"not compared yet. Open the source and compare the words"};
export const quotedLines=words=>words.length?["WORDS IN QUOTATION MARKS (a program looked for them in the arXiv versions that the submission names. It compares words and numbers, but not formulas and symbols. A match shows only that the paper prints them)",
  ...words.map((w,i)=>(i+1)+". “"+w.text+"”: "+SAYS[w.check](w)+".")]:[];
