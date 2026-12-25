// One search over everything Atlas publishes: papers, their claims, errors and checks, missions, results and theorems.
import { catalogue, object } from "./aether.mjs";
import { atlasText, dispositionText, paperText } from "./atlas-copy.mjs";
import { librarySearch, query } from "./api.mjs";
import { commandsIn, inWordsOf } from "./formulas.mjs";
import { insist, sha } from "./record.mjs";
import { esc, link, mathText, page, url } from "./views.mjs";

const KIND = { claim: "Claim", "open question": "Question the authors leave open", error: "Reported error", proof: "Proof", local_proof: "Proof", operator: "Calculation", measurement: "Measurement",
  gap: "Could not check", research_run: "Experiment", instrument: "Experiment", result: "Result" };
const size = 20;
// Letters that have no plain form of their own. The published index spells them in the same way.
const PLAIN = { æ: "ae", œ: "oe", ø: "o", ß: "ss", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };
// A number such as 4.1 or A.2 is one word here and in the published index.
const words = (s) => [...new Set(s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[æœøßłđðþı]/g, (c) => PLAIN[c]).match(/(?:[a-z]\.)?\d+(?:\.\d+)+|\b[a-z]\.\d+|[a-z0-9]{2,40}/g) || [])];
// arXiv:2606.27014v2, any link to it, whatever follows the number, its DOI and 2606.27014 ask for the same paper.
export const plainNumber = (q) => q.replace(/(?:https?:\/\/)?(?:(?:[a-z]+\.)?arxiv\.org\/(?:abs|pdf|html|src|e-print)\/|(?:(?:dx\.)?doi\.org\/|\bdoi:\s*)?10\.48550\/arxiv\.)((?:[a-z.-]+\/)?\d[\d.]*?)(?:v\d+)?(?:\.pdf)?(?:[/?#]\S*)?(?=\s|$)/gi, " $1 ")
  .replace(/\barxiv\s*:?\s*(?=(?:[a-z.-]+\/)?\d)/gi, " ").replace(/(\d{4}\.\d{4,5}|\/\d{7})v\d+\b/g, "$1").trim();
const asked = (q) => words(plainNumber(q)).slice(0, 12);

// Records of the published papers that hold every word, the most useful kinds first.
async function published(env, terms, after) {
  const c = await catalogue(env);
  if (!c?.m.find || !terms.length) return { total: 0, results: [], next: null };
  const find = await object(env, c.m.find, true);
  const lists = await Promise.all(terms.map(async (w) => {
    const shard = find.shards[(await sha(w)).slice(0, 2)];
    const found = shard && (await object(env, shard));
    if (!found || !Object.hasOwn(found, w)) return [];
    let n = 0;
    return found[w].map((d, i) => (n = i ? n + d : d));
  }));
  lists.sort((a, b) => a.length - b.length);
  const hits = lists.slice(1).reduce((left, l) => { const s = new Set(l); return left.filter((n) => s.has(n)); }, lists[0]);
  const shown = hits.slice(after, after + size);
  const blocks = new Map(await Promise.all([...new Set(shown.map((n) => Math.floor(n / find.size)))].map(async (b) => [b, await object(env, find.blocks[b])])));
  return {
    total: hits.length, next: after + size < hits.length ? after + size : null, snapshot: c.snapshot,
    results: shown.map((n) => {
      const [group, key, kind, where, text] = blocks.get(Math.floor(n / find.size))[n % find.size], g = c.m.groups[group];
      const shorthands = commandsIn(text, g.shorthands);
      return { kind: KIND[kind] || kind, where, text: paperText(text), ...(shorthands ? { shorthands } : {}), paper: g.slug, paper_title: g.title, key,
        url: "/papers/" + url(g.slug) + (kind === "error" ? "?finding=" + url(key.split("/")[1]) : "?record=" + url(key)) };
    }),
  };
}

export async function searchAll(env, params) {
  const q = (params.get("q") || "").trim(), after = Number(params.get("after") || 0);
  insist(q.length <= 120, "Search is too long", 400);
  insist(Number.isSafeInteger(after) && after >= 0, "Invalid cursor", 400);
  const terms = asked(q);
  if (!terms.length) return { q, papers: [], missions: [], results: [], records: { total: 0, results: [], next: null }, theorems: [] };
  const native = (kind) => query(env, kind, new URLSearchParams({ q, limit: "8" })).then((r) => r.results).catch(() => []);
  const first = after === 0;
  const [records, papers, missions, results, theorems] = await Promise.all([
    published(env, terms, after),
    first ? catalogue(env).then((c) => (c?.m.groups || []).filter((g) => {
      const own = g.family === "Papers" && new Set(words([g.title, ...(g.authors || []), g.slug.replace("_", " ")].join(" ")));
      return own && terms.every((w) => own.has(w));
    }).slice(0, 8)) : [],
    first ? native("questions") : [], first ? native("investigations") : [],
    first ? librarySearch(env, new URLSearchParams({ q, limit: "5" })).then((d) => d.results || []).catch(() => []) : [],
  ]);
  return {
    q,
    papers: papers.map((g) => ({ title: g.title, authors: g.authors, paper: g.paper_version || g.slug, url: "/papers/" + url(g.slug) })),
    missions: missions.map((m) => ({ id: m.id, title: atlasText(m.title), state: dispositionText(m.status?.question_disposition), url: "/missions/" + url(m.id) })),
    results: results.map((r) => ({ id: r.id, title: atlasText(r.title), url: "/records/" + url(r.id) })),
    theorems: theorems.map((t) => ({ id: t.id, name: t.name || t.title, url: "/records/" + url(t.id) })),
    records,
  };
}

export async function searchPage(env, params) {
  const d = await searchAll(env, params), nothing = !d.papers.length && !d.missions.length && !d.results.length && !d.theorems.length && !d.records.total;
  const section = (title, rows) => rows.length ? "<section><h2>" + title + "</h2><ul class=papers>" + rows.join("") + "</ul></section>" : "";
  const row = (r, note) => "<li>" + link(r.url, r.title || r.name) + (note ? "<p>" + esc(note) + "</p>" : "") + "</li>";
  return page(d.q ? "Search: " + d.q : "Search", "<h1>Search Atlas</h1>" +
    '<form class=filter action=/search><label>Papers, claims, errors, missions and results<input type=search name=q required value="' + esc(d.q) + '"></label><button>Search</button></form>' +
    (!d.q ? "<p>Every word has to appear. Try a theorem’s number with its paper, such as “2606.27014 theorem 4.1”.</p>" : nothing ? "<p>Nothing in Atlas holds all of these words. Try fewer words.</p>" :
      section("Papers", d.papers.map((p) => row(p, (p.authors || []).slice(0, 3).join(", ") + " · " + p.paper))) +
      section("Missions", d.missions.map((m) => row(m, m.state))) + section("Results", d.results.map((r) => row(r))) + section("Theorems in Lean", d.theorems.map((t) => row(t))) +
      (d.records.total ? "<section><h2>Claims, errors and checks</h2><p class=dim>" + d.records.total.toLocaleString("en-GB") + " found</p><ul class=papers>" + d.records.results.map((r) =>
        "<li><a href=\"" + esc(r.url) + "\">" + esc(r.kind + (r.where ? " · " + r.where.replace(/,? PDF p.*$/, "") : "")) + "</a><p>" + inWordsOf(r.shorthands, () => mathText(r.text)) + "</p><p class=dim>" + mathText(r.paper_title) + "</p></li>").join("") + "</ul>" +
        (d.records.next ? "<p>" + link("/search?q=" + url(d.q) + "&after=" + d.records.next, "Show more") + "</p>" : "") + "</section>" : "")), 200, {}, "/search");
}
