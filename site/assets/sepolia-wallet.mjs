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
