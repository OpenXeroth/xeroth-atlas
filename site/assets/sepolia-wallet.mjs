export async function proveDestination(wallet, challenge, progress = () => {}) {
  const sign = async () => {
    progress("Choose the wallet account you want to use to be paid in.");
    const [address] = await wallet.request({ method: "eth_requestAccounts" });
    if (typeof address !== "string" || !/^0x[0-9a-f]{40}$/i.test(address))
      throw Error("MetaMask did not share a wallet address.");
    const { message } = await challenge(address);
    const hex = Array.from(new TextEncoder().encode(message), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    progress("Sign the message to confirm this payout address.");
    const signature = await wallet.request({
      method: "personal_sign",
      params: ["0x" + hex, address],
    });
    return { address, signature };
  };
  try {
    return await sign();
  } catch (error) {
    if (
      !/must provide an? (permitted )?Ethereum address|did not share a wallet address/i.test(
        error.message,
      )
    )
      throw error;
  }
  progress("Reconnect your account when MetaMask asks, then sign.");
  await wallet.request({
    method: "wallet_requestPermissions",
    params: [{ eth_accounts: {} }],
  });
  try {
    return await sign();
  } catch (error) {
    if (/must provide an? (permitted )?Ethereum address/i.test(error.message))
      throw Error(
        "MetaMask still has no connected address for this site. Open its connected accounts, allow your account on the current network, then try again.",
      );
    throw error;
  }
}
