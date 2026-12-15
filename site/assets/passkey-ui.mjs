const message=document.getElementById("status");
async function post(route,data) {
  const response=await fetch("/account/passkeys/"+route,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||"Atlas could not complete this request");
  return result;
}
for(const button of document.querySelectorAll("button[data-op],button[data-revoke]")){
  button.addEventListener("click",async()=>{
    button.disabled=true;
    try{
      if(button.dataset.revoke){await post("revoke",{id:button.dataset.revoke});location.reload();return;}
      const operation=button.dataset.op;
      if(operation==="signout"){await post("signout",{});location.reload();return;}
      const {id,options}=await post("options",{operation});
      const registering=operation==="enroll";
      const parse=registering?PublicKeyCredential.parseCreationOptionsFromJSON:PublicKeyCredential.parseRequestOptionsFromJSON;
      if(!parse)throw Error("This browser needs an update to use passkeys.");
      const publicKey=parse.call(PublicKeyCredential,options);
      const credential=registering?await navigator.credentials.create({publicKey}):await navigator.credentials.get({publicKey});
      if(!credential)throw Error("The authenticator did not return a credential.");
      await post("verify",{id,response:credential.toJSON(),label:document.getElementById("device")?.value});
      const task = new URLSearchParams();
      const query = new URLSearchParams(location.search);
      for (const field of ["record","revision","milestone","task_type"]) {
        if (query.has(field)) task.set(field,query.get(field));
      }
      if(registering && query.get("desk")==="assistant-work")task.set("desk","assistant-work");
      const destination = registering ? "/account/passkeys" : query.get("desk")==="assistant-work" ? "/assistant-work" : "/contribute";
      const next=query.get("next");
      if(!registering && next?.startsWith("/authorize?")){location.assign(next);return;}
      location.assign(task.size ? destination+"?"+task : destination);
    }catch(e){message.textContent=e.message;}finally{button.disabled=false;}
  });
}
