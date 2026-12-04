// This module runs in the Cloud Run ledger job. The signer never receives key material.
import { createPublicKey } from "node:crypto";
import {
  computeAddress,
  getBytes,
  hexlify,
  recoverAddress,
  toBeHex,
} from "ethers";

const order =
  0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
export function crc32c(bytes) {
  let check = 0xffffffff;
  for (const byte of bytes) {
    check ^= byte;
    for (let bit = 0; bit < 8; bit++)
      check = (check >>> 1) ^ (check & 1 ? 0x82f63b78 : 0);
  }
  return (check ^ 0xffffffff) >>> 0;
}
function decodeDer(bytes) {
  if (bytes[0] !== 0x30 || bytes[1] !== bytes.length - 2)
    throw Error("Invalid KMS signature envelope");
  let offset = 2;
  function integer() {
    if (bytes[offset++] !== 2) throw Error("Invalid KMS signature integer");
    const length = bytes[offset++],
      value = bytes.subarray(offset, offset + length);
    if (
      !length ||
      length > 33 ||
      value.length !== length ||
      value[0] & 128 ||
      (length > 1 && value[0] === 0 && !(value[1] & 128))
    )
      throw Error("Invalid DER integer");
    offset += length;
    const n = BigInt(hexlify(value));
    if (!n || n >= order) throw Error("ECDSA integer exceeds curve order");
    return n;
  }
  const r = integer(),
    s = integer();
  if (offset !== bytes.length) throw Error("Trailing KMS signature data");
  return { r: toBeHex(r, 32), s: toBeHex(s > order / 2n ? order - s : s, 32) };
}
async function kms(name, action, token, body) {
  const response = await fetch(
    "https://cloudkms.googleapis.com/v1/" + name + action,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok) throw Error("Cloud KMS returned HTTP " + response.status);
  return response.json();
}
export async function kmsSigner(name, token) {
  if (
    !/^projects\/[a-z0-9-]+\/locations\/[a-z0-9-]+\/keyRings\/[\w-]+\/cryptoKeys\/[\w-]+\/cryptoKeyVersions\/[1-9]\d*$/.test(
      name,
    )
  )
    throw Error("Expected a fully versioned asymmetric KMS key");
  const pub = await kms(name, "/publicKey", token);
  if (
    pub.name !== name ||
    pub.algorithm !== "EC_SIGN_SECP256K1_SHA256" ||
    pub.protectionLevel !== "HSM" ||
    crc32c(Buffer.from(pub.pem)) !== Number(pub.pemCrc32c)
  )
    throw Error("Unexpected public KMS key");
  const key = createPublicKey(pub.pem).export({ format: "jwk" });
  if (key.crv !== "secp256k1") throw Error("Wrong signing curve");
  const address = computeAddress(
    hexlify(
      Buffer.concat([
        Buffer.of(4),
        Buffer.from(key.x, "base64url"),
        Buffer.from(key.y, "base64url"),
      ]),
    ),
  );
  return {
    address,
    async signDigest(hash) {
      const input = getBytes(hash);
      if (input.length !== 32) throw Error("Expected a transaction digest");
      const result = await kms(name, ":asymmetricSign", token, {
        digest: { sha256: Buffer.from(input).toString("base64") },
        digestCrc32c: String(crc32c(input)),
      });
      const bytes = Buffer.from(result.signature, "base64");
      if (
        result.name !== name ||
        result.verifiedDigestCrc32c !== true ||
        result.protectionLevel !== "HSM" ||
        crc32c(bytes) !== Number(result.signatureCrc32c)
      )
        throw Error("Invalid KMS response");
      const rs = decodeDer(bytes);
      for (const yParity of [0, 1]) {
        const signature = { ...rs, yParity };
        if (recoverAddress(hash, signature) === address) return signature;
      }
      throw Error(
        "KMS signature does not identify the installed certificate signer",
      );
    },
  };
}
