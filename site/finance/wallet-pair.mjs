import { getAddress, recoverAddress, Interface, hashMessage } from "ethers";
import { rpc, network } from "./chain.mjs";
import { requireValue } from "./store.mjs";
import { fresh, validSession, limit, audit } from "./owner.mjs";

export function walletMessage(origin, reference, address, nonce, expires, net) {
  return [
    new URL(origin).host +
      " wants you to link this Ethereum address to your Atlas account:",
    address,
    "",
    "Xeroth pays accepted research to this address on " + net.name + ".",
    "",
    "URI: " + origin,
    "Version: 1",
    "Chain ID: " + net.chainId,
    "Nonce: " + nonce,
    "Expiration Time: " + new Date(expires).toISOString(),
    "Request ID: " + reference,
  ].join("\n");
}

export async function verifyWallet(env, challenge, signature) {
  return verifyWalletDigest(env,challenge.address,hashMessage(challenge.message),signature);
}

export async function verifyWalletDigest(env,address,digest,signature) {
  requireValue(
    typeof signature === "string" &&
      /^0x(?:[0-9a-f]{2})*$/i.test(signature) &&
      signature.length <= 16386,
    "The wallet did not supply a valid signature",
  );
  try {
    if (
      getAddress(recoverAddress(digest, signature)) === address
    )
      return;
  } catch {}
  const api = new Interface([
    "function isValidSignature(bytes32,bytes) view returns(bytes4)",
  ]);
  const net = network(env);
  requireValue(
    BigInt(await rpc(net.rpc, "eth_chainId", [])) === BigInt(net.chainId),
    "Wrong network",
  );
  const result = await rpc(net.rpc, "eth_call", [
    {
      to: address,
      data: api.encodeFunctionData("isValidSignature", [
        digest,
        signature,
      ]),
    },
    "latest",
  ]);
  requireValue(
    result.startsWith("0x1626ba7e"),
    "The wallet signature did not match the selected address",
  );
}

/// A new payout address applies to every payment not yet sent; sent payments keep theirs.
export function saveDestination(db, owner, address) {
  const old = db.get("wallet", owner);
  if (old?.address !== address)
    audit(db, owner, old ? "Payout wallet changed from " + old.address : "Payout wallet added");
  return db.put("wallet", owner, { address, verified: Date.now() });
}

function activePair(db, id, origin) {
  const pair = db.get("wallet-pair", id);
  requireValue(
    pair &&
      pair.origin === origin &&
      pair.expires > Date.now() &&
      pair.epoch === (db.get("session-epoch", pair.owner) || 0) &&
      db.get("owner-pair", pair.owner) === id,
    "This wallet connection expired. Return to Atlas and choose Connect wallet again.",
  );
  return pair;
}

export async function walletPair(service, route, req, b, session, digest) {
  const { db, env } = service,
    origin = new URL(req.url).origin;
  const owner = session?.owner;
  if (route === "challenge" || route === "prove") {
    requireValue(
      req.method === "POST" && /^[a-f0-9]{32}$/.test(b.id),
      "Invalid wallet connection",
    );
    const pair = activePair(db, b.id, origin);
    requireValue(
      !pair.signed,
      "The signature was received. Return to Atlas to save the address.",
    );
    limit(db, "wallet-pair:" + b.id, 20, 600000);
    if (route === "challenge") {
      const address = getAddress(b.address);
      if (pair.challenge?.address === address)
        return { message: pair.challenge.message };
      const message = walletMessage(
        origin,
        b.id,
        address,
        crypto.randomUUID().replaceAll("-", ""),
        pair.expires,
        network(env),
      );
      db.put("wallet-pair", b.id, { ...pair, challenge: { message, address } });
      return { message };
    }
    requireValue(pair.challenge, "Choose an address in MetaMask first");
    await verifyWallet(env, pair.challenge, b.signature);
    return service.atomic(() => {
      const current = activePair(db, b.id, origin);
      requireValue(
        !current.signed &&
          current.challenge?.message === pair.challenge.message,
        "Wallet selection changed",
      );
      db.put("wallet-pair", b.id, { ...current, signed: true });
      return { signed: true };
    });
  }
  requireValue(owner, "Sign in to your Atlas account");
  await service.activeAccount(owner);
  requireValue(
    validSession(db, db.get("session", digest)),
    "Sign in to Atlas again",
  );
  const id = db.get("owner-pair", owner),
    previous = id && db.get("wallet-pair", id);
  // After a valid proof the wallet link cannot submit another signature. Give
  // the signed-in owner time to come back to the original tab and confirm.
  const confirmUntil = previous?.signed
    ? previous.expires + 3600000
    : previous?.expires;
  const active =
    previous &&
    previous.origin === origin &&
    confirmUntil > Date.now() &&
    previous.epoch === (db.get("session-epoch", owner) || 0);
  if (route === "status" && req.method === "GET") {
    return active
      ? {
          id,
          expires: confirmUntil,
          address: previous.signed ? previous.challenge.address : null,
        }
      : null;
  }
  requireValue(req.method === "POST", "POST required");
  if (route === "start") {
    limit(db, "wallet-start:" + owner, 12, 600000);
    const id = crypto.randomUUID().replaceAll("-", ""),
      expires = Date.now() + 600000;
    if (previous) db.put("wallet-pair", previous.id, null);
    db.put("wallet-pair", id, {
      id,
      owner,
      origin,
      expires,
      epoch: db.get("session-epoch", owner) || 0,
    });
    db.put("owner-pair", owner, id);
    return { id, expires };
  }
  requireValue(id && id === b.id && active, "Start a new wallet connection");
  if (route === "cancel") {
    db.put("owner-pair", owner, null);
    db.put("wallet-pair", id, null);
    return { cancelled: true };
  }
  requireValue(
    route === "confirm" && fresh(session),
    "Confirm your passkey to save this address",
  );
  requireValue(
    previous.signed && previous.challenge.address === b.address,
    "Check the signed address again",
  );
  return service.atomic(() => {
    db.put("wallet-challenge", owner, null);
    const wallet = saveDestination(db, owner, b.address);
    
    db.put("owner-pair", owner, null);
    db.put("wallet-pair", id, null);
    return wallet;
  });
}
