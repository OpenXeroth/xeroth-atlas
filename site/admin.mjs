import {knownFailures} from "./known-failures.mjs";
import {problemInbox} from "./software-problems.mjs";
// The owner's view of everything Atlas holds and does: people, missions, submissions, reviews,
// certificates, every message, the agents that run outside this Worker, spending, and every stored row and file.
// Accounts listed in ADMIN_ACCOUNTS open it with their own passkey. The owner's working assistant reads it through the connector.
import {all, first, insist, sha, plantAccount} from "./record.mjs";
import {esc, page} from "./views.mjs";
import {passkeySession} from "./passkeys.mjs";
import {milestonesOf} from "./missions.mjs";
import {requireGoogleJob} from "./google-job.mjs";
import {serviceHealth} from "./service-health.mjs";
import {label} from "./outcomes.mjs";

const FEED = "admin/feed/";

// ---------- access ----------

export function admins(env) {
  return String(env.ADMIN_ACCOUNTS || "").split(",").map((s) => s.trim()).filter(Boolean);
}

// The owner signs in with a passkey, or with the account key set in the browser by a one-time owner sign-in link.
async function owner(req, env) {
  const key = /(?:^|;\s*)atlas_key=([a-f0-9]{64})(?:;|$)/.exec(req.headers.get("cookie") || "")?.[1];
  const a = await passkeySession(req, env) ||
    (key ? await first(env, "SELECT id,credit,role FROM desk_accounts WHERE key_hash=? AND disabled=0", await sha(key)) : null);
  if (!a) return null;
  insist(admins(env).includes(a.id), "This page is for the Atlas owner only", 403);
  return a;
}

const hex64 = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
const signins = "CREATE TABLE IF NOT EXISTS admin_signin(digest TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER)";

// Issued with the store operator key: a link that signs one owner account in once, within 30 minutes.
export async function ownerLink(req, env) {
  insist(req.method === "POST" && env.STORE_ADMIN_KEY && req.headers.get("authorization") === "Bearer " + env.STORE_ADMIN_KEY, "Storage operator required", 403);
  const {account} = await req.json();
  insist(admins(env).includes(account), "Only an owner account can be given a sign-in link", 403);
  const code = hex64();
  await env.DB.prepare(signins).bind().run();
  await env.DB.prepare("INSERT INTO admin_signin(digest,account,expires) VALUES(?,?,unixepoch()+1800)").bind(await sha(code), account).run();
  return Response.json({url: new URL(req.url).origin + "/admin/sign-in?code=" + code, expires_in_seconds: 1800});
}

// Opening the link gives the account a new key, held only in this browser, and ends any earlier key.
async function signIn(env, code) {
  insist(/^[0-9a-f]{64}$/.test(code || ""), "This sign-in link is invalid", 400);
  await env.DB.prepare(signins).bind().run();
  const digest = await sha(code);
  const row = await first(env, "SELECT account FROM admin_signin WHERE digest=? AND used IS NULL AND expires>unixepoch()", digest);
  insist(row && admins(env).includes(row.account), "This sign-in link has been used or has expired", 403);
  const key = hex64();
  await env.DB.prepare("UPDATE admin_signin SET used=unixepoch() WHERE digest=?").bind(digest).run();
  await env.DB.prepare("UPDATE desk_accounts SET key_hash=? WHERE id=?").bind(await sha(key), row.account).run();
  return page("Signed in", "<h1>Signed in</h1><p>This browser is now signed in to your account. " + a("/admin", "Open the admin section") +
    ". To sign in from other devices without a link, " + a("/account/passkeys", "add a passkey") + ".</p>", 200,
  {"set-cookie": "atlas_key=" + key + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000"});
}

// ---------- small renderers ----------

const h = (s) => esc(s);
const a = (href, label) => '<a href="' + esc(href) + '">' + esc(label) + "</a>";
const enc = encodeURIComponent;

function when(v) {
  if (v === null || v === undefined || v === "") return "";
  let d;
  if (typeof v === "number" || /^\d{9,13}$/.test(String(v))) {
    const n = Number(v);
    d = new Date(n > 1e12 ? n : n * 1000);
  } else d = new Date(v);
  if (isNaN(d)) return h(v);
  const s = Math.round((Date.now() - d) / 1000);
  const ago = s < 0 ? "in " + span(-s) : span(s) + " ago";
  return '<span title="' + h(d.toISOString()) + '">' + h(d.toISOString().slice(0, 16).replace("T", " ")) + " UTC (" + h(ago) + ")</span>";
}
function span(s) {
  if (s < 90) return s + " s";
  if (s < 5400) return Math.round(s / 60) + " min";
  if (s < 172800) return Math.round(s / 3600) + " h";
  return Math.round(s / 86400) + " days";
}

// Long text is shown whole, folded after its first lines so a page stays readable.
function text(v, open = false) {
  if (v === null || v === undefined || v === "") return '<span class="admin-none">none</span>';
  const s = typeof v === "string" ? v : JSON.stringify(v, null, 2);
  if (s.length <= 240 && !s.includes("\n")) return h(s);
  const head = s.slice(0, 160).split("\n")[0];
  return "<details" + (open ? " open" : "") + "><summary>" + h(head) + (s.length > head.length ? " …" : "") +
    ' <span class="admin-size">(' + s.length.toLocaleString("en-GB") + " characters)</span></summary><pre class=admin-pre>" + h(s) + "</pre></details>";
}

// A JSON value as a nested, foldable tree: every key and value visible, nothing summarised away.
function tree(v, depth = 0) {
  if (v === null || typeof v !== "object") return '<span class="admin-value">' + h(typeof v === "string" ? v : JSON.stringify(v)) + "</span>";
  const entries = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v);
  if (!entries.length) return Array.isArray(v) ? "[]" : "{}";
  const label = Array.isArray(v) ? entries.length + " items" : entries.length + " fields";
  return "<details" + (depth < 1 ? " open" : "") + "><summary>" + h(label) + "</summary><dl class=admin-tree>" +
    entries.map(([k, x]) => "<dt>" + h(k) + "</dt><dd>" + tree(x, depth + 1) + "</dd>").join("") + "</dl></details>";
}

function table(cols, rows, empty = "None.") {
  if (!rows.length) return '<p class="admin-none">' + h(empty) + "</p>";
  return '<div class=admin-scroll><table class=admin-table><thead><tr>' + cols.map((c) => "<th>" + h(c[0]) + "</th>").join("") +
    "</tr></thead><tbody>" + rows.map((r) => "<tr>" + cols.map((c) => "<td>" + (c[1](r) ?? "") + "</td>").join("") + "</tr>").join("") +
    "</tbody></table></div>";
}

const pairs = (o) => "<dl class=admin-pairs>" + Object.entries(o).map(([k, v]) => "<dt>" + h(k) + "</dt><dd>" + v + "</dd>").join("") + "</dl>";

// Each block runs on its own: a failing query is shown with its error, never hidden or replaced.
async function block(title, fn) {
  try {
    return "<section class=admin-section><h2>" + h(title) + "</h2>" + (await fn()) + "</section>";
  } catch (e) {
    return "<section class=admin-section><h2>" + h(title) + '</h2><p class="admin-error">This part could not be read: ' + h(e.message) + "</p></section>";
  }
}

const NAV = [
  ["/admin", "Overview"], ["/admin/researchers", "Researchers"], ["/admin/missions", "Missions"],
  ["/admin/submissions", "Submissions"], ["/admin/reviews", "Reviews"], ["/admin/certificates", "Certificates"],
  ["/admin/correspondence", "Correspondence"], ["/admin/agents", "Agents"], ["/admin/findings", "Papers and findings"],
  ["/admin/problems", "Software reports"], ["/admin/spending", "Spending"], ["/admin/data", "All data"],
];
function view(title, body, path) {
  const nav = "<nav class=admin-nav>" + NAV.map(([p, l]) => p === path ? "<strong>" + h(l) + "</strong>" : a(p, l)).join("") + "</nav>";
  return page(title + " · Admin", "<div class=admin>" + nav + "<h1>" + h(title) + "</h1>" + body + "</div>", 200, {"cache-control": "private, no-store"});
}

// ---------- reading the store ----------

async function tables(env) {
  const privateAuth=new Set(["researcher_passwords","researcher_sessions","signin_requests","signin_limits"]);
  return new Set((await all(env, "SELECT name FROM sqlite_master WHERE type='table'")).map((r) => r.name).filter(name=>!privateAuth.has(name)));
}
async function rows(env, have, name, query, ...args) {
  return have.has(name) ? all(env, query, ...args) : [];
}
function json(s, fallback = null) {
  try { return typeof s === "string" ? JSON.parse(s) : s ?? fallback; } catch { return fallback; }
}
async function people(env) {
  const list = await all(env, "SELECT id,credit,role,disabled FROM desk_accounts");
  return new Map(list.map((r) => [r.id, r]));
}
const who = (map, id) => id ? a("/admin/researchers/" + enc(id), map.get(id)?.credit || id) : '<span class="admin-none">none</span>';

// ---------- feed of outside state (written by the atlas-admin-feed job) ----------

async function feed(env, name) {
  const o = await env.STAGING?.get(FEED + name);
  if (!o) return null;
  return {data: json(await o.text()), at: o.uploaded};
}
const fresh = (f, label) => f ? "<p class=admin-meta>" + h(label) + " as collected " + when(f.at) + ".</p>"
  : '<p class="admin-error">' + h(label) + " has not been collected yet: the atlas-admin-feed job has not delivered it.</p>";

export async function receiveFeed(req, env, name) {
  name = decodeURIComponent(name);
  insist(["POST", "GET"].includes(req.method), "Use POST", 405);
  const origin = new URL(req.url).origin;
  // xen1 has no Google identity of its own, so it delivers its state with a key of its own, for that one file only.
  const xen1 = name === "xen1.json" && req.method === "POST" && env.ADMIN_XEN1_KEY && req.headers.get("authorization") === "Bearer " + env.ADMIN_XEN1_KEY;
  if (!xen1) await requireGoogleJob(req, env.ADMIN_FEED_SUBJECT, origin + "/internal/admin-feed");
  insist(/^[A-Za-z0-9][A-Za-z0-9._/@=+-]{0,900}$/.test(name) && !name.includes(".."), "Invalid feed name", 400);
  if (req.method === "GET") {
    const o = await env.STAGING.get(FEED + name);
    return o ? new Response(o.body, {headers: {"content-type": "application/json"}}) : new Response("not stored", {status: 404});
  }
  const body = await req.arrayBuffer();
  await env.STAGING.put(FEED + name, body, {httpMetadata: {contentType: req.headers.get("content-type") || "application/json"}});
  return Response.json({stored: name, bytes: body.byteLength});
}

// ---------- pages ----------

export async function admin(req, env) {
  const u = new URL(req.url);
  const p = u.pathname.replace(/\/+$/, "") || "/admin";
  if (p === "/admin/sign-in") return signIn(env, u.searchParams.get("code"));
  const me = await owner(req, env);
  if (!me) return page("Sign in", "<h1>Sign in</h1><p>The admin section needs your own passkey sign-in. " + a("/account", "Sign in") + ", then return to " + a("/admin", "the admin section") + ".</p>", 401);
  return show(req, env, u, p);
}
// For the owner's own assistant, after the connector has checked whose it is. Reading only.
export const adminRead = async (env, url) => {
  const p = url.pathname.replace(/\/+$/, "");
  insist(/^\/admin(?:\/|$)/.test(p) && p !== "/admin/sign-in", "Choose an admin page", 404);
  // A backup is a copy of the whole store, one-sided reviews and sign-in digests included.
  insist(!/^\/admin\/data\/file$/.test(p) || !(url.searchParams.get("key") || "").startsWith("backups/"), "Backups stay with the owner", 403);
  return show(new Request(url), {...env, sealed: true, DB: await sealedStore(env)}, url, p);
};
// The owner's store as his assistant may read it. Until both sides of a review have sealed, one side's report could
// reach the other, so every query on these tables reads a copy without it. This holds for every page, the raw tables included.
const seals = `(SELECT COUNT(s.commitment) FROM (SELECT draft,revision,commitment FROM main.referee_assignments
  UNION ALL SELECT draft,revision,commitment FROM main.referee_companions) s WHERE s.draft=t.draft AND s.revision=`;
// Work with a planted fault looks like any other until both reports are in. Nothing here tells an assistant which it is.
const planted = (draft) => `EXISTS(SELECT 1 FROM main.drafts z WHERE z.id=${draft} AND z.owner='${plantAccount}' AND z.status IN ('received','screening','review'))`;
const report = `CASE WHEN t.body IS NULL OR ${seals}t.revision)=2 THEN t.body ELSE '"Sealed. Shown once both sides have sealed."' END AS body,NULL AS salt,t.commitment`;
const blind = {
  drafts: `SELECT * FROM main.drafts t WHERE NOT ${planted("t.id")}`,
  review_controls: `SELECT * FROM main.review_controls t WHERE NOT EXISTS(SELECT 1 FROM main.drafts z WHERE z.owner=t.owner AND z.nonce=t.revision AND z.status IN ('received','screening','review'))`,
  planted_faults: `SELECT * FROM main.planted_faults t WHERE NOT ${planted("t.draft")}`,
  fault_scores: `SELECT * FROM main.fault_scores t WHERE NOT ${planted("t.draft")}`,
  plant_draws: `SELECT draft,revision,NULL AS due FROM main.plant_draws t WHERE NOT ${planted("t.draft")}`,
  referee_assignments: `SELECT t.draft,t.revision,t.seat,t.reviewer,t.assigned_at,${report} FROM main.referee_assignments t WHERE NOT ${planted("t.draft")}`,
  referee_companions: `SELECT t.draft,t.revision,t.reviewer,t.assigned_at,t.claude,t.codex,t.credit,t.packet,t.consent,${report} FROM main.referee_companions t WHERE NOT ${planted("t.draft")}`,
  assessments: `SELECT * FROM main.assessments t WHERE ${seals}t.proposal_sha)<>1`,
  control_scores: `SELECT * FROM main.control_scores t WHERE ${seals}t.revision)<>1`,
};
async function sealedStore(env) {
  const DB = env.DB;
  // Any other table that names a submission leaves the open planted ones out too. A name missing from one list only would give it away.
  const results = await all(env, "SELECT name,sql FROM sqlite_master WHERE type='table'");
  const views = {...Object.fromEntries(results.filter((t) => /[(,\s]draft TEXT\b/.test(t.sql || "")).map((t) => [t.name, `SELECT * FROM main.${t.name} t WHERE NOT ${planted("t.draft")}`])), ...blind};
  return {prepare(query) {
    const used = Object.keys(views).filter((name) => new RegExp("\\b" + name + "\\b").test(query));
    if (!used.length) return DB.prepare(query);
    insist(/^\s*SELECT\b/i.test(query), "Reading only", 403);
    return DB.prepare("WITH " + used.map((name) => name + " AS (" + views[name] + ")").join(",") + " " + query);
  }};
}
const shut = (env, key) => env.sealed && key.includes("/" + plantAccount + "/");
async function show(req, env, u, p) {
  const q = u.searchParams;
  if (p === "/admin") return view("Everything happening in Atlas", await overview(env), p);
  if (p === "/admin/researchers") return view("Researchers", await researchers(env), p);
  if (p.startsWith("/admin/researchers/")) return view("Researcher", await researcher(env, decodeURIComponent(p.slice(19))), "/admin/researchers");
  if (p === "/admin/missions") return view("Missions", await missions(env), p);
  if (p.startsWith("/admin/missions/")) return view("Mission", await mission(env, decodeURIComponent(p.slice(16))), "/admin/missions");
  if (p === "/admin/submissions") return view("Submissions", await submissions(env, q), p);
  if (p.startsWith("/admin/submissions/")) return view("Submission", await submission(env, decodeURIComponent(p.slice(19))), "/admin/submissions");
  if (p === "/admin/reviews") return view("Reviews and referees", await reviews(env), p);
  if (p === "/admin/known-failures") return view("Faults that a reader missed", await missed(env), "/admin/reviews");
  if (p === "/admin/certificates") return view("Certificates, claims and identity checks", await certificates(env), p);
  if (p === "/admin/correspondence") return view("Correspondence", await correspondence(env, q), p);
  const closing = /^\/admin\/correspondence\/threads\/([^/]+)\/close$/.exec(p);
  if (closing) {
    insist(req.method === "POST" && req.headers.get("origin") === u.origin, "Close a thread from its page", 405);
    const ref = decodeURIComponent(closing[1]);
    await env.DB.prepare("UPDATE author_threads SET state='closed',note=?,updated=? WHERE ref=? AND state NOT IN ('closed','stopped')")
      .bind("Closed by the owner", new Date().toISOString(), ref).run();
    return Response.redirect(u.origin + "/admin/correspondence/threads/" + encodeURIComponent(ref), 303);
  }
  if (p.startsWith("/admin/correspondence/threads/")) return view("Author thread " + decodeURIComponent(p.slice(30)), await authorThread(env, decodeURIComponent(p.slice(30))), "/admin/correspondence");
  if (p === "/admin/agents") return view("Agents", await agents(env), p);
  if (p.startsWith("/admin/agents/")) return view("Agent", await agent(env, p.slice(14)), "/admin/agents");
  if (p === "/admin/findings") return view("Papers and findings", await findings(env, q), p);
  if (p === "/admin/spending") return view("Spending", await spending(env), p);
  if (p === "/admin/problems") {
    const body=await problemInbox(req,env);
    return body instanceof Response?body:view("Software reports",body,p);
  }
  if (p === "/admin/data") return view("All data", await data(env), p);
  if (p.startsWith("/admin/data/table/")) return view("Table " + decodeURIComponent(p.slice(18)), await tableRows(env, decodeURIComponent(p.slice(18)), q), "/admin/data");
  if (p === "/admin/data/files") return view("Stored files", await files(env, q), "/admin/data");
  if (p === "/admin/data/file") return file(env, q);
  return view("Not found", "<p>No admin page at " + h(p) + ".</p>", p);
}

// ---------- overview ----------

async function overview(env) {
  const have = await tables(env);
  const map = await people(env);
  const runs = await feed(env, "runs.json");
  const xen1 = await feed(env, "xen1.json");
  const out = [];
  out.push(await block("Needs attention", async () => {
    const health = await serviceHealth(env);
    const offers = await rows(env, have, "offered_evidence", "SELECT record,mission,milestone,problem FROM offered_evidence WHERE problem IS NOT NULL");
    const faults = await rows(env, have, "confirmed_faults", "SELECT draft,note FROM confirmed_faults WHERE publication IS NULL AND note NOT LIKE 'submitted before%' AND draft<>''");
    return (health.ok ? "<p>Everything Atlas watches is working.</p>" : table([["What", (r) => AGENTS[r.what] ? a("/admin/agents/" + enc(r.what), r.what) : h(r.what)], ["Since", (r) => when(r.since)], ["What happened", (r) => h(r.detail)]], health.problems)) +
      "<p>The same list, without the links, is public at " + a("/api/v1/health", "/api/v1/health") + ". A check every six hours opens an issue when it is not empty.</p>" +
      (offers.length ? "<h3>Published results that could not go to referees</h3>" + table([["Result", (r) => '<a href="/records/' + enc(r.record) + '">' + h(r.record) + "</a>"], ["Step", (r) => h(r.milestone)], ["Why", (r) => h(r.problem)]], offers) : "") +
      (faults.length ? "<h3>Rejected work whose fault was not published</h3>" + table([["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8))], ["Why", (r) => h(r.note)]], faults) : "");
  }));
  out.push(await block("Running now", async () => {
    const jobs = runs?.data?.jobs || [];
    const running = jobs.flatMap((j) => (j.executions || []).filter((e) => !e.completed).map((e) => ({...e, job: j.name})));
    const leases = (xen1?.data?.leases || []).filter((l) => ["running", "granted", "queued"].includes(l.state));
    return fresh(runs, "Cloud job runs") +
      table([["Job", (r) => a("/admin/agents/" + enc(r.job), r.job)], ["Run", (r) => h(r.name)], ["Started", (r) => when(r.started)]], running, "No Cloud job is running.") +
      "<h3>xen1 work</h3>" + fresh(xen1, "xen1 state") +
      table([["Lease", (r) => h(r.lease_id)], ["State", (r) => h(r.state)], ["What", (r) => h(r.notes)], ["Granted", (r) => when(r.granted_at)]], leases, "Nothing is running or waiting on xen1 for Atlas.");
  }));
  out.push(await block("Problems collecting the outside state", async () => {
    const f = await feed(env, "problems.json");
    const list = f?.data?.problems || [];
    return fresh(f, "The latest collection") + (list.length ? "<ul>" + list.map((x) => '<li class="admin-error">' + h(x) + "</li>").join("") + "</ul>" : "<p>None.</p>");
  }));
  out.push(await block("Waiting on someone or something", async () => {
    const received = await rows(env, have, "drafts", "SELECT id,owner,proposal,nonce FROM drafts WHERE status='received'");
    const checks = await rows(env, have, "submission_checks_v2", "SELECT draft,nonce,status,verdict,due FROM submission_checks_v2 WHERE status<>'completed'");
    const seats = await rows(env, have, "referee_assignments", "SELECT draft,reviewer,assigned_at FROM referee_assignments WHERE body IS NULL");
    const openClaims = await rows(env, have, "certificate_claims", "SELECT id FROM certificate_claims WHERE status NOT IN ('minted','cancelled','expired')");
    const inbox = await rows(env, have, "author_messages", "SELECT id FROM author_messages WHERE direction='in' AND handled=0");
    const unmatched = await rows(env, have, "author_messages", "SELECT id FROM author_messages WHERE direction='in' AND kind='unmatched'");
    const disputed = await rows(env, have, "author_threads", "SELECT ref FROM author_threads WHERE state='disputed'");
    const failures = (runs?.data?.jobs || []).flatMap((j) => (j.executions || []).slice(0, 1).filter((e) => e.failed).map((e) => ({...e, job: j.name})));
    return pairs({
      "Submissions received, not yet decided": a("/admin/submissions?status=received", String(received.length)),
      "Automatic checks not finished": a("/admin/submissions?status=received", String(checks.length)),
      "Referee seats assigned, verdict not yet sealed": a("/admin/reviews", String(seats.length)),
      "Certificate claims not yet minted": a("/admin/certificates", String(openClaims.length)),
      "Author replies not yet answered by the reply agent": a("/admin/correspondence", String(inbox.length)),
      "Author threads where the author disputes the finding": disputed.length ? disputed.map((t) => a("/admin/correspondence/threads/" + enc(t.ref), t.ref)).join(", ") : "none",
      "Emails received that match no thread": a("/admin/correspondence", String(unmatched.length)),
      "Cloud jobs whose latest run failed": failures.length ? failures.map((f) => a("/admin/agents/" + enc(f.job), f.job)).join(", ") : "none",
    });
  }));
  out.push(await block("Counts", async () => {
    const count = async (t, where = "") => have.has(t) ? (await first(env, "SELECT COUNT(*) n FROM " + t + (where ? " WHERE " + where : ""))).n : "table not created yet";
    return pairs({
      "Accounts": a("/admin/researchers", String(map.size)),
      "Missions": a("/admin/missions", String(await count("revisions", "kind='question'"))),
      "Submissions (all states)": a("/admin/submissions", String(await count("drafts"))),
      "Submissions accepted": a("/admin/submissions?status=accepted", String(await count("drafts", "status='accepted'"))),
      "Referee verdicts sealed": String(await count("referee_assignments", "body IS NOT NULL")),
      "Certificates owed": a("/admin/certificates", String(await count("contribution_certificates"))),
      "Certificate claims": a("/admin/certificates", String(await count("certificate_claims"))),
      "Published records": String(await count("heads")),
    });
  }));
  out.push(await block("Latest activity", async () => {
    const events = await activity(env, have, map, runs);
    return table([["When", (r) => when(r.at)], ["What", (r) => r.what], ["Who", (r) => r.who || ""]], events.slice(0, 80), "No dated activity recorded.");
  }));
  return out.join("");
}

// Everything with a date, newest first.
async function activity(env, have, map, runs) {
  const ev = [];
  for (const j of runs?.data?.jobs || []) for (const e of (j.executions || []).slice(0, 5))
    ev.push({at: e.completed || e.started, what: a("/admin/agents/" + enc(j.name), j.name) + " run " + h(e.failed ? "failed" : e.completed ? "finished" : "started") + (e.outcome ? ": " + h(e.outcome) : "")});
  for (const r of await rows(env, have, "passkey_sessions", "SELECT k.owner,s.created FROM passkey_sessions s JOIN account_passkeys k ON k.id=s.credential ORDER BY s.created DESC LIMIT 50"))
    ev.push({at: r.created, what: "Signed in with a passkey", who: who(map, r.owner)});
  for (const r of await rows(env, have, "mission_crew", "SELECT account,mission,joined_at FROM mission_crew"))
    ev.push({at: r.joined_at, what: "Joined mission " + a("/admin/missions/" + enc(r.mission), r.mission), who: who(map, r.account)});
  for (const r of await rows(env, have, "referee_assignments", "SELECT draft,reviewer,assigned_at,body FROM referee_assignments"))
    ev.push({at: r.assigned_at, what: "Assigned as referee on " + a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8)) + (r.body ? " (verdict sealed)" : ""), who: who(map, r.reviewer)});
  for (const r of await rows(env, have, "submission_checks_v2", "SELECT draft,status,verdict,due FROM submission_checks_v2"))
    ev.push({at: r.due, what: "Automatic check " + h(r.status) + (r.verdict ? ", verdict " + h(r.verdict) : "") + " on " + a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8))});
  for (const r of await rows(env, have, "native_role_decisions", "SELECT account,role,reason,appointed_at FROM native_role_decisions"))
    ev.push({at: r.appointed_at, what: "Role set to " + h(r.role) + ": " + h(r.reason), who: who(map, r.account)});
  for (const r of await rows(env, have, "reviewer_fields", "SELECT reviewer,field,standing,appointed_at FROM reviewer_fields"))
    ev.push({at: r.appointed_at, what: "Appointed referee in " + h(r.field) + " (" + h(r.standing) + ")", who: who(map, r.reviewer)});
  for (const r of await rows(env, have, "referee_identity", "SELECT account,mode,verified_at FROM referee_identity WHERE verified_at IS NOT NULL"))
    ev.push({at: r.verified_at, what: "Identity verified by Stripe (" + h(r.mode) + " mode)", who: who(map, r.account)});
  for (const r of await rows(env, have, "admin_connector_calls", "SELECT at,account,tool FROM admin_connector_calls ORDER BY id DESC LIMIT 200"))
    ev.push({at: r.at, what: "Assistant called " + h(r.tool), who: who(map, r.account)});
  for (const r of await rows(env, have, "admin_mail", "SELECT sent_at,recipient,subject FROM admin_mail"))
    ev.push({at: r.sent_at, what: "Email sent to " + h(r.recipient) + ": " + h(r.subject)});
  return ev.filter((e) => e.at).sort((x, y) => stamp(y.at) - stamp(x.at));
}
const stamp = (v) => typeof v === "number" || /^\d{9,13}$/.test(String(v)) ? (Number(v) > 1e12 ? Number(v) : Number(v) * 1000) : Date.parse(v) || 0;

// ---------- researchers ----------

async function researchers(env) {
  const have = await tables(env);
  const list = await all(env, "SELECT id,credit,role,disabled FROM desk_accounts ORDER BY credit");
  const count = async (t, q) => have.has(t) ? new Map((await all(env, q)).map((r) => [r.k, r.n])) : new Map();
  const drafts = await count("drafts", "SELECT owner k, COUNT(*) n FROM drafts GROUP BY owner");
  const accepted = await count("drafts", "SELECT owner k, COUNT(*) n FROM drafts WHERE status='accepted' GROUP BY owner");
  const seats = await count("referee_assignments", "SELECT reviewer k, COUNT(*) n FROM referee_assignments GROUP BY reviewer");
  const crew = await count("mission_crew", "SELECT account k, COUNT(*) n FROM mission_crew GROUP BY account");
  const passkeys = await count("account_passkeys", "SELECT owner k, COUNT(*) n FROM account_passkeys WHERE revoked IS NULL GROUP BY owner");
  const lastIn = await count("passkey_sessions", "SELECT k.owner k, MAX(s.created) n FROM passkey_sessions s JOIN account_passkeys k ON k.id=s.credential GROUP BY k.owner");
  const email = await count("account_email_identities", "SELECT owner k, email n FROM account_email_identities");
  const verified = await count("referee_identity", "SELECT account k, mode||' '||COALESCE(verified_at,'not verified') n FROM referee_identity");
  const fields = await count("reviewer_fields", "SELECT reviewer k, GROUP_CONCAT(field||' ('||standing||')', '; ') n FROM reviewer_fields GROUP BY reviewer");
  const certs = await count("contribution_certificates", "SELECT account k, COUNT(*) n FROM contribution_certificates GROUP BY account");
  const lastCall = await count("admin_connector_calls", "SELECT account k, MAX(at)||' · '||(SELECT tool FROM admin_connector_calls c2 WHERE c2.account=c1.account ORDER BY id DESC LIMIT 1) n FROM admin_connector_calls c1 GROUP BY account");
  const n = (m, id) => h(m.get(id) ?? 0);
  return "<p>Every account, including the accounts Atlas's own agents use. Open a name for everything that account has done.</p>" +
    table([
      ["Name", (r) => a("/admin/researchers/" + enc(r.id), r.credit) + (r.disabled ? ' <span class="admin-error">disabled</span>' : "")],
      ["Role", (r) => h(r.role)], ["Email", (r) => h(email.get(r.id) || "")], ["Passkeys", (r) => n(passkeys, r.id)],
      ["Last sign-in", (r) => when(lastIn.get(r.id))], ["Assistant's latest call", (r) => lastCall.get(r.id) ? when(lastCall.get(r.id).split(" · ")[0]) + " " + h(lastCall.get(r.id).split(" · ")[1]) : ""], ["Stripe identity", (r) => h(verified.get(r.id) || "")],
      ["Referee fields", (r) => h(fields.get(r.id) || "")], ["Missions joined", (r) => n(crew, r.id)],
      ["Submissions", (r) => a("/admin/submissions?owner=" + enc(r.id), String(drafts.get(r.id) ?? 0))], ["Accepted", (r) => n(accepted, r.id)],
      ["Referee seats", (r) => n(seats, r.id)], ["Certificates owed", (r) => n(certs, r.id)],
    ], list);
}

async function researcher(env, id) {
  const have = await tables(env);
  const map = await people(env);
  const acc = await first(env, "SELECT id,credit,role,disabled FROM desk_accounts WHERE id=?", id);
  if (!acc) return "<p>No account " + h(id) + ".</p>";
  const out = [pairs({"Account id": h(acc.id), "Name": h(acc.credit), "Role": h(acc.role), "Disabled": acc.disabled ? "yes" : "no"})];
  const part = async (title, t, query, cols) => out.push(await block(title, async () => table(cols, await rows(env, have, t, query, id))));
  await part("Sign-in methods: passkeys", "account_passkeys", "SELECT label,rp,created,revoked FROM account_passkeys WHERE owner=?", [["Label", (r) => h(r.label)], ["Site", (r) => h(r.rp)], ["Added", (r) => when(r.created)], ["Revoked", (r) => when(r.revoked)]]);
  await part("Sign-in methods: email", "account_email_identities", "SELECT email,subject FROM account_email_identities WHERE owner=?", [["Email", (r) => h(r.email)], ["Google subject", (r) => h(r.subject)]]);
  await part("Sign-in methods: GitHub", "github_accounts", "SELECT login,github_id,linked_at FROM github_accounts WHERE owner=?", [["GitHub login", (r) => h(r.login)], ["GitHub id", (r) => h(r.github_id)], ["Linked", (r) => when(r.linked_at)]]);
  await part("Assistant keys (what their AI assistant signs in with)", "contributor_agent_keys", "SELECT label,target,issued_at,revoked_at FROM contributor_agent_keys WHERE owner=?", [["Label", (r) => h(r.label)], ["For", (r) => h(r.target)], ["Issued", (r) => when(r.issued_at)], ["Revoked", (r) => when(r.revoked_at)]]);
  await part("Sign-ins", "passkey_sessions", "SELECT s.created,s.expires,k.label FROM passkey_sessions s JOIN account_passkeys k ON k.id=s.credential WHERE k.owner=? ORDER BY s.created DESC LIMIT 100", [["Signed in", (r) => when(r.created)], ["Session ends", (r) => when(r.expires)], ["Passkey", (r) => h(r.label)]]);
  await part("Assistant tool requests, newest first", "admin_connector_calls", "SELECT at,tool FROM admin_connector_calls WHERE account=? ORDER BY id DESC LIMIT 500", [["When", (r) => when(r.at)], ["Tool", (r) => h(r.tool)]]);
  await part("Role decisions", "native_role_decisions", "SELECT role,reason,appointed_at FROM native_role_decisions WHERE account=?", [["Role", (r) => h(r.role)], ["Reason", (r) => h(r.reason)], ["When", (r) => when(r.appointed_at)]]);
  await part("Stripe identity check", "referee_identity", "SELECT * FROM referee_identity WHERE account=?", [["Mode", (r) => h(r.mode)], ["Checkout", (r) => h(r.checkout)], ["Stripe session", (r) => h(r.session)], ["Verified", (r) => when(r.verified_at) || "not verified"]]);
  await part("Referee qualification", "referee_qualifications", "SELECT account,skill,completed_at,score,receipt FROM referee_qualifications WHERE account=?", [["Record", (r) => text(r)]]);
  await part("Referee fields", "reviewer_fields", "SELECT field,mode,standing,appointed_at FROM reviewer_fields WHERE reviewer=?", [["Field", (r) => h(r.field)], ["Kind of work", (r) => h(r.mode)], ["Standing", (r) => h(r.standing)], ["Appointed", (r) => when(r.appointed_at)]]);
  await part("Missions joined", "mission_crew", "SELECT mission,joined_at FROM mission_crew WHERE account=?", [["Mission", (r) => a("/admin/missions/" + enc(r.mission), r.mission)], ["Joined", (r) => when(r.joined_at)]]);
  await part("Attempts without a result (shown to whoever takes the task next; remove one with the assistant tool remove_attempt)", "attempts", "SELECT id,about,tried,stopped,model,at FROM attempts WHERE account=? ORDER BY at DESC",
    [["Id", (r) => h(r.id)], ["Task", (r) => h(r.about)], ["Tried", (r) => text(r.tried)], ["Stopped by", (r) => text(r.stopped)], ["Model", (r) => h(r.model)], ["When", (r) => when(r.at)]]);
  out.push(await block("Submissions", async () => draftTable(env, have, map, await rows(env, have, "drafts", "SELECT * FROM drafts WHERE owner=?", id))));
  await part("Referee seats", "referee_assignments", "SELECT draft,seat,assigned_at,body FROM referee_assignments WHERE reviewer=?", [["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft)], ["Seat", (r) => h(r.seat)], ["Assigned", (r) => when(r.assigned_at)], ["Sealed verdict", (r) => text(json(r.body, r.body))]]);
  await part("Recusals", "review_recusals", "SELECT draft,reason,recused_at FROM review_recusals WHERE reviewer=?", [["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft)], ["Reason", (r) => h(r.reason)], ["When", (r) => when(r.recused_at)]]);
  await part("Certificates owed", "contribution_certificates", "SELECT contribution,draft,field,mode,record FROM contribution_certificates WHERE account=?", [["Certificate", (r) => h(r.contribution)], ["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft)], ["Field", (r) => h(r.field)], ["Kind", (r) => h(r.mode)], ["Record", (r) => h(r.record)]]);
  out.push(await block("Certificate claims", async () => claimTable(await rows(env, have, "certificate_claims", "SELECT * FROM certificate_claims WHERE account=? ORDER BY created_at DESC", id), map)));
  return out.join("");
}

// ---------- missions ----------

async function missionRows(env) {
  const list = await all(env, "SELECT r.id,r.revision,r.title,r.body,r.status FROM heads h JOIN revisions r USING(id,revision) WHERE r.kind='question'");
  return list.map((r) => {
    const body = json(r.body, {});
    let milestones = [];
    try { milestones = milestonesOf(body.content ? body : {content: body}) || []; } catch {}
    return {...r, body, milestones, status: json(r.status, {})};
  });
}
function targetOf(d) {
  const p = json(d.proposal, {});
  const t = typeof p.target === "string" ? json(p.target, {id: p.target}) : p.target || {};
  const ms = typeof p.milestone === "string" ? json(p.milestone, p.milestone) : p.milestone;
  return {p, mission: t.id, milestone: ms && typeof ms === "object" ? ms.id : ms};
}

async function missions(env) {
  const have = await tables(env);
  const list = await missionRows(env);
  const drafts = await rows(env, have, "drafts", "SELECT id,owner,status,proposal FROM drafts");
  const crew = await rows(env, have, "mission_crew", "SELECT mission,COUNT(*) n FROM mission_crew GROUP BY mission");
  const crewN = new Map(crew.map((r) => [r.mission, r.n]));
  const by = new Map();
  for (const d of drafts) {
    const t = targetOf(d);
    if (!t.mission) continue;
    const k = t.mission + "|" + t.milestone;
    by.set(k, [...(by.get(k) || []), d.status]);
  }
  const state = (m, ms) => {
    const s = by.get(m.id + "|" + ms.id) || [];
    return s.includes("accepted") ? "accepted" : s.includes("received") ? "submitted, in review" : s.length ? s.join(", ") : "open";
  };
  return "<p>Every mission on Atlas, with the state of each milestone taken from the submissions made against it.</p>" +
    table([
      ["Mission", (r) => a("/admin/missions/" + enc(r.id), r.title)],
      ["Disposition", (r) => h(r.status.question_disposition || "")],
      ["Field", (r) => h(r.body.content?.field || r.body.field || "")],
      ["Milestones", (r) => r.milestones.map((ms) => h(ms.id) + ": " + h(state(r, ms))).join("<br>")],
      ["Crew", (r) => h(crewN.get(r.id) || 0)],
    ], list);
}

async function mission(env, id) {
  const have = await tables(env);
  const map = await people(env);
  const m = (await missionRows(env)).find((r) => r.id === id);
  if (!m) return "<p>No mission " + h(id) + ".</p>";
  const drafts = (await rows(env, have, "drafts", "SELECT * FROM drafts")).filter((d) => targetOf(d).mission === id);
  const out = [pairs({"Title": h(m.title), "Record": a("/records/" + enc(m.id), m.id), "Revision": h(m.revision), "Status": text(m.status)})];
  out.push(await block("Crew", async () => table([["Researcher", (r) => who(map, r.account)], ["Joined", (r) => when(r.joined_at)]],
    await rows(env, have, "mission_crew", "SELECT account,joined_at FROM mission_crew WHERE mission=?", id))));
  for (const ms of m.milestones) {
    out.push(await block("Milestone " + ms.id + ": " + (ms.title || ""), async () =>
      pairs({"Task": text(ms.task, true), "Done when": text(ms.done_when, true), "Evidence accepted": h((ms.evidence || []).join(", ")), "Other fields": tree(ms)}) +
      "<h3>Submissions against this milestone</h3>" + await draftTable(env, have, map, drafts.filter((d) => targetOf(d).milestone === ms.id))));
  }
  out.push(await block("Submissions naming no milestone", async () => draftTable(env, have, map, drafts.filter((d) => !targetOf(d).milestone))));
  out.push(await block("The mission record in full", async () => tree(m.body)));
  return out.join("");
}

// ---------- submissions ----------

async function draftTable(env, have, map, drafts) {
  const checks = new Map((await rows(env, have, "submission_checks_v2", "SELECT draft,nonce,status,verdict FROM submission_checks_v2")).map((r) => [r.draft + r.nonce, r]));
  const seats = await rows(env, have, "referee_assignments", "SELECT draft,body FROM referee_assignments");
  const calc = new Set((await rows(env, have, "milestone_calculation_receipts", "SELECT draft FROM milestone_calculation_receipts")).map((r) => r.draft));
  return table([
    ["Submission", (d) => a("/admin/submissions/" + enc(d.id), targetOf(d).p.title || d.id)],
    ["By", (d) => who(map, d.owner)], ["Kind", (d) => h(targetOf(d).p.mode === "mission" ? "proposal for a new mission" : targetOf(d).p.mode)],
    ["Mission / milestone", (d) => { const t = targetOf(d); return t.mission ? a("/admin/missions/" + enc(t.mission), t.mission.split(":").pop().slice(0, 8)) + " " + h(t.milestone || "") : ""; }],
    ["Status", (d) => h(d.status)],
    ["Automatic check", (d) => { const c = checks.get(d.id + d.nonce); return c ? h(c.status) + (c.verdict ? ": " + h(c.verdict) : "") : "none"; }],
    ["Referee verdicts sealed", (d) => { const s = seats.filter((x) => x.draft === d.id); return s.length ? s.filter((x) => x.body).length + " of " + s.length : "no seats"; }],
    ["Rerun receipt", (d) => calc.has(d.id) ? "yes" : ""],
  ], drafts);
}

async function submissions(env, q) {
  const have = await tables(env);
  const map = await people(env);
  const where = [], args = [];
  if (q.get("status")) { where.push("status=?"); args.push(q.get("status")); }
  if (q.get("owner")) { where.push("owner=?"); args.push(q.get("owner")); }
  const drafts = await all(env, "SELECT * FROM drafts" + (where.length ? " WHERE " + where.join(" AND ") : ""), ...args);
  const statuses = await all(env, "SELECT status,COUNT(*) n FROM drafts GROUP BY status");
  return "<p>Show: " + [a("/admin/submissions", "all")].concat(statuses.map((s) => a("/admin/submissions?status=" + enc(s.status), s.status + " (" + s.n + ")"))).join(" · ") + "</p>" +
    (q.get("owner") ? "<p>Only submissions by " + who(map, q.get("owner")) + ".</p>" : "") + await draftTable(env, have, map, drafts);
}

async function submission(env, id) {
  const have = await tables(env);
  const map = await people(env);
  const d = await first(env, "SELECT * FROM drafts WHERE id=?", id);
  if (!d) return "<p>No submission " + h(id) + ".</p>";
  const t = targetOf(d);
  const out = [pairs({
    "Submission id": h(d.id), "By": who(map, d.owner), "Contact": h(d.contact), "Status": h(d.status),
    "Mission": t.mission ? a("/admin/missions/" + enc(t.mission), t.mission) : "none", "Milestone": h(t.milestone || ""),
    "Current version": h(d.nonce), "Publication": h(d.publication || "not published"),
  })];
  out.push(await block("What was submitted", async () => {
    const files = (t.p.artifacts || []).map((f) => ({...f}));
    return table([["File purpose", (f) => h(f.purpose)], ["Size", (f) => h(f.bytes)], ["Content", (f) => a("/admin/data/file?bucket=STAGING&key=" + enc("drafts/" + d.owner + "/" + f.sha256), "open")]], files, "No attached files.") +
      "<h3>Every field of the submission</h3>" + tree(t.p);
  }));
  out.push(await block("Feedback Atlas gave on the current version", async () => text(d.feedback, true)));
  out.push(await block("Earlier versions", async () => table([["Version", (r) => h(r.nonce)], ["Feedback", (r) => text(r.feedback)], ["Submission", (r) => tree(json(r.proposal, r.proposal))]],
    await rows(env, have, "draft_versions", "SELECT * FROM draft_versions WHERE draft=?", id))));
  for (const tbl of ["submission_checks", "submission_checks_v2"])
    out.push(await block("Automatic checks (" + tbl + ")", async () => table([["Version", (r) => h(r.nonce.slice(0, 12))], ["Status", (r) => h(r.status)], ["Due", (r) => when(r.due)], ["Verdict", (r) => h(r.verdict)], ["Report", (r) => text(r.report, true)], ["Model interaction", (r) => h(r.interaction)]],
      await rows(env, have, tbl, "SELECT * FROM " + tbl + " WHERE draft=?", id))));
  out.push(await block("Rerun of the calculation", async () => table([["Version", (r) => h(r.revision.slice(0, 12))], ["Receipt", (r) => tree(json(r.body, r.body))], ["Excerpts", (r) => text(r.excerpts)]],
    await rows(env, have, "milestone_calculation_receipts", "SELECT * FROM milestone_calculation_receipts WHERE draft=?", id))));
  out.push(await block("Lean proof replays", async () => table([["Version", (r) => h(r.revision.slice(0, 12))], ["Receipt", (r) => tree(json(r.body, r.body))]],
    await rows(env, have, "milestone_proof_receipts", "SELECT * FROM milestone_proof_receipts WHERE draft=?", id))));
  out.push(await block("Referee seats and verdicts", async () => table([["Seat", (r) => h(r.seat)], ["Referee", (r) => who(map, r.reviewer)], ["Assigned", (r) => when(r.assigned_at)], ["Verdict", (r) => r.body ? tree(json(r.body, r.body)) : "not yet sealed"]],
    await rows(env, have, "referee_assignments", "SELECT * FROM referee_assignments WHERE draft=?", id))));
  out.push(await block("Assessments", async () => table([["By", (r) => who(map, r.reviewer)], ["Assessment", (r) => tree(json(r.body, r.body))]],
    await rows(env, have, "assessments", "SELECT * FROM assessments WHERE draft=?", id))));
  out.push(await block("Senior review", async () => table([["Reviewer", (r) => who(map, r.reviewer)], ["Assigned", (r) => when(r.assigned_at)], ["Verdict", (r) => r.body ? tree(json(r.body, r.body)) : "not yet sealed"]],
    await rows(env, have, "senior_reviews", "SELECT * FROM senior_reviews WHERE draft=?", id))));
  out.push(await block("Recusals", async () => table([["Referee", (r) => who(map, r.reviewer)], ["Reason", (r) => h(r.reason)], ["When", (r) => when(r.recused_at)]],
    await rows(env, have, "review_recusals", "SELECT * FROM review_recusals WHERE draft=?", id))));
  out.push(await block("Returned for a technical reason", async () => table([["Version", (r) => h(r.revision.slice(0, 12))], ["Reason", (r) => text(r.reason, true)], ["Evidence", (r) => text(r.evidence)]],
    await rows(env, have, "technical_returns", "SELECT * FROM technical_returns WHERE draft=?", id))));
  out.push(await block("Certificate", async () => table([["Certificate", (r) => tree(r)]],
    await rows(env, have, "contribution_certificates", "SELECT * FROM contribution_certificates WHERE draft=?", id))));
  return out.join("");
}

// ---------- reviews ----------

async function reviews(env) {
  const have = await tables(env);
  const map = await people(env);
  const out = ["<p>" + a("/admin/known-failures", "Faults that a reader missed") + "</p>"];
  out.push(await block("Referee seats", async () => table([["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8))], ["Seat", (r) => h(r.seat)], ["Referee", (r) => who(map, r.reviewer)], ["Assigned", (r) => when(r.assigned_at)], ["Verdict", (r) => r.body ? tree(json(r.body, r.body)) : "not yet sealed"]],
    await rows(env, have, "referee_assignments", "SELECT * FROM referee_assignments ORDER BY assigned_at DESC"))));
  out.push(await block("Referees appointed to fields", async () => table([["Referee", (r) => who(map, r.reviewer)], ["Field", (r) => h(r.field)], ["Kind of work", (r) => h(r.mode)], ["Standing", (r) => h(r.standing)], ["Appointed", (r) => when(r.appointed_at)]],
    await rows(env, have, "reviewer_fields", "SELECT * FROM reviewer_fields"))));
  out.push(await block("Qualification attempts", async () => table([["Attempt", (r) => tree(r)]], await rows(env, have, "referee_qualifications", "SELECT id,account,skill,score,completed_at,receipt FROM referee_qualifications"))));
  out.push(await block("Planted-fault checks on referees", async () => table([["Referee", (r) => who(map, r.reviewer)], ["Field", (r) => h(r.field)], ["Expected", (r) => h(r.expected)], ["Correct", (r) => r.correct===-1 ? "unresolved" : r.correct===1 ? "yes" : "no"]],
    await rows(env, have, "control_scores", "SELECT * FROM control_scores"))));
  out.push(await block("Faults planted by the program", async () => {
    const scored = await rows(env, have, "fault_scores", "SELECT * FROM fault_scores ORDER BY side");
    return table([["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8))], ["Copied from", (r) => r.source ? a("/admin/submissions/" + enc(r.source), r.source.slice(0, 8)) : "Atlas’s own record"], ["Kind of work", (r) => h(r.work)], ["Field", (r) => h(r.field)], ["Fault", (r) => h(r.kind) + "<br>" + text(r.sentence)],
      ["Reports", (r) => scored.filter((s) => s.draft === r.draft && s.revision === r.revision).map((s) => h((s.assistant || "the referee") + (s.model ? ", " + s.model : "") + ": " + (s.caught===-1 ? "fault identification unresolved" : s.caught ? "found it" : "accepted it"))).join("<br>") || "none yet"], ["Planted", (r) => when(r.planted)]],
      await rows(env, have, "planted_faults", "SELECT * FROM planted_faults ORDER BY planted DESC"));
  }));
  out.push(await block("Assistants that have to pass the assessment again", async () => table([["Referee", (r) => who(map, r.reviewer)], ["Assistant", (r) => h(r.assistant)], ["Field", (r) => h(r.field)], ["Held", (r) => when(r.held)], ["Passed again", (r) => r.cleared ? when(r.cleared) : "not yet"]],
    await rows(env, have, "assistant_holds", "SELECT * FROM assistant_holds ORDER BY held DESC"))));
  out.push(await block("Referees held from reviewing", async () => table([["Referee", (r) => who(map, r.reviewer)], ["Field", (r) => h(r.field)], ["Held", (r) => when(r.held_at)], ["Cleared at score", (r) => h(r.cleared_score)]],
    await rows(env, have, "review_holds", "SELECT * FROM review_holds"))));
  out.push(await block("Referee pairs held together", async () => table([["Pair", (r) => who(map, r.first) + " and " + who(map, r.second)], ["Month", (r) => h(r.month)], ["Evidence", (r) => text(r.evidence)], ["Held", (r) => when(r.held_at)]],
    await rows(env, have, "referee_pair_holds", "SELECT * FROM referee_pair_holds"))));
  out.push(await block("Senior reviews", async () => table([["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8))], ["Reviewer", (r) => who(map, r.reviewer)], ["Assigned", (r) => when(r.assigned_at)], ["Verdict", (r) => r.body ? tree(json(r.body, r.body)) : "not yet sealed"]],
    await rows(env, have, "senior_reviews", "SELECT * FROM senior_reviews"))));
  return out.join("");
}

async function missed(env) {
  const list = await knownFailures(env);
  return "<p>Each of these joins the known cases for its kind of work, and the next version of the instructions has to find it. The text under a case is the case as the private set keeps it.</p>" +
    (list.length ? list.map((c) => "<h2>" + h(c.why) + "</h2><p>" + h(c.field) + " · " + h(c.set) + " · " + when(c.found) + (c.missed_by ? " · accepted by " + h(c.missed_by.join(", ")) : "") + "</p><p>" + h(c.fault.sentence || "") + "</p><p>" + h(c.fault.because) + "</p>" +
      "<details><summary>The case as data</summary><pre class=admin-pre>" + h(JSON.stringify(c)) + "</pre></details>").join("") : "<p>None yet.</p>");
}

// ---------- certificates ----------

async function certificates(env) {
  const have = await tables(env);
  const map = await people(env);
  const out = [];
  out.push(pairs({
    "Network": h(env.CERTIFICATE_CHAIN_ID ? "chain " + env.CERTIFICATE_CHAIN_ID : "not set: certificates are off on this site"),
    "Contract": h(env.CERTIFICATE_CONTRACT || "not set"), "Stripe identity mode": h(env.STRIPE_IDENTITY_MODE || "not set"),
    "Stripe key present": env.STRIPE_IDENTITY_KEY ? "yes" : "no", "Referee fee price": h(env.STRIPE_REFEREE_PRICE || "not set"),
    "Operator email": h(env.CERTIFICATE_OPERATOR_EMAIL || "not set"), "Sends from": h(env.CERTIFICATE_EMAIL_FROM || "not set"),
  }));
  out.push(await block("Certificates owed", async () => table([["Researcher", (r) => who(map, r.account)], ["Submission", (r) => a("/admin/submissions/" + enc(r.draft), r.draft.slice(0, 8))], ["Field", (r) => h(r.field)], ["Kind", (r) => h(r.mode)], ["Certificate", (r) => h(r.contribution)]],
    await rows(env, have, "contribution_certificates", "SELECT * FROM contribution_certificates"))));
  out.push(await block("Claims", async () => claimTable(await rows(env, have, "certificate_claims", "SELECT * FROM certificate_claims ORDER BY created_at DESC"), map)));
  out.push(await block("Sanctions screenings", async () => table([["Claim", (r) => h(r.claim)], ["Screening receipt", (r) => tree(json(r.receipt, r.receipt))]],
    await rows(env, have, "certificate_screenings", "SELECT * FROM certificate_screenings ORDER BY seq DESC"))));
  out.push(await block("Blockchain jobs: recording owed certificates and minting claimed ones", async () => table([
    ["Job", (r) => h(r.job)], ["Kind", (r) => h(r.role)], ["Status", (r) => h(r.status)], ["Certificate", (r) => h(r.contribution)], ["Claim", (r) => h(r.claim || "")],
    ["Network", (r) => h(r.chain)], ["Transaction", (r) => h(r.tx_hash || "")], ["Block", (r) => h(r.block_number ?? "")]],
    await rows(env, have, "certificate_chain_jobs", "SELECT * FROM certificate_chain_jobs"))));
  out.push(await block("Stripe identity checks", async () => table([["Account", (r) => who(map, r.account)], ["Mode", (r) => h(r.mode)], ["Checkout", (r) => h(r.checkout)], ["Session", (r) => h(r.session)], ["Verified", (r) => when(r.verified_at) || "not verified"]],
    await rows(env, have, "referee_identity", "SELECT * FROM referee_identity"))));
  return out.join("");
}

function claimTable(list, map) {
  return table([
    ["Researcher", (r) => who(map, r.account)], ["Status", (r) => h(r.status)], ["Started", (r) => when(r.created_at)], ["Deadline", (r) => when(r.deadline)],
    ["Legal name", (r) => h(r.legal_name)], ["Date of birth", (r) => h(r.date_of_birth || "")], ["Lives in", (r) => h(r.residence) + (r.region ? ", " + h(r.region) : "")],
    ["Connected from", (r) => h(r.network_country || "") + (r.network_region ? ", " + h(r.network_region) : "")], ["Wallet", (r) => h(r.wallet)],
    ["Certificate", (r) => h(r.contribution)], ["Everything recorded", (r) => tree(r)],
  ], list);
}

// ---------- correspondence ----------

async function correspondence(env, q) {
  const have = await tables(env);
  const map = await people(env);
  const only = q.get("account");
  const items = [];
  const drafts = new Map((await all(env, "SELECT id,owner,proposal,feedback,nonce FROM drafts")).map((d) => [d.id, d]));
  const about = (draft) => a("/admin/submissions/" + enc(draft), targetOf(drafts.get(draft) || {}).p.title || draft);
  for (const r of await rows(env, have, "admin_mail", "SELECT * FROM admin_mail"))
    items.push({at: r.sent_at, from: h(r.sender), to: h(r.recipient), about: h(r.subject), kind: "Email", body: r.body});
  for (const t of ["submission_checks", "submission_checks_v2"])
    for (const r of await rows(env, have, t, "SELECT * FROM " + t + " WHERE report IS NOT NULL"))
      items.push({at: r.due, from: "Atlas automatic check", to: who(map, drafts.get(r.draft)?.owner), owner: drafts.get(r.draft)?.owner, about: about(r.draft), kind: "Check report (" + h(r.verdict || r.status) + ")", body: r.report});
  for (const d of drafts.values()) if (d.feedback)
    items.push({from: "Atlas", to: who(map, d.owner), owner: d.owner, about: about(d.id), kind: "Feedback on the current version", body: d.feedback});
  for (const r of await rows(env, have, "draft_versions", "SELECT draft,nonce,feedback FROM draft_versions WHERE feedback IS NOT NULL AND feedback<>''"))
    items.push({from: "Atlas", to: who(map, drafts.get(r.draft)?.owner), owner: drafts.get(r.draft)?.owner, about: about(r.draft), kind: "Feedback on an earlier version", body: r.feedback});
  for (const r of await rows(env, have, "assessments", "SELECT * FROM assessments"))
    items.push({from: who(map, r.reviewer), owner: r.reviewer, to: who(map, drafts.get(r.draft)?.owner), about: about(r.draft), kind: "Assessment", body: json(r.body, r.body)});
  for (const r of await rows(env, have, "referee_assignments", "SELECT * FROM referee_assignments WHERE body IS NOT NULL"))
    items.push({at: r.assigned_at, from: who(map, r.reviewer), owner: r.reviewer, to: "Atlas (sealed)", about: about(r.draft), kind: "Referee verdict", body: json(r.body, r.body)});
  for (const r of await rows(env, have, "technical_returns", "SELECT * FROM technical_returns"))
    items.push({from: "Atlas", to: who(map, drafts.get(r.draft)?.owner), owner: drafts.get(r.draft)?.owner, about: about(r.draft), kind: "Returned for a technical reason", body: r.reason});
  for (const r of await rows(env, have, "author_exchanges", "SELECT * FROM author_exchanges")) {
    items.push({at: r.asked, from: who(map, r.sender), owner: r.sender, to: who(map, r.recipient), about: h(r.report), kind: "Question to an author", body: r.question});
    if (r.reply) items.push({at: r.answered, from: who(map, r.recipient), owner: r.recipient, to: who(map, r.sender), about: h(r.report), kind: "Author's reply", body: r.reply});
  }
  for (const r of await rows(env, have, "author_messages", "SELECT * FROM author_messages"))
    items.push({at: r.at, from: h(r.sender), to: h(r.recipients), kind: (r.direction === "in" ? "Email from an author (" : "Email to authors (") + h(r.kind) + (r.direction === "in" && !r.handled ? ", not yet answered" : "") + ")",
      about: r.thread ? a("/admin/correspondence/threads/" + enc(r.thread), r.subject || r.thread) : h(r.subject) + " (matches no thread)", body: r.body});
  const shown = only ? items.filter((i) => i.owner === only) : items;
  shown.sort((x, y) => stamp(y.at) - stamp(x.at));
  const kinds = [...new Set(items.map((i) => i.kind.replace(/ \(.*/, "")))];
  return "<p>Every message Atlas has sent or received and every written judgement on submitted work, newest first. Items with no recorded time are listed after dated ones. " +
    (only ? "Only items involving " + who(map, only) + ". " + a("/admin/correspondence", "Show all") + "." : "") + "</p><p>Kinds held: " + h(kinds.join(", ") || "none") + ".</p>" +
    '<p class="admin-none">No email had been sent before this log existed; emails are logged from the day this section went live.</p>' +
    await block("Author threads", async () => {
      const threads = await rows(env, have, "author_threads", "SELECT * FROM author_threads ORDER BY created DESC");
      const people = await rows(env, have, "author_recipients", "SELECT thread,email FROM author_recipients");
      const sup = await rows(env, have, "mail_suppressions", "SELECT * FROM mail_suppressions ORDER BY at DESC");
      return "<p>One thread per finding emailed to a paper's authors. States: sending, sent (no reply yet), replied (reply waiting for the reply agent), answered, disputed, agreed, stopped (every recipient asked for no email), closed.</p>" +
        table([["Ref", (t) => a("/admin/correspondence/threads/" + enc(t.ref), t.ref)], ["State", (t) => h(t.state)], ["Paper", (t) => h(t.paper + " " + (t.paper_title || ""))],
          ["Finding", (t) => h(t.finding)], ["To", (t) => h(people.filter((p) => p.thread === t.ref).map((p) => p.email).join(", "))], ["Started", (t) => when(t.created)], ["Last change", (t) => when(t.updated)]], threads, "No author has been emailed yet.") +
        "<h3>Addresses that asked for no email</h3>" + table([["Address", (r) => h(r.email)], ["Since", (r) => when(r.at)], ["How", (r) => h(r.reason)], ["Thread", (r) => r.thread ? a("/admin/correspondence/threads/" + enc(r.thread), r.thread) : ""]], sup, "None.");
    }) +
    table([["When", (r) => when(r.at) || "not recorded"], ["Kind", (r) => h(r.kind)], ["From", (r) => r.from || ""], ["To", (r) => r.to || ""], ["About", (r) => r.about || ""], ["Message", (r) => typeof r.body === "object" ? tree(r.body) : text(r.body)]], shown);
}

export {logMail} from "./mail.mjs";

// Keep only request categories. Even a caller-supplied tool name can contain private text.
const connectorTools=new Set(["report_attempt","atlas_connection","contribute","read_paper","start","next_milestone","get_task","submit","revise","correct_sentences","get_submission","my_work","get_assessment","draft_assessment","review","next_review","submit_review"]);
export async function logConnector(env, researcher, req) {
  try {
    const body = await req.json().catch(() => null);
    const calls = (Array.isArray(body) ? body : [body]).filter((m) => m && m.method === "tools/call");
    if (!calls.length) return;
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_connector_calls(id INTEGER PRIMARY KEY, at TEXT NOT NULL, account TEXT NOT NULL, tool TEXT NOT NULL, arguments TEXT)").bind().run();
    for (const m of calls)
      await env.DB.prepare("INSERT INTO admin_connector_calls(at,account,tool) VALUES(?,?,?)")
        .bind(new Date().toISOString(), researcher.id, connectorTools.has(m.params?.name)?m.params.name:"other").run();
  } catch (e) {
    console.error("connector call not recorded");
  }
}

async function authorThread(env, ref) {
  const have = await tables(env);
  insist(have.has("author_threads"), "No author thread exists yet", 404);
  const t = await first(env, "SELECT * FROM author_threads WHERE ref=?", ref);
  insist(t, "No such thread", 404);
  const people = await all(env, "SELECT r.email,r.name,r.source,s.at AS stopped,s.reason FROM author_recipients r LEFT JOIN mail_suppressions s ON s.email=r.email WHERE r.thread=?", ref);
  const msgs = await all(env, "SELECT * FROM author_messages WHERE thread=? ORDER BY id", ref);
  const raw = (k) => k ? a("/admin/data/file?bucket=STAGING&key=" + enc(k), "raw message") : "";
  return pairs({"State": h(t.state), "Note from the reply agent": text(t.note || "none"), "Paper": h(t.paper + " " + (t.paper_title || "")), "Finding": h(t.finding),
    "Subject": h(t.subject), "Started": when(t.created), "Last change": when(t.updated)}) +
    (["closed", "stopped"].includes(t.state) ? "" : "<form method=post action=\"/admin/correspondence/threads/" + enc(ref) + "/close\"><button>Close this thread</button></form><p>Closing stops Atlas from writing to this thread again; replies that arrive are still stored.</p>") +
    "<h2>Recipients</h2>" + table([["Address", (r) => h(r.email)], ["Name", (r) => h(r.name)], ["Where the address came from", (r) => h(r.source)], ["Asked for no email", (r) => r.stopped ? when(r.stopped) + " (" + h(r.reason) + ")" : "no"]], people) +
    "<h2>Messages</h2>" + (msgs.map((m) => "<section class=admin-section><h3>" + (m.direction === "in" ? "From " : "To ") + h(m.direction === "in" ? m.sender : m.recipients) + " · " + when(m.at) + " · " + h(m.kind) +
      (m.written_by ? " · written by " + h(m.written_by) : "") + (m.direction === "in" ? (m.handled ? " · handled" : " · not yet answered") : "") + " " + raw(m.raw_key) + "</h3><p>" + h(m.subject) + "</p>" + text(m.body, true) + "</section>").join("") || "<p>None.</p>") +
    "<h2>The finding as emailed</h2>" + tree(json(t.finding_json)) + "<h2>Checks made before sending</h2>" + tree(json(t.preparation));
}

// ---------- agents (from the feed) ----------

const AGENTS = {
  "paper-reader": "Reads papers on xen1 with Claude: records each claim with a word-for-word quotation, referees those claims, answers the paper's questions and reruns its calculations.",
  "atlas-hosted-scout": "Searches Atlas's records for open problems and designs missions with milestones, including a fixed Lean statement for proof milestones.",
  "atlas-mission-taker": "Works open milestones with Gemini and submits the work to the submission desk.",
  "atlas-author-mail": "Chooses machine-checked errors to email to their papers' authors, checks the paper is on its latest arXiv version and that the error is not already reported, takes author addresses from the paper's LaTeX, and answers authors' replies with Gemini.",
  "atlas-milestones": "The milestone checker: tests each new Lean statement, reruns submitted calculations and runs both proof checkers, in isolation.",
  "atlas-milestones-preview": "The milestone checker pointed at the preview site.",
  "atlas-merlin": "Decides which paper errors and discoveries found in Atlas's records are real, and admits them.",
  "atlas-mission-advice": "Writes advice on submitted mission proposals for the editor.",
  "atlas-certificate-recorder": "Records owed certificates on the blockchain ledger.",
  "atlas-certificate-relayer": "Mints claimed certificates to the researcher's wallet and pays the network fee.",
  "atlas-corpus": "Publishes the research repository's records to the site.",
  "atlas-current-formal-index": "Keeps the index of formal Lean statements current.",
  "atlas-ofac-copy": "Copies the US sanctions list for wallet screening.",
  "atlas-private-backup": "Backs up the site's private store.",
  "atlas-private-restore": "Checks that the private backup restores.",
  "atlas-public-recovery": "Keeps a recoverable copy of the public record.",
  "atlas-source-inventory": "Lists the archived paper sources.",
  "atlas-admin-feed": "Collects everything on this page that runs outside the site: Cloud job runs and logs, agents' working files, spending and the Google Cloud bill.",
};

async function agents(env) {
  const runs = await feed(env, "runs.json");
  const xen1 = await feed(env, "xen1.json");
  const spend = await feed(env, "spend.json");
  const jobs = runs?.data?.jobs || [];
  const s = spend?.data?.agents || {};
  const rowsOut = jobs.map((j) => ({j, last: (j.executions || [])[0]}));
  return fresh(runs, "Cloud job runs") +
    table([
      ["Agent", (r) => a("/admin/agents/" + enc(r.j.name), r.j.name)], ["What it does", (r) => h(AGENTS[r.j.name] || "")],
      ["Schedule", (r) => h(r.j.schedule || "on demand") + (r.j.paused ? " (paused)" : "")],
      ["Latest run", (r) => r.last ? when(r.last.started) + " · " + h(r.last.failed ? "failed" : r.last.completed ? "finished" : "running") : "none"],
      ["Latest outcome", (r) => text(r.last?.outcome)],
      ["Spent / limit (US dollars)", (r) => s[r.j.name] ? h(money(s[r.j.name].spent) + " / " + (s[r.j.name].limit ? money(s[r.j.name].limit) : "no limit")) : ""],
    ], rowsOut, "No jobs collected yet.") +
    "<h2>" + a("/admin/agents/paper-reader", "Paper reader on xen1") + "</h2><p>" + h(AGENTS["paper-reader"]) + "</p>" + fresh(xen1, "xen1 state");
}
const money = (v) => "$" + Number(v || 0).toFixed(2);

async function agent(env, name) {
  const runs = await feed(env, "runs.json");
  const out = [];
  if (name === "paper-reader") return reader(env);
  const j = (runs?.data?.jobs || []).find((x) => x.name === name);
  out.push("<p>" + h(AGENTS[name] || "") + "</p>" + fresh(runs, "Cloud job runs"));
  if (j) {
    out.push(pairs({"Schedule": h(j.schedule || "on demand"), "Paused": j.paused ? "yes" : "no", "Image": h(j.image), "Settings": tree(j.env || {})}));
    out.push(await block("Runs", async () => table([
      ["Run", (e) => h(e.name)], ["Started", (e) => when(e.started)], ["Ended", (e) => when(e.completed)],
      ["Result", (e) => h(e.failed ? "failed" : e.completed ? "finished" : "running")], ["What it logged", (e) => text((e.logs || []).join("\n"))],
    ], j.executions || [])));
  }
  const special = {"atlas-hosted-scout": scout, "atlas-mission-taker": taker, "atlas-merlin": merlinView, "atlas-mission-advice": advice, "atlas-author-mail": authorMailView};
  if (special[name]) out.push(await block("Its working state", () => special[name](env)));
  out.push(await block("Its stored files", async () => {
    const idx = await feed(env, "gcs-index.json");
    const bucket = (runs?.data?.buckets || {})[name];
    const objects = (idx?.data?.objects || []).filter((o) => bucket && o.bucket === bucket);
    return bucket ? table([["File", (o) => a("/admin/data/file?bucket=FEED&key=" + enc("gcs/" + o.bucket + "/" + o.name), o.name)], ["Size", (o) => h(o.size)], ["Updated", (o) => when(o.updated)]], objects)
      : '<p class="admin-none">This job keeps no files of its own.</p>';
  }));
  return out.join("");
}

const gcs = (env, bucket, key) => feed(env, "gcs/" + bucket + "/" + key);

async function scout(env) {
  const f = await gcs(env, "aether-xeroth-atlas-scout", "scout/current.json");
  if (!f) return fresh(null, "The scout's state");
  const s = f.data;
  return fresh(f, "The scout's state") + pairs({"Working on": s.active?.owner_draft ? "a new version of its proposal " + a("/admin/submissions/" + enc(s.active.owner_draft), s.active.owner_draft) : h(s.active?.unit || "nothing"), "Stage": h(s.active?.stage || ""), "Proposals designed": h((s.designed || []).length)}) +
    "<h3>Proposals it has designed</h3>" + table([["Proposal", (d) => tree(d)]], Object.entries(s.designed || {}).map(([k, v]) => ({k, ...v}))) +
    "<h3>What it is working on, in full</h3>" + tree(s.active || {}) + "<h3>Everything else it keeps</h3>" + tree(Object.fromEntries(Object.entries(s).filter(([k]) => !["active", "designed"].includes(k))));
}

async function taker(env) {
  const f = await gcs(env, "aether-xeroth-atlas-taker", "taker/current.json");
  if (!f) return fresh(null, "The taker's state");
  const s = f.data;
  const done = Object.entries(s.done || {}).map(([k, v]) => ({k, ...v}));
  const spend = Object.values(s.spend || {});
  const byRole = {};
  for (const v of spend) byRole[v.role] = (byRole[v.role] || 0) + (v.usd || 0);
  return fresh(f, "The taker's state") + pairs(Object.fromEntries(Object.entries(byRole).map(([k, v]) => ["Spent on " + k, h(money(v))]))) +
    "<h3>Milestones it has finished with</h3>" + table([["Milestone", (r) => h(r.k)], ["Outcome", (r) => h(r.status)], ["Rounds", (r) => h(r.rounds)], ["When", (r) => when(r.at)], ["Reason or problems", (r) => text(r.reason || r.problems)]], done) +
    "<h3>Ready to submit</h3>" + tree(s.ready || {}) + "<h3>Everything else it keeps</h3>" + tree(Object.fromEntries(Object.entries(s).filter(([k]) => !["done", "spend", "ready"].includes(k))));
}

async function merlinView(env) {
  const f = await gcs(env, "aether-xeroth-atlas-merlin", "merlin/current.json");
  if (!f) return fresh(null, "Merlin's state");
  const s = f.data;
  return fresh(f, "Merlin's state") + pairs({"Admitted findings": a("/admin/findings", String((s.ledger || []).length)), "Pending": h((s.pending || []).length), "Rejected": h((s.rejected || []).length), "Re-read judgements": h(Object.keys(s.backlog_reviews || {}).length)}) +
    "<h3>Pending findings</h3>" + table([["Finding", (r) => tree(r)]], s.pending || []) +
    "<h3>Rejected findings</h3>" + table([["Finding", (r) => tree(r)]], s.rejected || []);
}

async function advice(env) {
  const idx = await feed(env, "gcs-index.json");
  const list = (idx?.data?.objects || []).filter((o) => o.bucket === "aether-xeroth-atlas-mission-advice" && o.name.startsWith("proposals/"));
  const out = [];
  for (const o of list.slice(0, 200)) {
    const f = await gcs(env, o.bucket, o.name);
    const s = f?.data || {};
    out.push({o, s});
  }
  return table([["Proposal", (r) => a("/admin/submissions/" + enc(r.o.name.split("/")[2]), r.o.name.split("/")[2])], ["Status", (r) => h(r.s.status)], ["Problem", (r) => text(r.s.validation_error ? r.s.validation_error + ": " + (r.s.citation_error || r.s.validation_detail || "") : "")], ["Advice", (r) => r.s.recommendation ? tree(r.s.recommendation) : "none"]], out);
}

// What the author-mail job decided about each machine-checked error before any email was sent.
async function authorMailView(env) {
  const idx = await feed(env, "gcs-index.json");
  const list = (idx?.data?.objects || []).filter((o) => o.bucket === "aether-xeroth-atlas-author-mail" && /^author-mail\/prepare\/[^/]+\/[^/]+\/result\.json$/.test(o.name));
  const out = [];
  for (const o of list.slice(0, 300)) out.push({o, s: (await gcs(env, o.bucket, o.name))?.data || {}});
  const words = {ready: "ready to send", pending: "search still running", known: "already reported, not sent", newer_version: "a newer arXiv version exists, not sent",
    machine_check_does_not_show_error: "the machine check does not establish the error, not sent", no_address: "no author address found, not sent", requires_attention: "the search answer could not be used"};
  return "<p>Each machine-checked error the job has considered, and what it found. Sent emails are under " + a("/admin/correspondence", "Correspondence") + ".</p>" +
    table([["Finding", (r) => h(r.s.finding)], ["Paper", (r) => h(r.s.paper)], ["Decision", (r) => h(words[r.s.status] || r.s.status)],
      ["Search", (r) => text(r.s.search ? (r.s.search.known === false ? "Not reported. " : "Reported or unsure. ") + (r.s.search.summary || "") : "")],
      ["Machine check", (r) => text(r.s.machine_check_reason || "")], ["Addresses", (r) => text((r.s.recipients || r.s.addresses_from_source || []).map((x) => x.email + " (" + x.source + ")").join("\n"))],
      ["Everything recorded", (r) => tree(r.s)]], out, "The job has not considered any error yet.");
}

async function reader(env) {
  const f = await feed(env, "xen1.json");
  const s = f?.data || {};
  return "<p>" + h(AGENTS["paper-reader"]) + "</p>" + fresh(f, "xen1 state") +
    pairs({"Papers by field and state": text(s.papers_summary, true)}) +
    "<h3>Atlas leases on xen1</h3>" + table([["Lease", (r) => h(r.lease_id)], ["State", (r) => h(r.state)], ["What", (r) => h(r.notes)], ["Requested", (r) => when(r.requested_at)], ["Ended", (r) => when(r.ended_at)], ["Result", (r) => h(r.reason)]], s.leases || []) +
    "<h3>Reading log, newest first</h3><pre class=admin-pre>" + h((s.status_log || []).slice().reverse().join("\n")) + "</pre>";
}

// ---------- findings ----------

async function findings(env, q) {
  const f = await gcs(env, "aether-xeroth-atlas-merlin", "merlin/current.json");
  if (!f) return fresh(null, "Merlin's findings");
  let list = f.data.ledger || [];
  const kind = q.get("kind"), check = q.get("check");
  if (kind) list = list.filter((x) => x.kind === kind);
  if (check) list = list.filter((x) => (x.checks || []).some((c) => c.kind === check));
  const kinds = [...new Set((f.data.ledger || []).flatMap((x) => (x.checks || []).map((c) => c.kind)))];
  const have = await tables(env);
  const threads = new Map((await rows(env, have, "author_threads", "SELECT finding,ref,state FROM author_threads")).map((t) => [t.finding, t]));
  const told = (r) => threads.has(r.id) ? a("/admin/correspondence/threads/" + enc(threads.get(r.id).ref), "Emailed: " + threads.get(r.id).state) : h(r.authors_told);
  return fresh(f, "Merlin's findings") + "<p>Show: " + [a("/admin/findings", "all"), a("/admin/findings?kind=error", "errors"), a("/admin/findings?kind=discovery", "discoveries")]
    .concat(kinds.map((k) => a("/admin/findings?check=" + enc(k), "checked by " + k))).join(" · ") + "</p><p>" + h(list.length) + " findings.</p>" +
    table([["Paper", (r) => h(r.paper) + "<br>" + h(r.paper_title || "")], ["Kind", (r) => h(r.kind)], ["What happens", (r) => h(r.withdrawal ? "Withdrawn. " + r.withdrawal : label(r) || r.severity)], ["Finding", (r) => h(r.headline)],
      ["How it was checked", (r) => h((r.checks || []).map((c) => c.kind).join(", "))], ["Already known", (r) => h(r.known_already)], ["Authors told", told], ["Everything recorded", (r) => tree(r)]], list);
}

// ---------- spending ----------

async function spending(env) {
  const b = await feed(env, "billing.json");
  const s = await feed(env, "spend.json");
  const out = [fresh(s, "Agent spending")];
  out.push(table([["Agent", (r) => h(r[0])], ["Spent", (r) => h(money(r[1].spent))], ["Limit", (r) => h(r[1].limit ? money(r[1].limit) : "no limit")], ["Counted from", (r) => h(r[1].since || "its first run")], ["How it is counted", (r) => h(r[1].basis || "")]],
    Object.entries(s?.data?.agents || {})));
  out.push("<h2>Google Cloud bill</h2>" + fresh(b, "The Google Cloud billing record") +
    table([["Day", (r) => h(r.day)], ["Service", (r) => h(r.service)], ["Charged before credits", (r) => h(money(r.gross))], ["Credits", (r) => h(money(r.credits))], ["Paid", (r) => h(money(r.net))]], b?.data?.days || []));
  out.push("<h3>Most costly items, last 7 days</h3>" + table([["Item", (r) => h(r.sku)], ["Service", (r) => h(r.service)], ["Charged before credits", (r) => h(money(r.gross))]], b?.data?.skus || []));
  return out.join("");
}

// ---------- all data ----------

async function data(env) {
  const names = [...(await tables(env))].sort();
  const counts = [];
  for (const n of names) {
    try { counts.push({n, c: (await first(env, 'SELECT COUNT(*) c FROM "' + n.replace(/"/g, "") + '"')).c}); }
    catch (e) { counts.push({n, c: "could not count: " + e.message}); }
  }
  return "<p>Every table in the site's store, every stored file, and every file the feed has collected from Google Cloud and xen1.</p>" +
    "<p>" + a("/admin/data/files?bucket=STAGING", "Private files (drafts, submissions)") + " · " + a("/admin/data/files?bucket=ARCHIVE", "Public archive files") + " · " +
    a("/admin/data/files?bucket=FEED", "Files collected from Google Cloud and xen1") + "</p>" +
    table([["Table", (r) => a("/admin/data/table/" + enc(r.n), r.n)], ["Rows", (r) => h(r.c)]], counts);
}

async function tableRows(env, name, q) {
  insist(!["referee_qualifications","referee_assistance","referee_teams","referee_companions","ai_activity","desk_activity","referee_applications"].includes(name),"Use the review desk",403);
  insist((await tables(env)).has(name), "No such table", 404);
  const offset = Math.max(0, Number(q.get("offset")) || 0), limit = 100;
  const list = await all(env, 'SELECT * FROM "' + name.replace(/"/g, "") + '" LIMIT ? OFFSET ?', limit, offset);
  const total = (await first(env, 'SELECT COUNT(*) c FROM "' + name.replace(/"/g, "") + '"')).c;
  // Sign-in digests and the salts that keep a sealed verdict sealed are of no use to a reader.
  const cols = list.length ? Object.keys(list[0]).filter((c) => !/^(key_hash|salt)$/.test(c)) : [];
  const nav = (offset > 0 ? a("?offset=" + Math.max(0, offset - limit), "previous 100") + " " : "") + (offset + limit < total ? a("?offset=" + (offset + limit), "next 100") : "");
  return "<p>Rows " + (total ? offset + 1 : 0) + " to " + Math.min(total, offset + limit) + " of " + total + ". " + nav + "</p>" +
    table(cols.map((c) => [c, (r) => text(r[c])]), list) + "<p>" + nav + "</p>";
}

function bucketOf(env, name) {
  if (name === "STAGING" || name === "FEED") return env.STAGING;
  if (name === "ARCHIVE") return env.ARCHIVE;
  return null;
}

async function files(env, q) {
  const name = q.get("bucket") || "STAGING";
  const b = bucketOf(env, name);
  insist(b, "Unknown store", 404);
  const prefix = (name === "FEED" ? FEED : "") + (q.get("prefix") || "");
  const listed = await b.list({prefix, cursor: q.get("cursor") || undefined, delimiter: "/", limit: 500});
  const base = "/admin/data/files?bucket=" + enc(name);
  const strip = (k) => name === "FEED" ? k.slice(FEED.length) : k;
  return "<p>Store " + h(name) + ", folder " + h(strip(prefix) || "(top)") + ".</p>" +
    table([["Folder", (p) => a(base + "&prefix=" + enc(strip(p)), strip(p))]], (listed.delimitedPrefixes || []).filter((p) => !shut(env, p)), "No folders here.") +
    table([["File", (o) => a("/admin/data/file?bucket=" + enc(name) + "&key=" + enc(strip(o.key)), strip(o.key))], ["Size", (o) => h(o.size)], ["Stored", (o) => when(o.uploaded)]], (listed.objects || []).filter((o) => !shut(env, o.key)), "No files here.") +
    (listed.truncated ? "<p>" + a(base + "&prefix=" + enc(strip(prefix)) + "&cursor=" + enc(listed.cursor), "More files") + "</p>" : "");
}

async function file(env, q) {
  const name = q.get("bucket") || "STAGING";
  const b = bucketOf(env, name);
  insist(b, "Unknown store", 404);
  const key = (name === "FEED" ? FEED : "") + (q.get("key") || "");
  insist(!key.startsWith("referee-qualification/"),"Private assessment",403);
  const o = !shut(env, key) && await b.get(key);
  insist(o, "No such file", 404);
  const bytes = await o.arrayBuffer();
  const s = new TextDecoder("utf-8", {fatal: false}).decode(bytes);
  const asJson = json(s, undefined);
  const body = asJson !== undefined && typeof asJson === "object" ? tree(asJson) : "<pre class=admin-pre>" + h(s) + "</pre>";
  return view(q.get("key") || key, "<p>" + h(bytes.byteLength) + " bytes, stored " + when(o.uploaded) + ".</p>" + body, "/admin/data");
}
