const form=document.querySelector('form[action="/actions/preview"]');
if(form)form.addEventListener("submit",async event=>{
  event.preventDefault();
  const status=document.getElementById("preview-status");
  if(form.dataset.pending)return;
  form.dataset.pending="yes";
  try{
    const body=new FormData(form);
    body.set("save_preview","yes");
    const r=await fetch(form.action,{method:"POST",body,headers:{accept:"application/json"}});
    const data=await r.json();
    if(!r.ok)throw Error(data.error || "Preview failed. Your files are still selected.");
    location.assign(data.preview_url);
  }catch(error){
    status.textContent=error.message;
    status.focus();
  }finally{delete form.dataset.pending;}
});
