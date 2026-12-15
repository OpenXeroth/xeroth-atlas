import { roundedRange } from "./rounded-counts.mjs";
import { canonical, first, insist, sha, sql } from "./record.mjs";
import { esc, heading, hidden, link, page, pre } from "./views.mjs";
import written from "./referee-qualification-items.json" with { type: "json" };
import { appointField, identityMode, prepareCertificates } from "./contribution-certificates.mjs";
import { broadFields } from "./referee-fields.mjs";

const route = "/review-desk/qualification";
// Statistics is qualified by generated pooled-count tables. Every other broad field has ten written review items.
const skillOf = field => field === "Statistics" ? "pooled-rounded-counts/v1" :
  field.toLowerCase().replace(/[^a-z]+/g,"-") + "/review-items/v1";
const schema = `CREATE TABLE IF NOT EXISTS referee_qualifications(
  id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES desk_accounts(id), skill TEXT NOT NULL,
  previous TEXT NOT NULL, items TEXT NOT NULL, answers TEXT, score INTEGER CHECK(score BETWEEN 0 AND 10),
  completed_at TEXT, receipt TEXT UNIQUE, UNIQUE(account,skill,previous))`;

export function gradeItem(item) {
  let min = 0, max = 0, size = 0;
  for (const group of item.groups) {
    const [low, high] = roundedRange(group.size, group.printed, item.scale);
    min += low;
    max += high;
    size += group.size;
  }
  const [low, high] = roundedRange(size, item.pooled, item.scale);
  return {min, max, compatible: Math.max(min, low) <= Math.min(max, high) ? "yes" : "no"};
}

function randomInt(n) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}

function pooledItems() {
  const items = [];
  const printed = (count,size,scale) => Math.floor((2 * count * scale + size) / (2 * size));
  for (let i = 0; i < 10; i++) {
    const scale = i % 2 ? 1000 : 100;
    let population = 0, total = 0;
    const groups = Array.from({length: 2 + randomInt(3)}, () => {
      const size = 150 + randomInt(3400);
      const count = Math.floor(size * (10 + randomInt(60)) / 100);
      population += size;
      total += count;
      return {size, printed: printed(count,size,scale)};
    });
    const item = {scale, groups, pooled: printed(total,population,scale)};
    if (i < 5) {
      const direction = randomInt(2) ? 1 : -1;
      while (gradeItem(item).compatible === "yes") item.pooled += direction;
    }
    items.push(item);
  }
  return shuffle(items);
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// The planted-fault label stays in the repository. A sitting keeps only what is shown and the correct verdict.
const reviewItems = field => shuffle(written[field].map(({fault, ...item}) => item));
const newItems = field => written[field] ? reviewItems(field) : pooledItems();

function view(field, attempt, note = "") {
  const passed = attempt?.score >= 9;
  const form = (content, label) => '<form method=post action="' + route + '">' + hidden("field",field) + content +
    "<button>" + label + "</button></form>";
  const fixed = Boolean(written[field]);
  const prompt = fixed ?
    "<p>Each item is a short piece of submitted work with the passage of its pinned source. Accept it if it quotes the passage faithfully and is correct. Reject it if it misquotes, weakens or overstates the passage, calculates wrongly or hard-codes an answer. Some items carry a deliberate fault.</p>" :
    "<p>For each table, find the smallest and largest total event count consistent with the subgroup proportions. Decide whether the reported pooled proportion is possible. " +
    "Each observation belongs to exactly one subgroup. Round proportions to the printed decimal places, rounding ties up. All counts are integers.</p>";
  let content = note + "<p>Qualify as a referee in " + esc(field) + " by getting at least 9 of 10 items right. " +
    (fixed ? "The items are written from the open missions in this field." : "The tables are generated for this assessment.") + "</p>";
  if (attempt?.score != null) {
    content += "<p>" + (passed ? "Passed" : "Scored below the qualifying mark") + " with " +
      attempt.score + "/10.</p><p>Receipt <code>" + esc(attempt.receipt) + "</code></p>";
    if (passed) content += "<p>You are appointed as a referee in " + esc(field) + ". Atlas draws your assignments at random.</p>";
  }
  if (attempt && attempt.score == null) {
    const questions = JSON.parse(attempt.items).map((q,i) => {
      const verdict = '<label>' + (fixed ? "Verdict" : "Is the pooled proportion possible?") + '<select required name="' + (fixed ? "verdict" : "compatible") + i +
        '"><option value="">Choose</option>' + (fixed ? "<option value=accept>Accept</option><option value=reject>Reject</option>" : "<option value=yes>Yes</option><option value=no>No</option>") + "</select></label>";
      if (fixed) return "<fieldset><legend>Item " + (i+1) + "</legend><p>Mission <code>" + esc(q.mission) + "</code> revision <code>" + esc(q.revision) +
        "</code></p><p>Pinned source <code>" + esc(q.source) + "</code></p><blockquote>" + esc(q.passage) + "</blockquote><p>Submitted work</p>" + pre(q.work) + verdict + "</fieldset>";
      const number = p => (p/q.scale).toFixed(Math.log10(q.scale));
      return "<fieldset><legend>Table " + (i+1) + "</legend><table><thead><tr><th>Group size</th><th>Proportion</th></tr></thead><tbody>" +
        q.groups.map(g => "<tr><td>" + g.size + "</td><td>" + number(g.printed) + "</td></tr>").join("") +
        "</tbody></table><p>Reported pooled proportion " + number(q.pooled) + "</p>" +
        '<label>Minimum total count<input name="min' + i + '" type=number min=0 step=1 required></label>' +
        '<label>Maximum total count<input name="max' + i + '" type=number min=0 step=1 required></label>' + verdict + "</fieldset>";
    }).join("");
    content += prompt + form(hidden("attempt",attempt.id) + questions, "Submit answers");
  } else if (!passed) {
    content += form(hidden("previous",attempt?.id || ""), attempt ? "Start a new assessment" : "Start assessment");
  }
  return page("Referee qualification", heading("Qualify as a referee") + content +
    (field === "Statistics" ? link("/checks/pooled-counts","Check a published table") + " · " : "") + link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

function chooser(note = "") {
  return page("Referee qualification", heading("Qualify as a referee") + note +
    "<p>Pay the verification fee and pass Stripe Identity first. Then qualify in the field you can judge. Passing makes you a referee in that field.</p>" +
    "<p>" + link("/review-desk/identity","Referee identity verification") + "</p>" +
    "<ul>" + broadFields.map(f => "<li>" + link(route + "?" + new URLSearchParams({field:f}),f) + "</li>").join("") + "</ul>" +
    link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

function answersFrom(field, items, form) {
  return items.map((_,i) => {
    const result = {};
    for (const key of written[field] ? ["verdict"] : ["min","max","compatible"]) {
      const values = form.getAll(key+i);
      insist(values.length === 1 && (key === "compatible" ? /^(yes|no)$/ : key === "verdict" ? /^(accept|reject)$/ : /^(0|[1-9][0-9]{0,5})$/).test(values[0]),
        "Complete each item before submitting");
      result[key] = /^(min|max)$/.test(key) ? Number(values[0]) : values[0];
    }
    return result;
  });
}
const correct = (field, item) => written[field] ? {verdict: item.verdict} : gradeItem(item);

export async function qualification(req, env, account) {
  insist(account && account.role !== "mission_reader", "Sign in to your contribution account", 401);
  insist(account.role === "contributor" || account.role === "reviewer", "Only researcher and referee accounts qualify as referees", 403);
  const mode = identityMode(env);
  insist(mode, "Referee qualification has not opened", 503);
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
  if (!field) return chooser();
  insist(broadFields.includes(field), "Unknown field", 404);
  const skill = skillOf(field);
  const load = () => first(env,"SELECT * FROM referee_qualifications WHERE account=? AND skill=? ORDER BY rowid DESC LIMIT 1",account.id,skill);
  if (!posting) return view(field, await load());
  const verified = await first(env,"SELECT 1 FROM referee_identity WHERE account=? AND mode=? AND verified_at IS NOT NULL",account.id,mode);
  if (!verified) return chooser("<p>Verify your identity before qualifying.</p>");
  if (submitted.has("previous")) {
    const previous = submitted.get("previous");
    const prev = await load();
    if (prev?.previous === previous) return view(field, prev);
    insist(previous === (prev?.id || "") && (!prev || prev.score != null && prev.score < 9), "Assessment changed",409);
    await sql(env,`INSERT INTO referee_qualifications(id,account,skill,previous,items) VALUES(?,?,?,?,?)
      ON CONFLICT(account,skill,previous) DO NOTHING`,crypto.randomUUID(),account.id,skill,previous,canonical(newItems(field))).run();
    return view(field, await load());
  }
  const row = await first(env,"SELECT * FROM referee_qualifications WHERE id=? AND account=? AND skill=?",submitted.get("attempt"),account.id,skill);
  insist(row,"Unknown assessment",404);
  const items = JSON.parse(row.items);
  const answers = answersFrom(field, items, submitted);
  const score = items.reduce((n,item,i) => n + Number(canonical(correct(field,item)) === canonical(answers[i])),0);
  const receipt = await sha(canonical({account:account.id,skill,id:row.id,items,answers,score}));
  await sql(env,`UPDATE referee_qualifications SET answers=?,score=?,completed_at=?,receipt=? WHERE id=? AND score IS NULL`,
    canonical(answers),score,new Date().toISOString(),receipt,row.id).run();
  const stored = await first(env,"SELECT * FROM referee_qualifications WHERE id=?",row.id);
  insist(stored.receipt === receipt, "This assessment already has a final score",409);
  // Passing appoints the account to the field. Sending the same answers again repeats a missed appointment.
  if (stored.score >= 9) await appointField(env,{reviewer:account.id,field,standing:"Passed the "+field+" referee qualification, "+stored.score+"/10, receipt "+receipt});
  return view(field, stored);
}
