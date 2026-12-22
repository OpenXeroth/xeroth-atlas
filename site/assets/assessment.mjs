// Poll only while this tab is visible. Never send the items or answers to a third party.
const url=document.querySelector("#waiting").dataset.url;
async function check(){
  if (!document.hidden) {
    try {
      const response=await fetch(url+"&waiting=1",{cache:"no-store"});
      if(response.ok && (await response.json()).waiting===false) return location.replace(url);
    } catch { /* Keep the manual refresh link available when offline. */ }
  }
  setTimeout(check,8000);
}
setTimeout(check,5000);
