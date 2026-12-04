import { canonical, first, insist, sha, sql } from "./record.mjs";
import { esc, heading, hidden, link, page } from "./views.mjs";

const route = "/review-desk/qualification";
const skill = "pooled-rounded-counts/v1";
const schema = `CREATE TABLE IF NOT EXISTS referee_qualifications(
  id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES desk_accounts(id), skill TEXT NOT NULL,
  previous TEXT NOT NULL, items TEXT NOT NULL, answers TEXT, score INTEGER CHECK(score BETWEEN 0 AND 10),
  completed_at TEXT, receipt TEXT UNIQUE, UNIQUE(account,skill,previous))`;

function range(size, printed, scale) {
  // A nonnegative proportion rounds half up to p/S iff (2p-1)n <= 2Sk < (2p+1)n.
  return [Math.max(0, Math.ceil((2 * printed - 1) * size / (2 * scale))),
          Math.min(size, Math.ceil((2 * printed + 1) * size / (2 * scale)) - 1)];
}

export function gradeItem(item) {
  let min = 0, max = 0, size = 0;
  for (const group of item.groups) {
    const [low, high] = range(group.size, group.printed, item.scale);
    min += low;
    max += high;
    size += group.size;
  }
  const [low, high] = range(size, item.pooled, item.scale);
  return {min, max, compatible: Math.max(min, low) <= Math.min(max, high) ? "yes" : "no"};
}

function randomInt(n) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}

function newItems() {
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
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function view(attempt) {
  const passed = attempt?.score >= 9;
  const form = (content, label) => '<form method=post action="' + route + '">' + content +
    "<button>" + label + "</button></form>";
  const prompt = "<p>For each table, find the smallest and largest total event count consistent with the subgroup proportions. Decide whether the reported pooled proportion is possible. " +
    "Each observation belongs to exactly one subgroup. Round proportions to the printed decimal places, rounding ties up. All counts are integers.</p>";
  let content = "<p>Qualify to check pooled counts from rounded tables by scoring at least 9 out of 10. The tables are generated for this assessment.</p>";
  if (attempt?.score != null) {
    content += "<p>" + (passed ? "Passed" : "Scored below the qualifying mark") + " with " +
      attempt.score + "/10.</p><p>Receipt <code>" + esc(attempt.receipt) + "</code></p>";
  }
  if (attempt && attempt.score == null) {
    const questions = JSON.parse(attempt.items).map((q,i) => {
      const number = p => (p/q.scale).toFixed(Math.log10(q.scale));
      return "<fieldset><legend>Table " + (i+1) + "</legend><table><thead><tr><th>Group size</th><th>Proportion</th></tr></thead><tbody>" +
        q.groups.map(g => "<tr><td>" + g.size + "</td><td>" + number(g.printed) + "</td></tr>").join("") +
        "</tbody></table><p>Reported pooled proportion " + number(q.pooled) + "</p>" +
        '<label>Minimum total count<input name="min' + i + '" type=number min=0 step=1 required></label>' +
        '<label>Maximum total count<input name="max' + i + '" type=number min=0 step=1 required></label>' +
        '<label>Is the pooled proportion possible?<select required name="compatible' + i +
        '"><option value="">Choose</option><option value=yes>Yes</option><option value=no>No</option></select></label></fieldset>';
    }).join("");
    content += prompt + form(hidden("attempt",attempt.id) + questions, "Submit answers");
  } else if (!passed) {
    content += form(hidden("previous",attempt?.id || ""), attempt ? "Start a new assessment" : "Start assessment");
  }
  return page("Numerical referee qualification", heading("Checking pooled counts") + content +
    link("/review-desk","Return to review desk"),200,{"cache-control":"private,no-store"});
}

export async function qualification(req, env, account) {
  insist(account && account.role !== "mission_reader", "Sign in to your contribution account", 401);
  await sql(env,schema).run();
  const load = () => first(env,"SELECT * FROM referee_qualifications WHERE account=? AND skill=? ORDER BY rowid DESC LIMIT 1",account.id,skill);
  if (req.method === "GET") return view(await load());
  insist(req.method === "POST", "Use POST", 405);
  insist(req.headers.get("origin") === new URL(req.url).origin, "Unrecognised form origin",403);
  const body = await req.text();
  insist(body.length < 4096, "Assessment form is too large",413);
  const form = new URLSearchParams(body);
  if (form.has("previous")) {
    const previous = form.get("previous");
    const prev = await load();
    if (prev?.previous === previous) return view(prev);
    insist(previous === (prev?.id || "") && (!prev || prev.score != null && prev.score < 9), "Assessment changed",409);
    await sql(env,`INSERT INTO referee_qualifications(id,account,skill,previous,items) VALUES(?,?,?,?,?)
      ON CONFLICT(account,skill,previous) DO NOTHING`,crypto.randomUUID(),account.id,skill,previous,canonical(newItems())).run();
    return view(await load());
  }
  const row = await first(env,"SELECT * FROM referee_qualifications WHERE id=? AND account=? AND skill=?",form.get("attempt"),account.id,skill);
  insist(row,"Unknown assessment",404);
  const items = JSON.parse(row.items);
  const answers = items.map((_,i) => {
    const result = {};
    for (const key of ["min","max","compatible"]) {
      const values = form.getAll(key+i);
      insist(values.length === 1 && (key === "compatible" ? /^(yes|no)$/ : /^(0|[1-9][0-9]{0,5})$/).test(values[0]),
        "Complete each table before submitting");
      result[key] = key === "compatible" ? values[0] : Number(values[0]);
    }
    return result;
  });
  const score = items.reduce((n,item,i) => n + Number(canonical(gradeItem(item)) === canonical(answers[i])),0);
  const receipt = await sha(canonical({account:account.id,skill,id:row.id,items,answers,score}));
  await sql(env,`UPDATE referee_qualifications SET answers=?,score=?,completed_at=?,receipt=? WHERE id=? AND score IS NULL`,
    canonical(answers),score,new Date().toISOString(),receipt,row.id).run();
  const stored = await first(env,"SELECT * FROM referee_qualifications WHERE id=?",row.id);
  insist(stored.receipt === receipt, "This assessment already has a final score",409);
  return view(stored);
}
