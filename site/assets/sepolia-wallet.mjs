// A wallet can accept network registration without selecting the network.
export async function selectBaseSepolia(wallet) {
  const chainId = "0x14a34";
  const selected = async () =>
    BigInt(await wallet.request({ method: "eth_chainId" })) === 84532n;
  if (await selected()) return;
  const switchChain = () =>
    wallet.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId }],
    });
  try {
    await switchChain();
  } catch (error) {
    if (error?.code !== 4902 && error?.data?.originalError?.code !== 4902)
      throw error;
    await wallet.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: "Base Sepolia",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: ["https://sepolia.base.org"],
          blockExplorerUrls: ["https://sepolia.basescan.org"],
        },
      ],
    });
    if (!(await selected())) await switchChain();
  }
  if (!(await selected())) throw Error("Select Base Sepolia in your wallet");
}

// Proving an address signs a message scoped to Atlas and Base Sepolia. It has no
// on-chain operation. Changing the active network here can drop mobile account
// permissions between choosing the address and signing its challenge.
export async function proveDestination(wallet, challenge, progress = () => {}) {
  const sign = async () => {
    progress("Choose the wallet account you want to use for withdrawals.");
    const [address] = await wallet.request({ method: "eth_requestAccounts" });
    if (typeof address !== "string" || !/^0x[0-9a-f]{40}$/i.test(address))
      throw Error("MetaMask did not share a wallet address.");
    const { message } = await challenge(address);
    const hex = Array.from(new TextEncoder().encode(message), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    progress("Sign the message to confirm this withdrawal address.");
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
