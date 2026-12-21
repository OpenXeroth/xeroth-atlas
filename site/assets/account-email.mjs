const invite=document.getElementById("atlas-invite");
if(invite){
  invite.addEventListener("submit",async event=>{
    event.preventDefault();
    const button=invite.querySelector("button");
    button.disabled=true;
    try{
      const res=await fetch("/account/invite",{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify(Object.fromEntries(new FormData(invite)))});
      const data=await res.json();
      if(!res.ok)throw Error(data.error || "Unable to accept invitation");
      location.assign("/account/passkeys");
    }catch(error){document.getElementById("status").textContent=error.message;}
    finally{button.disabled=false;}
  });
}else{
const u=new URL(location.href),code=u.searchParams.get("mode")==="signIn"&&u.searchParams.get("oobCode");
if(code)history.replaceState(null,"","/account/email");
const form=document.getElementById("atlas-email"),message=document.getElementById("status");
form.elements.email.value=sessionStorage.getItem("atlas-email-signin")||"";
document.getElementById("credit").hidden=!code;form.elements.credit.required=Boolean(code);
if(code)form.querySelector("button").textContent="Verify email and continue";
form.addEventListener("submit",async e=>{
 e.preventDefault();const button=form.querySelector("button");button.disabled=true;
 try{
  const email=form.elements.email.value;
  const r=await fetch("/account/email/"+(code?"verify":"send"),{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({email,credit:form.elements.credit.value,code:code||undefined,task:code?undefined:u.search.slice(1)})});
  const data=await r.json();if(!r.ok)throw Error(data.error||"Email verification unavailable");
  if(code){sessionStorage.removeItem("atlas-email-signin");location.assign("/account/passkeys"+(data.task?"?"+data.task:""));}
  else{sessionStorage.setItem("atlas-email-signin",email);message.textContent="Check your email for the Atlas sign-in link.";}
 }catch(error){message.textContent=error.message;}finally{button.disabled=false;}
});
}
