const status=document.getElementById("status");
const options=JSON.parse(sessionStorage.getItem("atlas-google")||"null");
sessionStorage.removeItem("atlas-google");
if(!options)status.textContent="Return to the sign-in page to start again.";
else{
  const script=document.createElement("script");
  script.src="https://accounts.google.com/gsi/client";
  script.onerror=()=>{status.textContent="Google could not load. Try email instead.";};
  script.onload=()=>{
    google.accounts.id.initialize({client_id:options.client,nonce:options.nonce,auto_select:false,callback:async({credential})=>{
      status.textContent="Checking your account…";
      try{
        const r=await fetch("/account/email/google",{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({credential})});
        const data=await r.json();
        if(!r.ok)throw Error(data.error);
        location.replace("/account/email#oobCode="+data.code);
      }catch(e){status.textContent=e.message;}
    }});
    google.accounts.id.renderButton(document.getElementById("google-button"),{theme:"outline",size:"large",text:"continue_with"});
    status.textContent="";
  };
  document.head.append(script);
}
