import { prepareCertificates } from "./contribution-certificates.mjs";
import { recheckClaim } from "./certificate-screening.mjs";
import { getAddress, Interface, recoverAddress, TypedDataEncoder, hashMessage, ZeroAddress } from "ethers";
import { publicAcceptance } from "./acceptance-manifest.mjs";
import { rpc } from "./finance/chain.mjs";
import { hex, insist, sql, first, sha, words } from "./record.mjs";

export const claimTerms = "I am claiming a certificate for my accepted research contribution. It records accepted work and carries no rights in Xeroth, no right to tokens, cash or revenue, and no promise of value.";
const claimType = {Claim:[
  {name:"contribution",type:"bytes32"}, {name:"revision",type:"bytes32"},
  {name:"wallet",type:"address"}, {name:"deadline",type:"uint256"},
]};
const claims = `CREATE TABLE IF NOT EXISTS certificate_claims (
  id TEXT PRIMARY KEY, contribution TEXT NOT NULL REFERENCES contribution_certificates(contribution),
  account TEXT NOT NULL REFERENCES desk_accounts(id), manifest TEXT NOT NULL, origin TEXT NOT NULL,
  chain INTEGER NOT NULL, contract TEXT NOT NULL, wallet TEXT NOT NULL,
  terms_hash TEXT NOT NULL, legal_name TEXT NOT NULL, date_of_birth TEXT, residence TEXT NOT NULL, region TEXT,
  network_country TEXT, network_region TEXT, deadline INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'prepared', wallet_signature TEXT, mint_signature TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`;
/// How long a signed claim stays open: Atlas must record the accepted work and mint within it.
export const claimWindow = 7*24*3600;
export async function prepareClaims(env) {
  await sql(env,claims).run();
  const columns=await sql(env,"PRAGMA table_info(certificate_claims)").all();
  if(!columns.results.some(c=>c.name==="date_of_birth"))await sql(env,"ALTER TABLE certificate_claims ADD COLUMN date_of_birth TEXT").run();
  await sql(env,`CREATE TABLE IF NOT EXISTS certificate_screenings(
    seq INTEGER PRIMARY KEY,claim TEXT NOT NULL REFERENCES certificate_claims(id),receipt TEXT NOT NULL)`).run();
  await sql(env,`CREATE UNIQUE INDEX IF NOT EXISTS active_certificate_claim ON certificate_claims(contribution)
    WHERE status NOT IN ('cancelled','expired')`).run();
}

const display = new Intl.DisplayNames(["en"],{type:"region",fallback:"none"});
function country(raw) {
  const code=String(raw||"").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) && !["ZZ","XX","T1","EU","UN","XA","XB","QO"].includes(code) && display.of(code) ? code : null;
}
/// A real calendar date, as yyyy-mm-dd, from a person who is at least 18 and not impossibly old.
export function birthDate(raw) {
  const text=String(raw||"").trim(), [year,month,day]=text.split("-").map(Number);
  const date=new Date(Date.UTC(year,month-1,day));
  const valid=/^\d{4}-\d\d-\d\d$/.test(text) && date.toISOString().startsWith(text) &&
    year>=1900 && date<=new Date(Date.UTC(new Date().getUTCFullYear()-18,new Date().getUTCMonth(),new Date().getUTCDate()));
  return valid ? text : null;
}
function chainFor(env, mode) {
  const chain=Number(env.CERTIFICATE_CHAIN_ID);
  insist((mode==="test" && env.PREVIEW_KEY && chain===84532) || (mode==="live" && chain===8453),
    "Claims have not opened on this network",409);
  insist(env.CERTIFICATE_CONTRACT && env.CERTIFICATE_RPC,"Certificate network unavailable",503);
  return {chain,contract:getAddress(env.CERTIFICATE_CONTRACT)};
}
function payload(row) {
  const domain={name:"Atlas Research Certificate",version:"1",chainId:row.chain,verifyingContract:row.contract};
  const value={contribution:"0x"+row.contribution,revision:"0x"+row.manifest,wallet:row.wallet,deadline:row.deadline};
  const typed=TypedDataEncoder.getPayload(domain,claimType,value);
  const message=[new URL(row.origin).host+" requests proof of control for an Atlas certificate claim.",row.wallet,"",
    "Atlas account: "+row.account,"Contribution: "+row.contribution,"Acceptance manifest: "+row.manifest,
    "Contributor terms SHA-256: "+row.terms_hash,"URI: "+row.origin,"Chain ID: "+row.chain,
    "Nonce: "+row.id,"Expiration Time: "+new Date(row.deadline*1000).toISOString()].join("\n");
  return {id:row.id,status:row.status,wallet:row.wallet,message,typed};
}

const contractWallet = new Interface(["function isValidSignature(bytes32,bytes) view returns(bytes4)"]);

export async function verifyWalletDigest({chainId,rpcUrl},address,digest,signature) {
  insist(typeof signature === "string" && signature.length <= 16386 &&
    /^0x(?:[0-9a-f]{2})*$/i.test(signature),"The wallet did not supply a valid signature");
  try {
    if (recoverAddress(digest,signature) === address) return;
  } catch {
    // Contract wallets can use signatures that have no ECDSA recovery address.
  }
  insist([84532,8453].includes(chainId),"Unsupported network");
  insist(BigInt(await rpc(rpcUrl,"eth_chainId",[])) === BigInt(chainId),"Wrong network");
  const result=await rpc(rpcUrl,"eth_call",[
    {to:address,data:contractWallet.encodeFunctionData("isValidSignature",[digest,signature])},"latest",
  ]);
  insist(typeof result === "string" && result.startsWith("0x1626ba7e"),
    "The wallet signature did not match the selected address");
}

export async function claimAction(req,env,account,action,input) {
  insist(account && !account.agentTarget && account.role!=="mission_reader","Use your contributor account",403);
  insist(hex(input.contribution),"Invalid certificate contribution");
  await prepareCertificates(env);
  const owed=await first(env,"SELECT mode FROM contribution_certificates WHERE contribution=? AND account=?",input.contribution,account.id);
  insist(owed,"Unknown certificate contribution",404);
  const receipt=action==="cancel" ? null : await publicAcceptance(env,input.contribution);
  insist(!receipt?.proofAwardOnHold,"The archived proof lacks prior target qualification for a proving certificate",409);
  const net=chainFor(env,owed.mode);
  await prepareClaims(env);
  const now=Math.floor(Date.now()/1000);
  const key=[input.contribution,account.id];
  if (action==="prepare") {
    insist(input.terms==="yes","Accept the contributor terms");
    let wallet;
    try {wallet=getAddress(input.wallet);} catch {insist(false,"Supply your wallet address");}
    insist(wallet!==ZeroAddress,"Supply your wallet address");
    const legalName=words(input.legal_name,"legal name",200);
    const dateOfBirth=birthDate(input.date_of_birth);
    insist(dateOfBirth,"Supply your date of birth as year-month-day");
    const residence=country(input.residence);
    insist(residence,"Supply your country of residence");
    const region=String(input.region||"").trim().toUpperCase();
    insist(!region || /^[A-Z0-9-]{1,12}$/.test(region),"Invalid residence region");
    insist(!receipt.manifest.proofs.length || receipt.manifest.kernel_replay?.checks.length,
      "Proof toolchain evidence must be reviewed before claim",409);
    const id=crypto.randomUUID(), terms=await sha(claimTerms), origin=new URL(req.url).origin;
    const result=await env.DB.batch([
      sql(env,"UPDATE certificate_claims SET status='expired' WHERE contribution=? AND account=? AND deadline<=? AND status IN ('prepared','awaiting_screening','ready_to_mint')",...key,now),
      sql(env,`INSERT INTO certificate_claims(id,contribution,account,manifest,origin,chain,contract,wallet,terms_hash,
        legal_name,date_of_birth,residence,region,network_country,network_region,deadline) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT DO NOTHING`,id,...key,receipt.digest,origin,net.chain,net.contract,wallet,terms,legalName,dateOfBirth,residence,region||null,
        country(req.cf?.country),req.cf?.regionCode||null,now+claimWindow),
      sql(env,"SELECT * FROM certificate_claims WHERE contribution=? AND account=? AND status NOT IN ('expired','cancelled')",...key),
    ]);
    const row=result[2].results[0];
    insist(row && row.status==="prepared" && row.wallet===wallet && row.legal_name===legalName && row.date_of_birth===dateOfBirth && row.residence===residence &&
      row.region===(region||null) && row.manifest===receipt.digest && row.origin===origin && row.terms_hash===terms &&
      row.chain===net.chain && row.contract===net.contract,"A claim already exists. Inspect it before preparing another.",409);
    return payload(row);
  }
  const row=await first(env,"SELECT * FROM certificate_claims WHERE id=? AND contribution=? AND account=?",input.id,...key);
  insist(row,"Unknown claim",404);
  if (action==="cancel") {
    const change=await sql(env,"UPDATE certificate_claims SET status='cancelled' WHERE id=? AND status IN ('prepared','awaiting_screening','ready_to_mint','cancelled')",row.id).run();
    insist(change.meta.changes,"This claim can no longer be cancelled",409);
    return {id:row.id,status:"cancelled"};
  }
  if(action==="screen") {
    insist(["awaiting_screening","ready_to_mint"].includes(row.status),"Claim is not awaiting screening",409);
    return recheckClaim(env,row.id);
  }
  insist(action==="sign","Unknown claim action",404);
  insist(row.deadline>now && row.chain===net.chain && row.contract===net.contract &&
    row.origin===new URL(req.url).origin && row.terms_hash===await sha(claimTerms),"Claim expired or its terms changed",409);
  if(["awaiting_screening","ready_to_mint"].includes(row.status) && row.wallet_signature===input.wallet_signature && row.mint_signature===input.mint_signature)
    return {id:row.id,status:row.status};
  insist(row.status==="prepared","This claim is no longer awaiting a signature",409);
  const data=payload(row);
  const chain={chainId:row.chain,rpcUrl:env.CERTIFICATE_RPC};
  await verifyWalletDigest(chain,row.wallet,hashMessage(data.message),input.wallet_signature);
  const types={Claim:data.typed.types.Claim};
  const mintDigest=TypedDataEncoder.hash(data.typed.domain,types,data.typed.message);
  await verifyWalletDigest(chain,row.wallet,mintDigest,input.mint_signature);
  const results=await env.DB.batch([
    sql(env,`UPDATE certificate_claims SET status='awaiting_screening',wallet_signature=?,mint_signature=?,
      network_country=?,network_region=? WHERE id=? AND status='prepared' AND deadline>unixepoch()`,
      input.wallet_signature,input.mint_signature,country(req.cf?.country),req.cf?.regionCode||null,row.id),
    sql(env,"SELECT status,wallet_signature,mint_signature FROM certificate_claims WHERE id=?",row.id),
  ]);
  const stored=results[1].results[0];
  insist(stored?.status==="awaiting_screening" && stored.wallet_signature===input.wallet_signature && stored.mint_signature===input.mint_signature,
    "Claim changed before signature was saved",409);
  return recheckClaim(env,row.id);
}

export async function claimStatuses(env,account) {
  await prepareClaims(env);
  const rows=await sql(env,`SELECT id,contribution,wallet,status,deadline FROM certificate_claims
    WHERE account=? AND status NOT IN ('cancelled','expired') ORDER BY created_at DESC`,account.id).all();
  // The latest screening of each claim, to tell the claimant plainly where it stands.
  const latest=await sql(env,`SELECT claim,receipt FROM certificate_screenings WHERE seq IN
    (SELECT max(seq) FROM certificate_screenings GROUP BY claim)`).all();
  const receipts=new Map(latest.results.map(r=>[r.claim,JSON.parse(r.receipt)]));
  const now=Date.now()/1000;
  return new Map(rows.results.map(row=>{
    // A claim nobody finished before its deadline is expired, so the certificate is owed again.
    const lapsed=["prepared","awaiting_screening","ready_to_mint"].includes(row.status) && row.deadline<=now;
    const x=receipts.get(row.id);
    // Atlas lacking a sanctions list is not the claimant's doing. A match is never named here.
    const screening=lapsed || row.status==="prepared" ? null
      : row.status!=="awaiting_screening" ? "cleared"
      : !x ? null
      : x.territory==="territory_hold" || x.name==="possible-match" || x.wallet==="possible-match" ? "held"
      : x.name==="unavailable" || x.wallet==="unavailable" ? "waiting_on_atlas" : "held";
    return [row.contribution,{...row,status:lapsed?"expired":row.status,screening,waiting_on_atlas:screening==="waiting_on_atlas"}];
  }));
}

/// One plain sentence on how a claim stands: the screening result, then the minting state once cleared.
export function claimProgress(claim,tx) {
  const result={cleared:"Screening result: cleared.",waiting_on_atlas:"Screening result: waiting on Atlas, because a sanctions list is unavailable.",
    held:"Screening result: held for review."}[claim.screening];
  const minting=claim.status==="minted" ? "Minted"+(tx?.tx_hash?": see the transaction link below.":".")
    : claim.status==="ready_to_mint" ? "Waiting for the next minting run."
    : claim.status==="broadcasting" ? "Minting is under way." : "";
  return [result||(claim.status==="awaiting_screening"?"Awaiting screening.":""),minting].filter(Boolean).join(" ");
}
