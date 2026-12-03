// Compiles the canonical Xeroth token from contracts/XerothToken.sol with the pinned solc.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";

const site = fileURLToPath(new URL("../", import.meta.url));
export const SOURCE = path.join(site, "../contracts/XerothToken.sol");

export function compileToken() {
  return compile(SOURCE, "XerothToken");
}

export function compileCertificates() {
  return compile(path.join(site, "../contracts/AtlasCertificates.sol"), "AtlasCertificates");
}

function compile(source, name) {
  const filename = path.basename(source);
  const input = {
    language: "Solidity",
    sources: { [filename]: { content: fs.readFileSync(source, "utf8") } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const output = JSON.parse(
    solc.compile(JSON.stringify(input), {
      import: (p) => ({
        contents: fs.readFileSync(path.join(site, "node_modules", p), "utf8"),
      }),
    }),
  );
  const errors = (output.errors || []).filter((e) => e.severity === "error");
  if (errors.length)
    throw Error(errors.map((e) => e.formattedMessage).join("\n"));
  const c = output.contracts[filename][name];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
}

/// Calendar anniversaries of a UTC genesis time, as the contract requires.
export function anniversaries(genesisSeconds, count) {
  const start = new Date(genesisSeconds * 1000);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setUTCFullYear(start.getUTCFullYear() + i);
    return Math.floor(d.getTime() / 1000);
  });
}
