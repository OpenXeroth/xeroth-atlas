import {subject} from "./referee-fields.mjs";
import {plainResult} from "./founding-review.mjs";
import {reviewSeats} from "./paired-review.mjs";
import {askedCorrections} from "./review-report.mjs";
import {needsCalculation} from "./calculation-admission.mjs";
import { all, first, insist } from "./record.mjs";
import { claimStatuses } from "./certificate-claim.mjs";
import { certificateTransactions } from "./certificate-ledger.mjs";
import { myCertificates } from "./contribution-certificates.mjs";
import { esc, dl, heading, link, page, url } from "./views.mjs";
import { explorerTx } from "./certificate-ledger.mjs";
import { prepareRounds } from "./referee-round.mjs";
import { checkResult, prepareChecks } from "./submission-check.mjs";
import { byCheckers } from "./proof-admission.mjs";

// How many versions of a work its author has sent. A copy with a planted fault keeps the number that its
// source had when it was made: the source can be revised while the copy is open, and a number that changed would give it away.
export async function versionsOf(env,draft,revision) {
  const held=async name=>first(env,"SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
  if(!await held("draft_versions"))return 1;
  const copy=await held("planted_faults") && await first(env,"SELECT * FROM planted_faults WHERE draft=? AND revision=?",draft,revision);
  return copy ? copy.versions||1 : 1+(await first(env,"SELECT COUNT(DISTINCT nonce) AS n FROM draft_versions WHERE draft=? AND nonce<>?",draft,revision)).n;
}
export const versionLine=n=>n===1 ? "This is the first version of this work." : "This is version "+n+" of this work. See whether the changes repaired what was wrong, and whether they brought in something new.";
// What a program offers for review stands under the founder's account. It is not his work, and his list leaves it out.
export const notOffered = async (env, d) => await first(env, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='offered_records'") ? `AND NOT EXISTS(SELECT 1 FROM offered_records o WHERE o.draft=${d}.id)` : "";
export async function submissionHistory(env, account, after, limit, desk = false) {
  insist(account && account.role !== "mission_reader", "Sign in to view your submissions", 401);
  insist(Number.isInteger(limit) && limit >= 1 && limit <= 100, "Choose a page size from 1 to 100", 400);
  const cursor = after && await first(env, "SELECT rowid AS position FROM drafts WHERE owner=? AND id=?", account.id, after);
  insist(!after || cursor, "Submission history cursor unavailable", 400);
  const fields = desk
    ? `p.archived,json_extract(d.proposal,'$.title') AS title,
       (SELECT json_extract(r.body,'$.content.target.id') FROM revisions r WHERE r.seq=p.seq AND r.kind='review_decision' AND json_extract(r.status,'$.question_disposition') IS NULL LIMIT 1) AS output,
       (SELECT json_extract(r.body,'$.content.target.revision') FROM revisions r WHERE r.seq=p.seq AND r.kind='review_decision' AND json_extract(r.status,'$.question_disposition') IS NULL LIMIT 1) AS output_revision`
    : "d.nonce,d.proposal";
  const rows = await all(env, `SELECT d.id,d.status,d.feedback,d.publication,${fields} FROM drafts d
    ${desk ? "LEFT JOIN publications p ON p.id=d.publication" : ""}
    WHERE d.owner=? ${await notOffered(env,"d")} ${cursor ? "AND d.rowid<?" : ""} ORDER BY d.rowid DESC LIMIT ?`,
    account.id, ...(cursor ? [cursor.position] : []), limit + 1);
  const results = rows.slice(0, limit);
  if (!desk) for (const row of results) row.proposal = JSON.parse(row.proposal);
  return { results, next: rows.length > limit ? results.at(-1).id : null };
}

// The referees' outcome for one submission: pending, settled with the verdict, or split between the two referees (with the senior reviewer, once appointed).
export async function refereeOutcome(env, row, prepared = false) {
  const decision = row.publication && await first(env, `SELECT json_extract(r.body,'$.content.referee_round.verdict') AS verdict FROM revisions r
    JOIN publications p ON p.seq=r.seq WHERE p.id=? AND r.kind='review_decision' AND (json_extract(r.status,'$.question_disposition') IS NULL OR json_extract(r.body,'$.content.referee_round.revision')=?)
    ORDER BY json_extract(r.status,'$.question_disposition') IS NULL DESC LIMIT 1`, row.publication, row.nonce);
  // A proof of a fixed statement has no referees.
  if (byCheckers(typeof row.proposal === "string" ? JSON.parse(row.proposal) : row.proposal)) return { state: decision?.verdict ? "settled" : "proof checkers", verdict: decision?.verdict || null, senior: null };
  if (!prepared) await prepareRounds(env);
  const sealed = (await all(env, `SELECT s.body FROM ${reviewSeats} s
    JOIN drafts d ON d.id=s.draft AND d.nonce=s.revision
    WHERE s.draft=? AND s.revision=? AND s.commitment IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM review_controls c WHERE c.owner=d.owner AND c.revision=d.nonce)`, row.id, row.nonce)).map(x => JSON.parse(x.body).verdict);
  const split = sealed.length === 2 && sealed[0] !== sealed[1];
  const senior = split && await first(env, "SELECT commitment,json_extract(body,'$.verdict') AS verdict FROM senior_reviews WHERE draft=? AND revision=?", row.id, row.nonce);
  // Rejections have no publication. A closure alone is not a referee decision.
  const rejected = ["closed","revision requested"].includes(row.status) && sealed.length === 2 &&
    (split ? senior?.commitment && senior.verdict === "reject" : sealed[0] === "reject");
  // The reviews of an answer that came too late are finished, although it has no publication.
  const late = row.status === "withdrawn" && sealed.length === 2 && (split ? senior?.commitment && senior.verdict === "accept" : sealed[0] === "accept");
  const verdict = decision?.verdict || (rejected ? "reject" : late ? "accept" : null);
  const correcting = !verdict && row.status === "revision requested" && (await askedCorrections(env,row.id,row.nonce)).length > 0;
  return { state: verdict ? "settled" : correcting ? "correction" : split ? "split" : "pending", verdict,
    senior: senior ? (senior.commitment ? "ruled" : "appointed") : null };
}

// Earlier paper tasks could retain the collection label instead of a referee field.
export function needsReviewField(status,p){
  return status==="received" && !subject(p.field) && !!(p.error_report || p.claim_check || p.measurement || p.explanation || plainResult(p));
}

// Every submission with its mission and milestone, current revision, automatic check, referees' outcome and certificate.
// The certificate is none (nothing owed), owed, claimed (a claim is under way) or minted with its transaction.
export async function submissionStatuses(env, account, after, limit) {
  const { results, next } = await submissionHistory(env, account, after, limit);
  const certificates = new Map((await myCertificates(env, account)).map(c => [c.draft, c]));
  const claims = certificates.size ? await claimStatuses(env, account) : new Map();
  const transactions = certificates.size ? await certificateTransactions(env, account) : new Map();
  // Preparing the tables takes many calls to the database. Once serves the whole list, and the rows are then read side by side.
  if (results.length) {
    await prepareRounds(env);
    await prepareChecks(env);
  }
  const submissions = await Promise.all(results.map(async r => {
    const c = certificates.get(r.id), found = c && claims.get(c.contribution), claim = found?.status === "expired" ? null : found;
    const tx = c && (transactions.get(c.contribution) || []).find(t => t.role !== "recorder");
    const [check, referees] = await Promise.all([checkResult(env, r, r.proposal, true), refereeOutcome(env, r, true)]);
    return { ...(needsReviewField(r.status,r.proposal)?{next_action:"/contribute?revise="+r.id}:{}),
      awaitsExecution: needsCalculation(r.proposal), id: r.id, status: r.status, title: r.proposal.title, feedback: r.feedback || null, revision: r.nonce,
      ...(r.proposal.mode==="mission" && r.status==="revision requested"?{proposal_revision:true}:{}), mission: r.proposal.target?.id, milestone: r.proposal.milestone?.id, evidence_kind: r.proposal.milestone?.evidence_kind,
      check, referees,
      certificate: !c ? { state: "none" } : claim?.status === "minted" ? { state: "minted", contribution: c.contribution, chain: tx?.chain || null, tx_hash: tx?.tx_hash || null }
        : { state: claim ? "claimed" : "owed", contribution: c.contribution, claim: claim?.status || null } };
  }));
  return { results: submissions, next };
}

const outcomeText = o => o.state === "settled" ? "Settled: " + o.verdict
  : o.state === "correction" ? "The referees accept the work. Correct the quoted sentences first."
  : o.state === "split" ? "The two verdicts differ. " + (o.senior ? "A senior reviewer " + (o.senior === "ruled" ? "has ruled." : "is appointed.") : "Check your submission status and feedback for the next step.")
  : o.state === "proof checkers" ? "None needed. Two proof checkers, Lean and Nanoda, decide a proof of a fixed statement."
  : "Pending: the referees have not both finished";
const certificateText = c => c.state === "none" ? "None owed"
  : c.state === "owed" ? "Owed. " : c.state === "claimed" ? "Claimed. The claim is under way. " : "Minted";

// The researcher's account page: one entry for each submission they have made.
export async function submissionsPage(account, env, after, signIn) {
  const headers = { "cache-control": "private,no-store" };
  if (!account || account.role === "mission_reader") return page("Sign in to Atlas", signIn, 200, headers);
  const { results, next } = await submissionStatuses(env, account, after, 30);
  headers["content-security-policy"]="default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
  return page("Your account", heading("Your account") +
    '<p>Signed in as <strong>'+esc(account.credit)+'</strong> <button data-op="signout">Sign out</button></p><p role="status" id="status"></p><script type="module" src="/passkey-ui.mjs"></script>'+
    '<section class=guide><h2>AI assistants</h2><p>Get help checking a paper or drafting a contribution. You approve access in your browser.</p>' +
    '<div class=actions><a class=button href=/assistants>Connect an AI assistant</a> ' + link("/account/agents","Manage connections") + '</div></section>' +
    link("/review-desk","Apply to referee or view assignments")+" · "+link("/my-certificates", "Your certificates") + " · " + link("/account/email", "Set or reset a password") + " · " + link("/account/passkeys", "Manage passkeys") + "<h2>Your submissions</h2>" +
    (results.length ? results.map(s => {
      const c = s.certificate;
      return "<section><h2>" + link("/contributions/" + url(s.id), s.title || s.id) + "</h2>" +
        (s.feedback?"<pre>"+esc(s.feedback)+"</pre>":"")+
        (s.next_action?"<p>"+link(s.next_action,"Choose a research field for review")+"</p>":"")+
        (s.status==="revision requested"?"<p>"+link("/contribute?revise="+url(s.id),"Respond and revise")+"</p>":"")+
        (s.milestone && s.mission ? "<p>" + link("/missions/" + url(s.mission), "Mission") + " · " +
          link("/contribute?record=" + url(s.mission) + "&milestone=" + url(s.milestone || ""), "Milestone " + (s.milestone || "")) + "</p>" : "") +
        dl({ revision: s.revision, status: s.status,
          "automatic check": s.check.verdict ? s.check.verdict_label : s.check.status,
          referees: outcomeText(s.referees), certificate: certificateText(c) }) +
        (c.state === "owed" || c.state === "claimed" ? "<p>" + link("/my-certificates", c.state === "owed" ? "Claim your certificate" : "Continue your claim") + "</p>" : "") +
        (c.state === "minted" && c.tx_hash ? "<p>" + link(explorerTx(c.chain, c.tx_hash), "Certificate transaction on the " + (c.chain === 84532 ? "Base test network" : "Base") + " explorer") + "</p>" : "") +
        "</section>";
    }).join("") : "<p>You have not made a submission yet.</p>") +
    (next ? "<p>" + link("/account?after=" + url(next), "Older submissions") + "</p>" : ""), 200, headers);
}
