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
const byId=id=>document.getElementById(id);
const form=byId("atlas-email"),finish=byId("finish"),status=byId("status");
const url=new URL(location.href);
const code=new URLSearchParams(url.hash.slice(1)).get("oobCode");
const context=byId("assistant-request")?{next:"/authorize"+url.search}:
  {task:url.search.slice(1),next:url.searchParams.get("next")};
const password=form.elements.password;
async function send(op,body){
  const r=await fetch("/account/email/"+op,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body)});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Unable to sign in. Please try again.");
  return data;
}
async function submit(button,action){
  button.disabled=true;
  status.textContent="Please wait…";
  try{await action();}
  catch(e){status.textContent=e.message;}
  finally{button.disabled=false;}
}
byId("toggle").onclick=()=>{
  const usePassword=password.disabled;
  byId("current").hidden=password.disabled=!usePassword;
  password.required=usePassword;
  password.value="";
  byId("continue").textContent=usePassword?"Sign in":"Email me a sign-in link";
  byId("toggle").textContent=usePassword?"Forgot password? Use an email link":"Sign in with a password";
  byId("hint").textContent=usePassword?"You can also use an email link to set or change your password.":"Use a link to sign in or create an account. No password needed.";
  status.textContent="";
};
form.onsubmit=e=>{
  e.preventDefault();
  submit(byId("continue"),async()=>{
    const email=form.elements.email.value;
    if(!password.disabled){
      const data=await send("password",{...context,email,password:password.value});
      location.replace(data.next);
    }else{
      await send("send",{...context,email});
      status.textContent="Check your email. Open the latest link in this browser within 30 minutes. You can close this tab.";
    }
  });
};
byId("google")?.addEventListener("click",()=>submit(byId("google"),async()=>{
  const data=await send("begin-google",context);
  sessionStorage.setItem("atlas-google",JSON.stringify(data));
  location.assign("/account/email/google");
}));
if(code){
  history.replaceState(null,"","/account/email");
  byId("choices").hidden=true;
  try{
    const result=await send("check",{code});
    byId("address").textContent=result.email;
    byId("credit").hidden=finish.elements.credit.disabled=result.existing;
    byId("setup").hidden=result.google;
    byId("reset").hidden=!result.existing;
    byId("password-label").textContent=result.existing?"Set or reset my password":"Set a password (optional)";
    byId("confirm").textContent=result.existing?"Sign in":"Create account";
    finish.hidden=false;
  }catch(error){status.textContent=error.message;byId("choices").hidden=false;}
}else if(url.searchParams.has("oobCode")){
  history.replaceState(null,"","/account/email");
  status.textContent="Please request a new link in this browser.";
}
const set=byId("set-password"),newPassword=finish.elements.newpassword;
set.onchange=()=>{
  byId("new").hidden=newPassword.disabled=!set.checked;
  newPassword.required=set.checked;
};
finish.onsubmit=e=>{
  e.preventDefault();
  submit(byId("confirm"),async()=>{
    const result=await send("verify",{code,credit:finish.elements.credit.value,password:set.checked?newPassword.value:undefined});
    location.replace(result.next);
  });
};
}
