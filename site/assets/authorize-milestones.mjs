const form=document.getElementById("assist-consent");
async function post(path,body){
  const r=await fetch("/account/passkeys/"+path,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Authorization failed");
  return data;
}
form.addEventListener("submit",async e=>{
  e.preventDefault();
  const button=form.querySelector("button");
  button.disabled=true;
  try{
    const {id,options}=await post("options",{operation:"milestone-consent"});
    const credential=await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)});
    await post("verify",{id,response:credential.toJSON()});
    location.reload();
  }catch(error){document.getElementById("status").textContent=error.message;}
  finally{button.disabled=false;}
});
