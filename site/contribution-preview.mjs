import {esc,form,heading,hidden,link,page,dl} from "./views.mjs";
import {hex,insist} from "./record.mjs";
const lifetime=86400;
export async function savePreview(env,owner,input,result){
  const id=crypto.randomUUID();
  const {milestone,artifacts,...rest}=result.public_fields;
  const summary={title:rest.title,finding:rest.body||rest.statement,method:rest.method,limits:rest.limits,assistance:rest.assistance};
  const files=Object.keys(input).filter(k=>/^attachment[1-6]_text$/.test(k) && input[k]).map(k=>({
    name:input[k.replace("_text","_name")] || k,first:input[k].split(/\r?\n/,2).join("\n").slice(0,200)
  }));
  const saved={input,preview:result.preview,summary,milestone:milestone?.id,artifacts,files,expires:Math.floor(Date.now()/1000)+lifetime};
  await env.STAGING.put("submission-previews/"+owner+"/"+id,JSON.stringify(saved));
  return id;
}
export async function savedPreview(env,owner,id){
  insist(owner && typeof id==="string" && /^[a-f0-9-]{36}$/.test(id),"Sign in to open this preview",403);
  const obj=await env.STAGING.get("submission-previews/"+owner+"/"+id);
  const saved=obj && await obj.json();
  insist(saved && saved.expires>Math.floor(Date.now()/1000) && hex(saved.preview),"This preview expired. Open the contribution desk to prepare another.",410);
  return saved;
}
export function previewPage(id,s){
  return page("Contribution preview",heading("Review your contribution")+dl(Object.fromEntries(Object.entries(s.summary).filter(([,v])=>v)))+
    (s.files.length?"<h2>Attached files</h2>"+s.files.map(f=>"<p>"+esc(f.name)+"</p><pre>"+esc(f.first)+"</pre>").join(""):"")+
    form("submit",hidden("saved_preview",id)+"<label><input required type=checkbox name=attest value=yes> I can share the prose under CC BY 4.0 and code and proofs under Apache-2.0.</label>","Submit for review")+
    link("/contribute","Contribution desk"),200,{"cache-control":"private,no-store"});
}
