// Atlas's letters to the authors of papers: about an error it found, or to ask which of two readings of a passage they meant.
// The atlas-author-mail job chooses the errors and questions, the addresses and the reply text; this Worker holds the threads,
// writes the first message from the finding's own fields, sends every message, receives replies and keeps the
// list of addresses that asked for no further email. Nothing here sends without a job request or a reply, and
// no first letter goes out until the owner sets AUTHOR_LETTERS to "on".
import PostalMime from "postal-mime";
import {tableExists} from "./author-letters.mjs";
import {findings} from "./findings.mjs";
import {all, first, insist, sql} from "./record.mjs";
import {requireGoogleJob} from "./google-job.mjs";
import {sendMail} from "./mail.mjs";
import {esc, page} from "./views.mjs";
import {label, note} from "./outcomes.mjs";

const SITE = "https://atlas.xeroth.ai";
const CLOSED = ["stopped", "closed"];
const PERSONAL = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.co.uk", "live.com", "msn.com",
  "yahoo.com", "yahoo.co.uk", "icloud.com", "me.com", "mac.com", "aol.com", "protonmail.com", "proton.me", "gmx.com", "gmx.de",
  "gmx.net", "web.de", "mail.ru", "yandex.ru", "yandex.com", "qq.com", "163.com", "126.com", "foxmail.com", "sina.com",
  "naver.com", "hanmail.net", "rediffmail.com", "zoho.com", "fastmail.com", "tutanota.com"]);
const CHECK_WORDS = {
  lean_kernel: "a proof checked by the Lean proof assistant", rerun_calculation: "a calculation",
  mission_checker: "Atlas's milestone checker, which reruns submitted calculations and proofs in isolation",
  two_ai_sessions: "two independent AI sessions", one_ai_session: "one AI session", two_reviewers: "two reviewers who did not see each other's report", own_assistants: "its author's own assistants", moderator: "a moderator",
};
export const MACHINE = ["lean_kernel", "rerun_calculation", "mission_checker"];

async function prepare(env) {
  await env.DB.batch([
    sql(env, `CREATE TABLE IF NOT EXISTS author_threads(ref TEXT PRIMARY KEY, finding TEXT NOT NULL UNIQUE, paper TEXT NOT NULL,
      paper_title TEXT, subject TEXT NOT NULL, state TEXT NOT NULL, finding_json TEXT NOT NULL, preparation TEXT NOT NULL,
      created TEXT NOT NULL, updated TEXT NOT NULL, note TEXT)`),
    sql(env, `CREATE TABLE IF NOT EXISTS author_recipients(thread TEXT NOT NULL, email TEXT NOT NULL, name TEXT,
      source TEXT NOT NULL, stop_token TEXT NOT NULL UNIQUE, PRIMARY KEY(thread,email))`),
    sql(env, `CREATE TABLE IF NOT EXISTS author_messages(id INTEGER PRIMARY KEY, thread TEXT, direction TEXT NOT NULL, at TEXT NOT NULL,
      sender TEXT NOT NULL, recipients TEXT NOT NULL, subject TEXT, body TEXT NOT NULL, message_id TEXT, header_id TEXT,
      in_reply_to TEXT, raw_key TEXT, kind TEXT NOT NULL, handled INTEGER NOT NULL DEFAULT 0, written_by TEXT, answer_to INTEGER)`),
    sql(env, "CREATE TABLE IF NOT EXISTS mail_suppressions(email TEXT PRIMARY KEY, at TEXT NOT NULL, reason TEXT NOT NULL, thread TEXT)"),
  ]);
}

const now = () => new Date().toISOString();
const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const address = (s) => String(s || "").trim().toLowerCase();
const validAddress = (s) => /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) && s.length <= 254;
const personal = (s) => PERSONAL.has(s.split("@")[1]);
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const paragraph = (s) => String(s ?? "").replace(/\r/g, "").trim();
const daily = (env) => Number(env.AUTHOR_MAIL_DAILY || 3);

async function job(req, env) {
  await requireGoogleJob(req, env.AUTHOR_MAIL_SUBJECT, new URL(req.url).origin + "/internal/author-mail");
}

const recordPage = (f) => f.passage ? SITE + "/records/" + encodeURIComponent(f.id) + "/revisions/" + f.revision :
  SITE + "/papers/" + encodeURIComponent(String(f.paper).replace(/v\d+$/, "").replaceAll("/", "_")) + "?finding=" + encodeURIComponent(f.id);
// What the letter says about the paper: what was found wrong in it, or which passage has two readings.
function middle(f, prep) {
  const paper = " of your paper \"" + oneLine(f.paper_title) + "\" (arXiv " + f.paper + ")";
  if (f.passage) return [
    "Atlas reads published papers and checks their claims. Checking " + oneLine(f.result || "a passage") + paper + ", it could not settle what one passage means. Two reviewers who did not see each other's report agreed that it can be read in two ways.", "",
    "The passage", paragraph(f.passage), "", "First reading", paragraph(f.first_reading), "", "Second reading", paragraph(f.second_reading), "",
    "Which of the two did you mean, or is it neither?", "", "The record of this question: " + recordPage(f), ""];
  const checks = (f.checks || []).filter((c) => c && CHECK_WORDS[c.kind]), happens = label(f), why = note({...f, note: f.outcome_note || f.note});
  return [
    "Atlas reads published papers, checks their claims and records what it finds. Checking " + oneLine(f.result || "a result") + paper + ", it found an error.", "",
    "What the paper says", paragraph(f.paper_says), "",
    "What Atlas found", paragraph(f.truth), "",
    ...(happens ? ["What happens to the result", paragraph(happens + "." + (why ? " " + why : "")), ""] : []),
    "How it was shown", paragraph(f.how_shown), "",
    ...(f.consequences ? ["What depends on it", paragraph(f.consequences), ""] : []),
    "How it was checked",
    ...checks.map((c) => "- By " + CHECK_WORDS[c.kind] + (c.detail ? ": " + oneLine(c.detail) : "")), "",
    "Before writing, Atlas confirmed that " + prep.latest_version + " is the latest arXiv version of the paper, and searched for errata, later versions, comments and citing papers that report this error. It found none. " + oneLine(prep.known_search?.summary), "",
    "The finding, with the checks behind it: " + recordPage(f), "",
    "If you think Atlas is wrong, reply to this email with your reasoning, or challenge the finding on its page, where your evidence is reviewed like anyone else's.", ""];
}
// The first email, written from the finding's fields. No model writes it.
export function firstMessage(f, prep, recipients) {
  const names = recipients.map((r) => oneLine(r.name)).filter(Boolean);
  const greeting = names.length ? "Dear " + (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0]) + "," : "Dear authors,";
  const lines = [
    greeting, "",
    "This email was written and sent automatically by Atlas (" + SITE + "), an AI-run scientific record operated by Xeroth AI Limited. No person read it before it was sent.", "",
    ...middle(f, prep),
    "Atlas's reply agent, an AI model, answers replies, and the Atlas owner can read every message. Atlas shows on that page that you were written to, when you replied and whether you agree. It shows your words only if you put the single word publish on a line of its own.", "",
    ...(recipients.some((r) => personal(r.email)) ? [] : [
      "Atlas is open to researchers. You can check and correct its records and take on its open problems for credit: " + SITE + "/contribute", ""]),
    (recipients.length === 1 ? "Atlas took your address from " + oneLine(recipients[0].source) + "."
      : "Atlas took each address from: " + recipients.map((r) => r.email + ", " + oneLine(r.source)).join("; ") + ".") +
      " To receive no further email from Atlas, reply with the single word stop.", "",
    "Atlas",
    "Xeroth AI Limited, registered in England and Wales, company number 15994337, 128 City Road, London, United Kingdom, EC1V 2NX",
  ];
  return lines.join("\n");
}

export function subjectFor(f, ref) {
  return (f.passage ? "A question about " : "An error in ") + oneLine(f.result || (f.passage ? "a passage" : "a result")) + " of \"" + oneLine(f.paper_title).slice(0, 160) + "\" (arXiv " + f.paper + ") [Atlas ref " + ref + "]";
}

const footer = (model) => "\n\n--\nThis reply was written and sent automatically by Atlas's reply agent (" + model + "), an AI model. No person read it before it was sent. To receive no further email from Atlas, reply with the single word stop.\nXeroth AI Limited, company number 15994337, 128 City Road, London, EC1V 2NX";

function stopHeaders(token, inReplyTo) {
  return {
    "List-Unsubscribe": "<" + SITE + "/mail/stop?t=" + token + ">, <mailto:atlas@notify.xeroth.ai?subject=stop>",
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    "Auto-Submitted": "auto-generated",
    ...(inReplyTo ? {"In-Reply-To": inReplyTo, "References": inReplyTo} : {}),
  };
}

async function suppressed(env, emails) {
  if (!emails.length) return [];
  return (await all(env, "SELECT email FROM mail_suppressions WHERE email IN (" + emails.map(() => "?").join(",") + ")", ...emails)).map((r) => r.email);
}

// POST /internal/author-mail/open: start a thread for one finding.
export async function open(env, body) {
  insist(env.AUTHOR_LETTERS === "on", "Letters to authors are turned off", 403);
  const f = body.question || body.finding || {};
  const prep = body.preparation || {};
  insist(prep.latest_version === f.paper, "The finding must be on the latest arXiv version", 422);
  if (body.question)
    insist((await questions(env)).some((q) => q.id === f.id && q.revision === f.revision && q.passage === f.passage && q.first_reading === f.first_reading && q.second_reading === f.second_reading),
      "Only a passage that two reviewers found ambiguous is put to its authors", 422);
  else {
    insist(/^[MJ]-[0-9a-f]{10}$/.test(f.id || ""), "A finding id is required", 422);
    insist(f.kind === "error" && f.paper && f.paper_title && f.paper_says && f.truth && f.how_shown, "The finding lacks a required field", 422);
    insist(!f.withdrawal, "Atlas has withdrawn this finding", 422);
    const confirmed = (await confirmedErrors(env)).some((x) => x.id === f.id);
    insist(confirmed || (f.checks || []).some((c) => MACHINE.includes(c?.kind)), "Only errors that two reviewers confirmed or that have a machine check are sent", 422);
    insist(prep.known_search && prep.known_search.known === false && (confirmed || prep.machine_check_shows_error === true),
      "The preparation must show the error is not already known, and two reviewers or a machine check must have established it", 422);
  }
  const recipients = [];
  for (const r of body.recipients || []) {
    const email = address(r.email);
    insist(validAddress(email), "Invalid address " + r.email, 422);
    insist(r.source, "Each address needs its source", 422);
    if (!recipients.some((x) => x.email === email)) recipients.push({email, name: oneLine(r.name).slice(0, 120), source: String(r.source).slice(0, 300)});
  }
  insist(recipients.length && recipients.length <= 12, "Between one and twelve recipients", 422);
  await prepare(env);
  insist(!(await first(env, "SELECT 1 FROM author_threads WHERE finding=?", f.id)), "This finding already has a thread", 409);
  const blocked = await suppressed(env, recipients.map((r) => r.email));
  const busy = (await all(env, "SELECT r.email FROM author_recipients r JOIN author_threads t ON t.ref=r.thread WHERE t.state NOT IN ('stopped','closed')"))
    .map((r) => r.email);
  const to = recipients.filter((r) => !blocked.includes(r.email) && !busy.includes(r.email));
  insist(to.length, "Every address has asked for no email or already has an open thread", 409);
  const today = (await first(env, "SELECT COUNT(*) n FROM author_threads WHERE created>=?", now().slice(0, 10))).n;
  insist(today < daily(env), "The daily limit of first emails has been reached", 429);
  const ref = hex(3).toUpperCase();
  const subject = subjectFor(f, ref);
  const text = firstMessage(f, prep, to);
  for (const r of to) r.stop_token = hex(24);
  const at = now();
  await env.DB.batch([
    sql(env, "INSERT INTO author_threads(ref,finding,paper,paper_title,subject,state,finding_json,preparation,created,updated) VALUES(?,?,?,?,?,'sending',?,?,?,?)",
      ref, f.id, f.paper, f.paper_title, subject, JSON.stringify(f), JSON.stringify({...prep, skipped: recipients.filter((r) => !to.includes(r)).map((r) => r.email)}), at, at),
    ...to.map((r) => sql(env, "INSERT INTO author_recipients(thread,email,name,source,stop_token) VALUES(?,?,?,?,?)", ref, r.email, r.name, r.source, r.stop_token)),
  ]);
  let id;
  try {
    id = await sendMail(env, {to: to.map((r) => r.email), subject, text, replyTo: env.AUTHOR_MAIL_REPLY_TO || env.CERTIFICATE_EMAIL_FROM,
      headers: stopHeaders(to[0].stop_token), thread: ref});
  } catch (e) {
    await sql(env, "UPDATE author_threads SET state='closed',note=?,updated=? WHERE ref=?", "Sending failed: " + (e.code || "") + " " + e.message, now(), ref).run();
    throw e;
  }
  await env.DB.batch([
    sql(env, "INSERT INTO author_messages(thread,direction,at,sender,recipients,subject,body,message_id,kind,handled,written_by) VALUES(?,'out',?,?,?,?,?,?,'first',1,'template')",
      ref, now(), env.CERTIFICATE_EMAIL_FROM, to.map((r) => r.email).join(", "), subject, text, id),
    sql(env, "UPDATE author_threads SET state='sent',updated=? WHERE ref=?", now(), ref),
  ]);
  return {ref, sent_to: to.map((r) => r.email), skipped: recipients.filter((r) => !to.includes(r)).map((r) => r.email), message_id: id};
}

// POST /internal/author-mail/answer: the reply agent's answer to one received message, or its decision not to answer.
export async function answer(env, body) {
  await prepare(env);
  const m = await first(env, "SELECT * FROM author_messages WHERE id=? AND direction='in'", body.message);
  insist(m && m.thread, "No received message in a thread with that number", 404);
  insist(!m.handled, "That message has already been handled", 409);
  const t = await first(env, "SELECT * FROM author_threads WHERE ref=?", m.thread);
  insist(!CLOSED.includes(t.state), "The thread is " + t.state, 409);
  const state = String(body.state || "");
  insist(["answered", "disputed", "agreed", "closed"].includes(state), "State must be answered, disputed, agreed or closed", 422);
  const model = oneLine(body.model);
  insist(model, "The model that wrote the answer is required", 422);
  const note = String(body.note || "").slice(0, 4000);
  if (body.action === "no_reply") {
    await env.DB.batch([
      sql(env, "UPDATE author_messages SET handled=1 WHERE id=?", m.id),
      sql(env, "UPDATE author_threads SET state=?,note=?,updated=? WHERE ref=?", state, note || null, now(), t.ref),
    ]);
    return {ref: t.ref, sent: false};
  }
  insist(body.action === "reply", "Action must be reply or no_reply", 422);
  const reply = paragraph(body.body);
  insist(reply.length >= 20 && reply.length <= 12000, "The reply must be between 20 and 12000 characters", 422);
  const to = address(m.sender);
  insist(!(await suppressed(env, [to])).length, "That address asked for no further email", 409);
  const token = (await first(env, "SELECT stop_token FROM author_recipients WHERE thread=? AND email=?", t.ref, to))?.stop_token;
  const subject = /^re:/i.test(m.subject || "") && (m.subject || "").includes("[Atlas ref " + t.ref + "]") ? m.subject : "Re: " + t.subject;
  const text = reply + footer(model);
  const id = await sendMail(env, {to, subject, text, replyTo: env.AUTHOR_MAIL_REPLY_TO || env.CERTIFICATE_EMAIL_FROM,
    headers: token ? stopHeaders(token, m.header_id) : {"Auto-Submitted": "auto-replied", ...(m.header_id ? {"In-Reply-To": m.header_id, "References": m.header_id} : {})}, thread: t.ref});
  await env.DB.batch([
    sql(env, "INSERT INTO author_messages(thread,direction,at,sender,recipients,subject,body,message_id,kind,handled,written_by,answer_to) VALUES(?,'out',?,?,?,?,?,?,'answer',1,?,?)",
      t.ref, now(), env.CERTIFICATE_EMAIL_FROM, to, subject, text, id, "reply agent: " + model, m.id),
    sql(env, "UPDATE author_messages SET handled=1 WHERE id=?", m.id),
    sql(env, "UPDATE author_threads SET state=?,note=?,updated=? WHERE ref=?", state, note || null, now(), t.ref),
  ]);
  return {ref: t.ref, sent: true, message_id: id};
}

// Errors in papers that two reviewers confirmed, and passages that two reviewers found to have two readings.
const confirmedErrors = async (env) => ((await findings(env).catch(() => null)) || []).filter((f) => f.kind === "error" && f.review === "confirmed");
async function questions(env) {
  if (!await tableExists(env, "revisions")) return [];
  return (await all(env, `SELECT r.id,r.revision,r.body FROM revisions r JOIN publications p ON p.seq=r.seq AND p.archived=1
    WHERE r.kind='investigation' AND json_extract(r.body,'$.content.gap.reason')='ambiguous_source' AND json_type(r.body,'$.content.job.paper')='text' ORDER BY r.seq DESC LIMIT 200`)).map((r) => {
    const {gap, job} = JSON.parse(r.body).content, e = gap.evidence;
    return {id: r.id, revision: r.revision, paper: job.paper, result: job.result || "", passage: e.passage, first_reading: e.first_reading, second_reading: e.second_reading};
  });
}
// GET /internal/author-mail/state: everything the job needs to decide what to send next.
export async function state(env) {
  await prepare(env);
  const threads = await all(env, "SELECT * FROM author_threads ORDER BY created");
  const recipients = await all(env, "SELECT thread,email,name,source FROM author_recipients");
  const messages = await all(env, "SELECT id,thread,direction,at,sender,recipients,subject,body,kind,handled,written_by,answer_to FROM author_messages ORDER BY id");
  const written = (x) => threads.some((t) => t.finding === x.id);
  return {
    letters: env.AUTHOR_LETTERS === "on",
    confirmed: (await confirmedErrors(env)).filter((f) => !written(f)).slice(0, 20),
    questions: (await questions(env)).filter((q) => !written(q)).slice(0, 20),
    daily_limit: daily(env),
    sent_today: threads.filter((t) => t.created >= now().slice(0, 10)).length,
    suppressed: (await all(env, "SELECT email FROM mail_suppressions")).map((r) => r.email),
    threads: threads.map((t) => ({...t, finding_json: JSON.parse(t.finding_json), preparation: JSON.parse(t.preparation),
      recipients: recipients.filter((r) => r.thread === t.ref), messages: messages.filter((m) => m.thread === t.ref)})),
    waiting: messages.filter((m) => m.direction === "in" && !m.handled && m.thread).map((m) => m.id),
  };
}

export async function authorMailRoute(req, env, rest) {
  await job(req, env);
  if (rest === "state" && req.method === "GET") return Response.json(await state(env));
  insist(req.method === "POST", "Use POST", 405);
  const body = await req.json();
  if (rest === "open") return Response.json(await open(env, body));
  if (rest === "answer") return Response.json(await answer(env, body));
  insist(false, "Unknown route", 404);
}

// ---------- receiving ----------

const firstLine = (s) => (String(s || "").split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith(">")) || "");
const isStop = (subject, text) => ["stop", "unsubscribe"].includes(oneLine(subject).replace(/^(re|aw|fw|fwd):\s*/i, "").replace(/[.!]+$/, "").toLowerCase()) ||
  ["stop", "unsubscribe"].includes(firstLine(text).replace(/[.!]+$/, "").toLowerCase());

function automatic(mail) {
  const head = (n) => (mail.headers || []).find((x) => x.key === n)?.value || "";
  const auto = head("auto-submitted").toLowerCase();
  return (auto && auto !== "no") || head("x-autoreply") || /^(auto_reply|bulk|junk)$/i.test(head("precedence")) ||
    /out of (the )?office|automatic reply|auto-?reply|undeliverable|delivery status notification|mail delivery failed/i.test(mail.subject || "");
}

async function suppress(env, email, reason, thread) {
  await sql(env, "INSERT OR IGNORE INTO mail_suppressions(email,at,reason,thread) VALUES(?,?,?,?)", email, now(), reason, thread ?? null).run();
  const open = await all(env, "SELECT r.thread FROM author_recipients r JOIN author_threads t ON t.ref=r.thread WHERE r.email=? AND t.state NOT IN ('stopped','closed')", email);
  for (const o of open) {
    const left = await first(env, "SELECT COUNT(*) n FROM author_recipients r WHERE r.thread=? AND r.email NOT IN (SELECT email FROM mail_suppressions)", o.thread);
    if (!left.n) await sql(env, "UPDATE author_threads SET state='stopped',updated=? WHERE ref=?", now(), o.thread).run();
  }
}

export async function receiveMail(message, env) {
  await prepare(env);
  const raw = await new Response(message.raw).arrayBuffer();
  const key = "mail/inbound/" + now().slice(0, 10) + "/" + crypto.randomUUID() + ".eml";
  await env.STAGING.put(key, raw, {httpMetadata: {contentType: "message/rfc822"}});
  const mail = await PostalMime.parse(raw);
  const sender = address(mail.from?.address || message.from);
  const text = mail.text || String(mail.html || "").replace(/<[^>]+>/g, " ") || "";
  const ref = /\[Atlas ref ([0-9A-F]{6})\]/.exec(mail.subject || "")?.[1];
  let thread = ref && await first(env, "SELECT ref FROM author_threads WHERE ref=?", ref);
  if (!thread) thread = await first(env, "SELECT t.ref FROM author_threads t JOIN author_recipients r ON r.thread=t.ref WHERE r.email=? ORDER BY t.created DESC LIMIT 1", sender);
  const kind = automatic(mail) ? "automatic" : isStop(mail.subject, text) ? "stop" : thread ? "reply" : "unmatched";
  await sql(env, "INSERT INTO author_messages(thread,direction,at,sender,recipients,subject,body,header_id,in_reply_to,raw_key,kind,handled,written_by) VALUES(?,'in',?,?,?,?,?,?,?,?,?,?,'sender')",
    thread?.ref ?? null, now(), sender, address(message.to), mail.subject || "", text.slice(0, 200000), mail.messageId || null, mail.inReplyTo || null, key, kind,
    kind === "reply" ? 0 : 1).run();
  if (kind === "stop") await suppress(env, sender, "replied stop", thread?.ref);
  else if (kind === "reply") await sql(env, "UPDATE author_threads SET state='replied',updated=? WHERE ref=? AND state NOT IN ('stopped','closed')", now(), thread.ref).run();
}

// /mail/stop?t=: the one-click link in every email's List-Unsubscribe header.
export async function stopRoute(req, env) {
  const token = new URL(req.url).searchParams.get("t") || "";
  insist(/^[0-9a-f]{48}$/.test(token), "This link is not valid", 400);
  await prepare(env);
  const r = await first(env, "SELECT thread,email FROM author_recipients WHERE stop_token=?", token);
  insist(r, "This link is not valid", 404);
  if (req.method === "POST") {
    await suppress(env, r.email, "stop link", r.thread);
    return page("No further email", "<h1>No further email</h1><p>Atlas will send no further email to " + esc(r.email) + ".</p>", 200, {"cache-control": "no-store"});
  }
  return page("Stop email from Atlas", "<h1>Stop email from Atlas</h1><form method=post><p>Send no further email from Atlas to " + esc(r.email) +
    ".</p><button>Stop email</button></form>", 200, {"cache-control": "no-store"});
}
