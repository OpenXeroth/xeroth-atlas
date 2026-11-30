// Direct payment for research: Xeroth posts paid tasks, a researcher takes one on and Atlas
// commits the fee on-chain, and accepted work is paid from the treasury to the researcher's wallet.
// Xeroth holds nothing for anyone; the token contract is the record of commitments and payments.
import { Wallet, getAddress, hexlify, keccak256, randomBytes } from "ethers";
import { requireValue, units } from "./store.mjs";
import { network, token, rpc, call, finalReceipt } from "./chain.mjs";
import { screenName } from "./screening.mjs";
import { audit, ownedRows } from "./owner.mjs";
import { available } from "./incidents.mjs";
import { sha } from "../record.mjs";

export const ROLES = [
  "reader",
  "referee",
  "second-referee",
  "design",
  "milestone",
  "publication",
];
const REFEREES = ["referee", "second-referee"];
const BATCH = 100;
const country = (c) => typeof c === "string" && /^[A-Z]{2}$/.test(c);
export const supported = (env) =>
  new Set(String(env.SUPPORTED_COUNTRIES || "GB").split(","));

// ----- researcher declaration and eligibility -----

export async function declare(service, owner, b) {
  const { db, env } = service;
  const legalName = String(b.legalName || "").trim();
  const workCountries = [...new Set(b.workCountries || [])];
  requireValue(
    legalName.length >= 2 && legalName.length <= 200,
    "Enter your legal name",
  );
  requireValue(country(b.residence), "Choose the country where you live");
  requireValue(
    workCountries.length >= 1 &&
      workCountries.length <= 10 &&
      workCountries.every(country),
    "Choose the countries where you will do the work",
  );
  const screening = await screenName(env, legalName);
  const old = db.get("declaration", owner);
  const record = db.put("declaration", owner, {
    owner,
    legalName,
    residence: b.residence,
    workCountries,
    screening:
      old?.legalName === legalName && old.screening?.decision
        ? { ...screening, decision: old.screening.decision }
        : screening,
    updated: Date.now(),
  });
  audit(db, owner, "Updated payment declaration");
  return record;
}

export function eligibility(service, owner) {
  const { db, env } = service;
  const d = db.get("declaration", owner);
  if (!d) return "Complete your payment declaration";
  const ok = supported(env);
  if (!ok.has(d.residence) || !d.workCountries.every((c) => ok.has(c)))
    return "Paid tasks are not yet available for your country";
  if (d.screening.result !== "clear" && d.screening.decision !== "clear")
    return d.screening.decision === "confirmed"
      ? "Xeroth cannot pay this account"
      : "Your declaration is being reviewed";
  if (!available(db, owner)) return "Atlas account unavailable";
  return null;
}

// ----- paid tasks -----

export async function postTask(service, b) {
  const { db, env } = service;
  requireValue(
    typeof b.id === "string" && /^[a-z0-9-]{8,80}$/.test(b.id),
    "Task id: 8 to 80 lowercase letters, digits or hyphens",
  );
  requireValue(ROLES.includes(b.role), "Unknown task role");
  const head = await env.DB.prepare("SELECT revision FROM heads WHERE id=?")
    .bind(b.target)
    .first();
  requireValue(
    head && head.revision === b.revision,
    "Unknown approved target revision",
  );
  const terms = b.terms || {};
  for (const k of ["deliverable", "standard", "dispute"])
    requireValue(
      typeof terms[k] === "string" && terms[k].trim().length >= 10,
      "State the task's " + k,
    );
  for (const k of ["submitBy", "reviewBy", "payBy"])
    requireValue(
      Number.isSafeInteger(terms[k]) && terms[k] > Date.now(),
      "Set a future " + k + " time",
    );
  requireValue(
    terms.submitBy <= terms.reviewBy && terms.reviewBy <= terms.payBy,
    "Deadlines must run submission, review, payment",
  );
  const places = b.places ?? 1;
  requireValue(
    Number.isSafeInteger(places) && places >= 1 && places <= 1000,
    "Places must be 1 to 1000",
  );
  if (b.role === "second-referee")
    requireValue(
      ["consequential", "disagreement", "sample"].includes(b.reviewReason),
      "Record the reason for a second referee",
    );
  if (b.role === "milestone")
    requireValue(
      typeof b.milestone === "string" && b.milestone.length <= 200,
      "Name the mission milestone",
    );
  let publication;
  if (b.role === "publication") {
    const doi = String(b.doi || "")
      .trim()
      .toLowerCase();
    const study = await env.DB.prepare(
      "SELECT id FROM drafts WHERE id=? AND status='accepted' AND publication IS NOT NULL",
    )
      .bind(String(b.study || ""))
      .first();
    requireValue(
      study && /^10\.\d{4,9}\/[^\s]{1,200}$/.test(doi) && b.peerReviewed === true,
      "Confirm the journal peer review, DOI and accepted originating Atlas study",
    );
    publication = { study: study.id, doi };
  }
  const task = {
    id: b.id,
    role: b.role,
    target: b.target,
    revision: b.revision,
    units: String(units(String(b.units))),
    places,
    terms: {
      deliverable: terms.deliverable.trim(),
      standard: terms.standard.trim(),
      dispute: terms.dispute.trim(),
      submitBy: terms.submitBy,
      reviewBy: terms.reviewBy,
      payBy: terms.payBy,
      cash: typeof terms.cash === "string" ? terms.cash.slice(0, 300) : null,
    },
    ...(b.milestone ? { milestone: b.milestone } : {}),
    ...(b.reviewReason ? { reviewReason: b.reviewReason } : {}),
    ...(publication || {}),
    status: "open",
    posted: Date.now(),
  };
  task.termsHash = await sha(JSON.stringify(task.terms) + task.units);
  return service.atomic(() => {
    const old = db.get("task", task.id);
    if (old) {
      requireValue(old.termsHash === task.termsHash, "Task terms differ");
      return old;
    }
    if (publication)
      for (const v of [publication.study, publication.doi])
        requireValue(
          !db.get("publication-bonus", v),
          "This study or publication already has a bonus",
        );
    if (publication)
      for (const v of [publication.study, publication.doi])
        db.put("publication-bonus", v, task.id);
    return db.put("task", task.id, task);
  });
}

const live = (c) => !["cancelled", "cancelling"].includes(c.status);
function taken(db, taskId) {
  return db
    .all("claim", "AND json_extract(value,'$.task')=?", taskId)
    .filter(live).length;
}

export function openTasks(db) {
  const now = Date.now();
  return db
    .all("task", "AND json_extract(value,'$.status')='open'")
    .filter((t) => t.terms.submitBy > now)
    .map((t) => ({ ...t, remaining: t.places - taken(db, t.id) }))
    .filter((t) => t.remaining > 0);
}

// ----- taking on, withdrawing and submitting -----

export async function take(service, owner, b) {
  const { db, env } = service;
  requireValue(network(env).token && env.PAYER_ADDRESS, "Payments are not enabled");
  const problem = eligibility(service, owner);
  requireValue(!problem, problem);
  const wallet = db.get("wallet", owner);
  requireValue(wallet?.address, "Connect the wallet you will be paid in");
  return service.atomic(() => {
    const task = db.get("task", b.task);
    requireValue(task?.status === "open", "This task is not open");
    requireValue(task.terms.submitBy > Date.now(), "This task has closed");
    requireValue(
      b.termsHash === task.termsHash,
      "The task terms changed; read them again",
    );
    const mine = db.get("claim-of", task.id + ":" + owner);
    if (mine) {
      const existing = db.get("claim", mine);
      if (live(existing)) return existing;
    }
    requireValue(taken(db, task.id) < task.places, "This task has been taken");
    const id = hexlify(randomBytes(32));
    db.put("claim-of", task.id + ":" + owner, id);
    audit(db, owner, "Took on paid task " + task.id);
    service.kick();
    return db.put("claim", id, {
      id,
      task: task.id,
      role: task.role,
      owner,
      units: task.units,
      termsHash: task.termsHash,
      walletAtTake: wallet.address,
      status: "committing",
      created: Date.now(),
    });
  });
}

export function withdraw(service, owner, b) {
  const { db } = service;
  return service.atomic(() => {
    const c = db.get("claim", b.claim);
    requireValue(c?.owner === owner, "Unknown task");
    requireValue(
      c.status === "committed",
      "This task can no longer be given up",
    );
    service.kick();
    return db.put("claim", c.id, { ...c, status: "cancelling", reason: "withdrawn" });
  });
}

export async function submit(service, owner, b) {
  const { db, env } = service;
  const c = db.get("claim", b.claim);
  requireValue(c?.owner === owner, "Unknown task");
  requireValue(c.status === "committed", "Submit only after the fee is committed");
  const task = db.get("task", c.task);
  requireValue(task.terms.submitBy > Date.now(), "The submission deadline has passed");
  requireValue(
    country(b.workCountry),
    "Confirm the country where you did the work",
  );
  requireValue(
    supported(env).has(b.workCountry),
    "Paid work is not yet available for that country",
  );
  const draft = await env.DB.prepare(
    "SELECT id,owner,nonce,status,proposal FROM drafts WHERE id=?",
  )
    .bind(String(b.draft || ""))
    .first();
  requireValue(draft, "Unknown submission");
  const proposal = JSON.parse(draft.proposal);
  requireValue(
    proposal.target?.id === task.target &&
      proposal.target?.revision === task.revision,
    "That submission is for a different record",
  );
  requireValue(
    REFEREES.includes(task.role)
      ? draft.owner !== owner
      : draft.owner === owner,
    REFEREES.includes(task.role)
      ? "Referees review someone else's submission"
      : "Submit your own work for this task",
  );
  return service.atomic(() => {
    const current = db.get("claim", c.id);
    requireValue(current.status === "committed", "Already submitted");
    if (!db.get("declaration", owner).workCountries.includes(b.workCountry))
      audit(db, owner, "Declared work country corrected at submission");
    return db.put("claim", c.id, {
      ...current,
      status: "submitted",
      draft: draft.id,
      draftRevision: draft.nonce,
      workCountry: b.workCountry,
      submitted: Date.now(),
    });
  });
}

// ----- approval by the research operator -----

export async function approve(service, b) {
  const { db, env } = service;
  const c = db.get("claim", b.claim);
  requireValue(c, "Unknown task");
  if (["approved", "paying", "paid"].includes(c.status)) return c;
  requireValue(c.status === "submitted", "Nothing submitted for this task");
  const task = db.get("task", c.task);
  const draft = await env.DB.prepare(
    "SELECT id,owner,nonce,status,publication,proposal FROM drafts WHERE id=?",
  )
    .bind(c.draft)
    .first();
  requireValue(
    draft && draft.nonce === c.draftRevision,
    "The submission changed after it was submitted for this task",
  );
  const proposal = JSON.parse(draft.proposal);
  if (task.role === "design")
    requireValue(
      proposal.mode === "mission" && proposal.origin !== "scout",
      "External mission design required",
    );
  if (task.role === "milestone")
    requireValue(
      proposal.milestone && proposal.milestone === task.milestone,
      "Submission must name the task's milestone",
    );
  if (task.role === "publication")
    requireValue(
      draft.id === task.study && draft.status === "accepted",
      "Publication bonus must name its accepted originating study",
    );
  let assessment;
  if (task.reviewReason === "sample") {
    assessment = db.get("sample-report", c.id);
    requireValue(
      assessment &&
        assessment.owner === c.owner &&
        draft.owner !== c.owner &&
        assessment.publication === draft.publication &&
        assessment.revision === draft.nonce,
      "The referee must submit a report on the pinned publication",
    );
  } else if (REFEREES.includes(task.role)) {
    const other = db
      .all("claim", "AND json_extract(value,'$.draft')=?", draft.id)
      .filter((o) => o.id !== c.id && REFEREES.includes(o.role) && live(o));
    requireValue(
      other.every((o) => o.owner !== c.owner),
      "Referees must be different people",
    );
    assessment = await env.DB.prepare(
      "SELECT id,body FROM assessments WHERE draft=? AND proposal_sha=? AND reviewer=? ORDER BY rowid DESC LIMIT 1",
    )
      .bind(draft.id, draft.nonce, c.owner)
      .first();
    requireValue(
      assessment && JSON.parse(assessment.body).basis !== "self",
      "This referee must have assessed the submitted revision",
    );
  } else {
    requireValue(
      draft.status === "accepted" && draft.publication,
      "Accepted revision required",
    );
    assessment = await env.DB.prepare(
      "SELECT id,reviewer,body FROM assessments WHERE draft=? AND proposal_sha=? ORDER BY rowid DESC LIMIT 1",
    )
      .bind(draft.id, draft.nonce)
      .first();
    requireValue(
      assessment &&
        assessment.reviewer !== c.owner &&
        JSON.parse(assessment.body).basis !== "self",
      "Independent assessment required",
    );
  }
  // The approval is written to the research database first and delivered once.
  await env.DB.prepare(
    `INSERT OR IGNORE INTO research_award_outbox
    (award,beneficiary,units,role,revision,assessment,publication) VALUES(?,?,?,?,?,?,?)`,
  )
    .bind(c.id, c.owner, c.units, c.role, draft.nonce, assessment.id, draft.publication)
    .run();
  return deliverApproval(service, c.id);
}

export async function deliverApproval(service, id) {
  const { db, env } = service;
  const record = await env.DB.prepare(
    "SELECT * FROM research_award_outbox WHERE award=?",
  )
    .bind(id)
    .first();
  requireValue(record, "Approval instruction unavailable");
  const claim = service.atomic(() => {
    const c = db.get("claim", id);
    requireValue(
      c &&
        c.owner === record.beneficiary &&
        c.units === record.units &&
        c.draftRevision === record.revision,
      "Approval terms differ from the task",
    );
    if (c.status !== "submitted") return c;
    service.kick();
    return db.put("claim", id, {
      ...c,
      status: "approved",
      assessment: record.assessment,
      approved: Date.now(),
    });
  });
  if (!record.delivered)
    await env.DB.prepare(
      "UPDATE research_award_outbox SET delivered=1 WHERE award=?",
    )
      .bind(id)
      .run();
  return claim;
}

export function reject(service, b) {
  const { db } = service;
  requireValue(
    typeof b.reason === "string" && b.reason.trim().length >= 8,
    "Record the reason",
  );
  return service.atomic(() => {
    const c = db.get("claim", b.claim);
    requireValue(c?.status === "submitted", "Nothing submitted for this task");
    service.kick();
    return db.put("claim", c.id, {
      ...c,
      status: "cancelling",
      reason: "rejected: " + b.reason.trim(),
    });
  });
}

// ----- settlement: one transaction in flight, batched, journalled before broadcast -----

const ACTIONS = {
  commit: { from: "committing", event: "Committed", to: "committed" },
  pay: { from: "approved", event: "Paid", to: "paid" },
  cancel: { from: "cancelling", event: "Cancelled", to: "cancelled" },
};

function claimsIn(db, status, limit = BATCH) {
  return db.sql
    .exec(
      "SELECT value FROM objects WHERE kind='claim' AND json_extract(value,'$.status')=? AND json_extract(value,'$.inFlight') IS NULL ORDER BY rowid LIMIT ?",
      status,
      limit,
    )
    .toArray()
    .map((r) => JSON.parse(r.value));
}

function halt(service, reason) {
  service.db.put("settlement", "halt", { reason, at: Date.now() });
  return { halted: reason };
}

/// Runs from the Durable Object alarm. Returns true when it should run again soon.
export async function settle(service) {
  const { db, env } = service;
  const n = network(env);
  if (!env.PAYER_KEY || !n.token) return false;
  if (db.get("settlement", "halt")) return false;
  const signer = new Wallet(env.PAYER_KEY);
  requireValue(
    signer.address === getAddress(env.PAYER_ADDRESS),
    "Payer key does not match PAYER_ADDRESS",
  );
  for (const mined of db.all("settlement-mined")) {
    await follow(service, mined, signer);
    if (db.get("settlement", "halt")) return false;
  }
  const current = db.get("settlement", "current");
  // Claims in a transaction sent before in-flight marking existed are marked now.
  if (current)
    service.atomic(() => {
      for (const id of current.ids) {
        const c = db.get("claim", id);
        if (c && !c.inFlight && c.status === ACTIONS[current.kind].from)
          db.put("claim", id, { ...c, inFlight: current.hash });
      }
    });
  if (current && (await follow(service, current, signer)) !== "mined") return true;
  lapse(service);
  for (const kind of ["cancel", "pay", "commit"]) {
    const batch = await prepare(service, kind);
    if (batch.length) {
      await send(service, kind, batch, signer);
      return true;
    }
  }
  return db.all("settlement-mined").length > 0;
}

function lapse(service) {
  const { db } = service;
  const now = Date.now();
  service.atomic(() => {
    for (const c of claimsIn(db, "committed", 1000)) {
      const task = db.get("task", c.task);
      if (task.terms.submitBy <= now)
        db.put("claim", c.id, { ...c, status: "cancelling", reason: "lapsed" });
    }
  });
}

async function prepare(service, kind) {
  const { db } = service;
  const rows = claimsIn(db, ACTIONS[kind].from);
  if (kind !== "pay") return rows;
  const ready = [];
  for (const c of rows) {
    // Recheck eligibility and screening against the current list before paying.
    const d = db.get("declaration", c.owner);
    if (d && d.screening.decision !== "clear") {
      const fresh = await screenName(service.env, d.legalName);
      if (fresh.list !== d.screening.list)
        db.put("declaration", c.owner, { ...d, screening: fresh });
    }
    const problem = eligibility(service, c.owner);
    const wallet = db.get("wallet", c.owner);
    if (problem || !wallet?.address) {
      db.put("claim", c.id, {
        ...c,
        status: "held",
        hold: problem || "No payout wallet",
      });
      continue;
    }
    ready.push({ ...c, destination: wallet.address });
  }
  return ready;
}

async function send(service, kind, batch, signer) {
  const { db, env } = service;
  const n = network(env);
  const ids = batch.map((c) => c.id);
  let data;
  if (kind === "commit") {
    const [period] = await call(env, "currentPeriod");
    data = token.encodeFunctionData("commitMany", [
      ids,
      batch.map((c) => c.units),
      period,
    ]);
  } else if (kind === "pay") {
    // The contract is authoritative: every id must still be committed and unpaid.
    for (const c of batch) {
      const [, , state] = await call(env, "commitments", [c.id]);
      if (Number(state) !== 1)
        return halt(service, "Commitment " + c.id + " is not payable on-chain");
    }
    data = token.encodeFunctionData("payMany", [
      ids,
      batch.map((c) => c.destination),
    ]);
  } else data = token.encodeFunctionData("cancelMany", [ids]);
  const [latest, pending] = await Promise.all([
    rpc(n.rpc, "eth_getTransactionCount", [signer.address, "latest"]),
    rpc(n.rpc, "eth_getTransactionCount", [signer.address, "pending"]),
  ]);
  if (latest !== pending)
    return halt(service, "The payer has a pending transaction Atlas did not send");
  let gas;
  try {
    gas = BigInt(
      await rpc(n.rpc, "eth_estimateGas", [
        { from: signer.address, to: n.token, data },
      ]),
    );
  } catch (e) {
    // The contract refused, for example because the authorised amount is used up.
    db.put("settlement", "blocked", { kind, reason: e.message, at: Date.now() });
    return;
  }
  db.put("settlement", "blocked", null);
  const [tip, block] = await Promise.all([
    rpc(n.rpc, "eth_maxPriorityFeePerGas", []),
    rpc(n.rpc, "eth_getBlockByNumber", ["latest", false]),
  ]);
  const tx = {
    type: 2,
    chainId: n.chainId,
    nonce: Number(BigInt(latest)),
    to: n.token,
    data,
    gasLimit: (gas * 12n) / 10n,
    maxPriorityFeePerGas: BigInt(tip),
    maxFeePerGas: BigInt(block.baseFeePerGas) * 2n + BigInt(tip),
  };
  const cap = BigInt(env.MAX_FEE_WEI || "2000000000000000");
  if (tx.gasLimit * tx.maxFeePerGas > cap)
    return halt(service, "Network fee above the configured limit");
  const raw = await signer.signTransaction(tx);
  const hash = keccak256(raw);
  const record = { kind, ids, raw, hash, nonce: tx.nonce, sent: Date.now() };
  service.atomic(() => {
    db.put("settlement", "current", record);
    db.put("settlement-tx", hash, { kind, ids, nonce: tx.nonce, sent: record.sent });
    for (const c of batch)
      db.put("claim", c.id, {
        ...db.get("claim", c.id),
        inFlight: hash,
        [kind + "Tx"]: hash,
        ...(kind === "pay" ? { status: "paying", paidTo: c.destination } : {}),
      });
  });
  try {
    await rpc(n.rpc, "eth_sendRawTransaction", [raw]);
  } catch {}
}

async function follow(service, tx, signer) {
  const { db, env } = service;
  const n = network(env);
  const r = await finalReceipt(env, tx.hash);
  if (!r) {
    const known = await rpc(n.rpc, "eth_getTransactionByHash", [tx.hash]);
    if (!known) {
      const used = BigInt(
        await rpc(n.rpc, "eth_getTransactionCount", [signer.address, "latest"]),
      );
      if (used > BigInt(tx.nonce))
        return halt(service, "Nonce " + tx.nonce + " was used by another transaction");
      try {
        await rpc(n.rpc, "eth_sendRawTransaction", [tx.raw]);
      } catch {}
    }
    return true;
  }
  if (!(r.pending ? r.receipt.status === "0x1" : r.ok))
    return halt(service, "Transaction " + tx.hash + " reverted");
  if (r.pending) {
    // In a block but not yet final: later batches can be sent; statuses wait for finality.
    if (db.get("settlement", "current")?.hash === tx.hash)
      service.atomic(() => {
        db.put("settlement-mined", tx.hash, tx);
        db.put("settlement", "current", null);
      });
    return "mined";
  }
  const a = ACTIONS[tx.kind];
  const seen = new Map(
    r.events
      .filter((e) => e.name === a.event)
      .map((e) => [e.args[0], e.args]),
  );
  if (tx.ids.some((id) => !seen.has(id)))
    return halt(service, "Transaction " + tx.hash + " is missing expected events");
  service.atomic(() => {
    for (const id of tx.ids) {
      const c = db.get("claim", id),
        args = seen.get(id);
      const next = { ...c, status: a.to, inFlight: null };
      if (tx.kind === "commit") next.period = Number(args[1]);
      if (tx.kind === "pay") {
        requireValue(
          getAddress(args[1]) === c.paidTo && String(args[2]) === c.units,
          "Payment differs from instruction",
        );
        next.paid = Date.now();
      }
      db.put("claim", id, next);
    }
    db.put("settlement-tx", tx.hash, {
      ...db.get("settlement-tx", tx.hash),
      final: Date.now(),
      block: r.receipt.blockNumber,
    });
    if (db.get("settlement", "current")?.hash === tx.hash)
      db.put("settlement", "current", null);
    db.put("settlement-mined", tx.hash, null);
  });
  return true;
}

// ----- views -----

export function statement(db, owner) {
  return ownedRows(db, "claim", owner)
    .sort((a, b) => b.created - a.created)
    .map((c) => ({
      task: c.task,
      role: c.role,
      units: c.units,
      status: c.status,
      submission: c.draft || null,
      revision: c.draftRevision || null,
      paidTo: c.paidTo || null,
      commitTx: c.commitTx || null,
      payTx: c.payTx || null,
      paid: c.paid || null,
      hold: c.hold || null,
    }));
}
