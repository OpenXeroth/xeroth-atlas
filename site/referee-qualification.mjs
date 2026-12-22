import { canonical, first, insist, sha, sql } from "./record.mjs";
import { esc, heading, hidden, link, page, pre } from "./views.mjs";
import { appointField, reviewMode, prepareCertificates } from "./contribution-certificates.mjs";
import {reviewEligibility,waiverNote} from "./referee-eligibility.mjs";
import { broadFields } from "./referee-fields.mjs";

const route = "/review-desk/qualification";
// The ten review items for each broad field are private. Atlas reads them from the staging bucket at run time.
const itemsKey = "referee-qualification/items.json";
const skillOf = field => field.toLowerCase().replace(/[^a-z]+/g,"-") + "/review-items/v1";
const schema = `CREATE TABLE IF NOT EXISTS referee_qualifications(
  id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES desk_accounts(id), skill TEXT NOT NULL,
  previous TEXT NOT NULL, items TEXT NOT NULL, answers TEXT, score INTEGER CHECK(score BETWEEN 0 AND 10),
  completed_at TEXT, receipt TEXT UNIQUE, UNIQUE(account,skill,previous))`;

function randomInt(n) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// The private file holds ten items for each field it covers, at least three with a planted fault
// that a careful referee must reject. A malformed file closes the qualification rather than weakening it.
async function loadItems(env) {
  const object = await env.STAGING?.get(itemsKey);
  insist(object, "Referee qualification items are not loaded", 503);
  const bank = await object.json();
  insist(bank && typeof bank==="object" && Object.keys(bank).length,"No assessments available",503);
  for (const [field, items] of Object.entries(bank)) {
    insist(broadFields.includes(field) && Array.isArray(items) && items.length === 10 &&
      new Set(items.map(i=>i?.work)).size===10 && items.every(i => i && ["accept","reject"].includes(i.verdict) && i.mission && i.revision && i.source && i.passage && i.work) &&
      items.filter(i => i.fault && i.verdict === "reject").length >= 3, "Referee qualification items are invalid", 503);
  }
  return bank;
}
// A sitting keeps only what is shown and the correct verdict, never the planted-fault label.
const newItems = items => shuffle(items.map(({fault, ...item}) => item));

function view(field, attempt, note = "") {
  const passed = attempt?.score >= 9;
  const form = (content, label) => '<form method=post action="' + route + '">' + hidden("field",field) + content +
    "<button>" + label + "</button></form>";
  let content = note + "<p>Qualify as a referee in " + esc(field) + " by getting at least 9 of 10 items right.</p>";
  if (attempt?.score != null) {
    content += "<p>" + (passed ? "Passed" : "Scored below the qualifying mark") + " with " +
      attempt.score + "/10.</p><p>Receipt <code>" + esc(attempt.receipt) + "</code></p>";
    if (passed) content += "<p>You are appointed as a referee in " + esc(field) + ". Atlas draws your assignments at random.</p>";
  }
  if (attempt && attempt.score == null) {
    const questions = JSON.parse(attempt.items).map((q,i) => "<fieldset><legend>Item " + (i+1) + "</legend><p>Mission <code>" + esc(q.mission) +
      "</code> revision <code>" + esc(q.revision) + "</code></p><p>Pinned source <code>" + esc(q.source) + "</code></p><blockquote>" + esc(q.passage) +
      "</blockquote><p>Submitted work</p>" + pre(q.work) + '<label>Verdict<select required name="verdict' + i +
      '"><option value="">Choose</option><option value=accept>Accept</option><option value=reject>Reject</option></select></label></fieldset>').join("");
    content += "<p>Each item is a short piece of submitted work with the passage of its pinned source. Accept it if it quotes the passage faithfully and is correct. Reject it if it misquotes, weakens or overstates the passage, calculates wrongly or hard-codes an answer. Some items carry a deliberate fault.</p>" +
      form(hidden("attempt",attempt.id) + questions, "Submit answers");
  } else if (!passed) {
    content += form(hidden("previous",attempt?.id || ""), attempt ? "Start a new assessment" : "Start assessment");
  }
  return page("Referee qualification", heading("Qualify as a referee") + content + link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

function chooser(fields, note = "") {
  return page("Referee qualification", heading("Qualify as a referee") + note +
    "<p>Once eligible, choose the field you can judge. Passing makes you a referee in that field.</p>" +
    "<p>" + link("/review-desk/identity","Referee identity verification") + "</p>" +
    "<ul>" + fields.map(f => "<li>" + link(route + "?" + new URLSearchParams({field:f}),f) + "</li>").join("") + "</ul>" +
    link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

function answersFrom(items, form) {
  return items.map((_,i) => {
    const values = form.getAll("verdict"+i);
    insist(values.length === 1 && /^(accept|reject)$/.test(values[0]), "Complete each item before submitting");
    return {verdict: values[0]};
  });
}

export async function qualification(req, env, account) {
  insist(account && !account.agentKey && account.role !== "mission_reader", "Sign in to your contribution account", 401);
  insist(account.role === "contributor" || account.role === "reviewer", "Only researcher and referee accounts qualify as referees", 403);
  const mode = reviewMode(env);
  insist(mode, "Referee qualification has not opened", 503);
  if (mode === "human") insist(!req.headers.has("authorization"),"Use your personal browser session",403);
  const bank = await loadItems(env);
  await prepareCertificates(env);
  await sql(env,schema).run();
  const url = new URL(req.url);
  let submitted = url.searchParams;
  const posting = req.method === "POST";
  if (posting) {
    insist(req.headers.get("origin") === url.origin, "Unrecognised form origin",403);
    const body = await req.text();
    insist(body.length < 4096, "Assessment form is too large",413);
    submitted = new URLSearchParams(body);
  } else insist(req.method === "GET", "Use POST", 405);
  const field = submitted.get("field");
  const eligible = await first(env,`SELECT waived FROM ${reviewEligibility(mode)} WHERE account=? AND mode=? ORDER BY waived LIMIT 1`,account.id,mode);
  if (!field && eligible?.waived) return chooser(Object.keys(bank),"<p>"+waiverNote+" Work alone. After a failed sitting you can retry in 24 hours.</p>");
  if (!field) return chooser(Object.keys(bank), mode === "human" ?
    "<p>Free assessment. Work alone. After a failed sitting you can retry in 24 hours.</p>" : "");
  insist(Object.hasOwn(bank,field), "Unknown field", 404);
  const skill = skillOf(field) + (mode === "human" ? "/human" : "");
  const load = () => first(env,"SELECT * FROM referee_qualifications WHERE account=? AND skill=? ORDER BY rowid DESC LIMIT 1",account.id,skill);

  if (!eligible) return chooser(Object.keys(bank),"<p>Verify your identity before qualifying.</p>");
  if (!posting) return view(field, await load());
  if (submitted.has("previous")) {
    const previous = submitted.get("previous");
    const prev = await load();
    if (prev?.previous === previous) return view(field, prev);
    if (mode === "human" && prev?.completed_at)
      insist(Date.now()-Date.parse(prev.completed_at)>=86400000,"Review your field before trying again. Allow 24 hours between assessments.",429);
    insist(previous === (prev?.id || "") && (!prev || prev.score != null && prev.score < 9), "Assessment changed",409);
    await sql(env,`INSERT INTO referee_qualifications(id,account,skill,previous,items) VALUES(?,?,?,?,?)
      ON CONFLICT(account,skill,previous) DO NOTHING`,crypto.randomUUID(),account.id,skill,previous,canonical(newItems(bank[field]))).run();
    return view(field, await load());
  }
  const row = await first(env,"SELECT * FROM referee_qualifications WHERE id=? AND account=? AND skill=?",submitted.get("attempt"),account.id,skill);
  insist(row,"Unknown assessment",404);
  const items = JSON.parse(row.items);
  const answers = answersFrom(items, submitted);
  const score = items.reduce((n,item,i) => n + Number(item.verdict === answers[i].verdict),0);
  const receipt = await sha(canonical({account:account.id,skill,id:row.id,items,answers,score}));
  await sql(env,`UPDATE referee_qualifications SET answers=?,score=?,completed_at=?,receipt=? WHERE id=? AND score IS NULL`,
    canonical(answers),score,new Date().toISOString(),receipt,row.id).run();
  const stored = await first(env,"SELECT * FROM referee_qualifications WHERE id=?",row.id);
  insist(stored.receipt === receipt, "This assessment already has a final score",409);
  // Passing appoints the account to the field. Sending the same answers again repeats a missed appointment.
  if (stored.score >= 9) await appointField(env,{reviewer:account.id,field,standing:"Passed the "+field+" referee qualification, "+stored.score+"/10, receipt "+receipt});
  return view(field, stored);
}
