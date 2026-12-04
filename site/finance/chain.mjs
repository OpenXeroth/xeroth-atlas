const readOnly = new Set([
  "eth_chainId",
  "eth_call",
  "eth_getTransactionReceipt",
  "eth_getTransactionByHash",
  "eth_getTransactionCount",
  "eth_getBlockByHash",
  "eth_getBlockByNumber",
  "eth_estimateGas",
  "eth_maxPriorityFeePerGas",
]);

export async function rpc(url, method, params) {
  const attempts = readOnly.has(method) ? 2 : 1;
  const payload = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      if (attempt === attempts) throw Error("Network node unavailable");
    }
    if (response?.ok) {
      const result = await response.json();
      if (result.error)
        throw Error(
          "Network node rejected " +
            method +
            ": " +
            (result.error.message || "error"),
        );
      return result.result;
    }
    if (
      response &&
      (attempt === attempts ||
        ![408, 429, 500, 502, 503, 504].includes(response.status))
    )
      throw Error("Network node unavailable (HTTP " + response.status + ")");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
