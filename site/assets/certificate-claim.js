async function post(action, fields) {
  const res = await fetch("/actions/certificate-" + action, {method:"POST", credentials:"same-origin",
    headers:{accept:"application/json"}, body:new URLSearchParams(fields)});
  const answer=await res.json();
  if (!res.ok) throw new Error(answer.error || "The claim could not be saved.");
  return answer;
}

for (const form of document.querySelectorAll("[data-certificate-claim]")) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const output=form.querySelector("output"), button=form.querySelector("button");
    button.disabled=true;
    try {
      const fields=Object.fromEntries(new FormData(form));
      if (["cancel","screen"].includes(form.dataset.certificateClaim)) {
        await post(form.dataset.certificateClaim,fields);
      } else {
        const wallet=window.ethereum;
        if (!wallet?.request) throw new Error("Open Atlas in a browser connected to your Ethereum wallet.");
        const [address]=await wallet.request({method:"eth_requestAccounts"});
        const claim=await post("prepare",{...fields,wallet:address});
        const network="0x"+BigInt(claim.typed.domain.chainId).toString(16);
        if (BigInt(await wallet.request({method:"eth_chainId"}))!==BigInt(network))
          await wallet.request({method:"wallet_switchEthereumChain",params:[{chainId:network}]});
        output.textContent="Sign the account and wallet link, then the certificate claim.";
        const message="0x"+Array.from(new TextEncoder().encode(claim.message),x=>x.toString(16).padStart(2,"0")).join("");
        const proof=await wallet.request({method:"personal_sign",params:[message,address]});
        const mint=await wallet.request({method:"eth_signTypedData_v4",params:[address,JSON.stringify(claim.typed)]});
        await post("sign",{contribution:fields.contribution,id:claim.id,wallet_signature:proof,mint_signature:mint});
      }
      window.location.reload();
    } catch (error) {
      output.textContent=error.message || "The wallet request was interrupted.";
      button.disabled=false;
    }
  });
}
