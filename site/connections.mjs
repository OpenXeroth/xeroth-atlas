// What a result rests on, and what rests on it. The published collections hold the links of each paper and one map of
// all of them. The page, an assistant and the data address answer from the same two objects.
import { catalogue, object, paperRows } from "./aether.mjs";
import { paperText } from "./atlas-copy.mjs";
import { TIE } from "./findings.mjs";
import { commandsIn } from "./formulas.mjs";
import { insist } from "./record.mjs";

// How one result uses another, seen from each end.
export const KINDS = {
  requires: { out: "requires it", in: "requires this" },
  definition: { out: "uses its definition, method or data", in: "uses this paper’s definition, method or data" },
  proves: { out: "proves it", in: "proves this" },
  contradicts: { out: "contradicts it", in: "contradicts this" },
  corrects: { out: "corrects it or limits where it holds", in: "corrects this or limits where it holds" },
  cites: { out: "only cites it", in: "only cites this" },
};
// Who says so. Only the first of these has been judged by reviewers.
export const STATES = {
  reviewed: "Two reviewers confirmed it.",
  read: "A reader compared the two papers. No reviewer has judged it.",
  recorded: "The paper’s reader listed it. No reviewer has judged it.",
  proof: "A program found this reference in the proof. Nobody has yet said how it is used.",
  statement: "A program found this reference in the text of the claim. Nobody has yet said how it is used.",
  text: "A program found this citation. Nobody has yet said how the paper uses it.",
};
export const account = (l) => l.state === "found" ? l.in : l.state;
// A result rests on what it requires, on the definitions and methods it uses, and on what its proof refers to.
export const rests = (l) => l.kind === "requires" || l.kind === "definition" || (!l.kind && l.in === "proof");

const NUMBERED = { theorem: "theorems?|thms?|th", lemma: "lemmas?|lemmata|lem", proposition: "propositions?|props?", corollary: "corollar(?:y|ies)|cor", equation: "equations?|eqs?|eqns?",
  table: "tables?|tabs?", figure: "figures?|figs?", definition: "definitions?|defs?", remark: "remarks?", assumption: "assumptions?", algorithm: "algorithms?|algs?", conjecture: "conjectures?", example: "examples?" };
// The records that hold a result, found by a record name such as c004 or by its printed name such as Theorem 2.
export function resultRows(rows, result) {
  const claims = rows.filter((r) => r.kind === "claim" && !r.fields.withdrawal && !r.part_of);
  const name = /^(?:claims\/)?(c\d+|table-[a-z0-9-]+)$/.exec(result.trim());
  if (name) {
    const row = rows.find((r) => r.key === "claims/" + name[1] && r.kind === "claim");
    return !row ? [] : [row.part_of ? rows.find((r) => r.key === row.part_of) || row : row];
  }
  const asked = /^([a-z]+)\.?\s*\(?([a-z]?\.?\d+(?:\.\d+)*[a-z]?|[ivx]+)\)?$/i.exec(result.trim());
  const kind = asked && Object.entries(NUMBERED).find(([, p]) => new RegExp("^(?:" + p + ")$", "i").test(asked[1]))?.[1];
  if (!kind) return [];
  const number = asked[2].replaceAll(".", "\\.");
  return claims.filter((r) => new RegExp("\\b(?:" + kind + ")\\.?[\\s~]*\\(?" + number + "(?![\\w]|\\.\\d)", "i").test(r.fields.location || ""));
}

export const paperLinks = async (env, g) => g.links ? await object(env, g.links) : [];
const adjacency = new WeakMap();
// The map of every linked claim, with the edges sorted by either end.
export async function wholeMap(env, pin = null) {
  const c = await catalogue(env, pin);
  if (!c?.m.graph) return null;
  const map = await object(env, c.m.graph, true);
  if (!adjacency.has(map)) {
    const out = new Map(), into = new Map(), at = new Map(map.nodes.map((n, i) => [map.papers[n[0]] + "/" + n[1], i]));
    for (const e of map.edges) for (const [m, k] of [[out, e[0]], [into, e[1]]]) m.has(k) ? m.get(k).push(e) : m.set(k, [e]);
    adjacency.set(map, { out, into, at });
  }
  return { ...map, ...adjacency.get(map), titles: new Map(c.m.groups.map((g) => [g.slug, g])) };
}
export const nodeOf = (map, n) => ({ paper: map.papers[map.nodes[n][0]], key: map.nodes[n][1], result: map.nodes[n][2], title: paperText(map.nodes[n][3]) });
const REQUIRES = 0, DEFINITION = 1;
// Every claim reached from some claims by following what rests on what. The first step may be a reference in a proof
// that nobody has read. After that only a use that a reader named is followed.
export function reach(map, starts, direction, limit = 400) {
  const seen = new Map(starts.map((n) => [n, null])), found = [];
  let edge = starts;
  for (let depth = 1; edge.length && found.length < limit; depth++) {
    const next = [];
    for (const n of edge) for (const [a, b, how] of map[direction === "out" ? "out" : "into"].get(n) || []) {
      const m = direction === "out" ? b : a;
      if (seen.has(m) || !(how === REQUIRES || (depth === 1 && (how === DEFINITION || how === "proof")))) continue;
      seen.set(m, n);
      found.push({ node: m, depth, how, through: depth > 1 ? n : null });
      // An error in a result does not reach a paper that only uses its definition.
      if (how !== DEFINITION) next.push(m);
    }
    edge = next;
  }
  return found;
}
// The reported errors in anything a claim rests on, nearest first.
export function errorsBelow(map, starts) {
  return reach(map, starts, "out").filter((f) => f.how !== DEFINITION && map.errors[f.node])
    .map((f) => ({ ...nodeOf(map, f.node), depth: f.depth, how: f.how, errors: map.errors[f.node].map(([id, basis]) => ({ id, tie: TIE[basis] })), ...(f.through !== null ? { through: nodeOf(map, f.through) } : {}) }));
}

// The links at one end of some claims, one entry for each result at the other end.
export function linksOf(links, map, slug, keys, direction) {
  const [near, far] = direction === "out" ? ["from", "to"] : ["to", "from"];
  const entries = new Map();
  const at = (paper, key) => {
    const k = paper + "/" + (key || "");
    if (!entries.has(k)) {
      const n = key && map?.at.get(k);
      entries.set(k, { paper, ...(key ? { key } : {}), ...(n !== undefined && key ? { result: map.nodes[n][2], title: paperText(map.nodes[n][3]) } : {}), uses: [] });
    }
    return entries.get(k);
  };
  for (const l of links) {
    if (l[near][0] !== slug || !l[near][1].some((k) => keys.includes(k))) continue;
    const [paper, targets] = l[far];
    if (paper === slug && !targets.some((k) => !keys.includes(k)) && targets.length) continue;
    const use = { kind: l.kind, state: account(l), ...(l.how ? { how: l.how } : {}), ...((direction === "out" ? l.place : l.at) ? { place: direction === "out" ? l.place : l.at } : {}), ...(l.words ? { words: l.words } : {}), ...(l.id ? { id: l.id } : {}),
      ...(l.mismatch ? { mismatch: l.mismatch } : {}), ...(l.record ? { record: l.record } : {}), ...(l.own ? { own: true } : {}), rests: rests(l) };
    for (const key of targets.length ? targets.filter((k) => paper !== slug || !keys.includes(k)) : [null])
      at(paper, key).uses.push({ ...use, ...(l.replaces?.[key] ? { replaces: l.replaces[key] } : {}) });
    for (const key of direction === "out" ? l.missing || [] : []) Object.assign(at(paper, key), { missing: true }).uses.push(use);
  }
  const order = ["reviewed", "read", "recorded", "proof", "statement", "text"];
  return [...entries.values()].map((e) => {
    e.uses.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
    const best = e.uses[0];
    // What a reader said stands before what a program found. The program's passage is kept beside it.
    const said = (k) => e.uses.find((u) => u[k])?.[k], kind = said("kind"), how = said("how"), place = said("place");
    return { ...e, kind, how, place, mismatch: said("mismatch"), record: said("record"), own: said("own"), state: best.state, replaces: e.uses.find((u) => u.replaces)?.replaces, rests: kind ? e.uses.some((u) => u.kind && u.rests) : e.uses.some((u) => u.rests),
      passages: [...new Set(e.uses.map((u) => u.words).filter(Boolean))], uses: undefined };
  }).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || Number(a.paper !== slug) - Number(b.paper !== slug));
}

// The papers a paper is linked with, and how many of the passages have been read.
export function linkedPapers(links, slug, direction) {
  const [near, far] = direction === "out" ? ["from", "to"] : ["to", "from"], papers = new Map();
  for (const l of links) {
    if (l[near][0] !== slug || l[far][0] === slug) continue;
    const p = papers.get(l[far][0]) || papers.set(l[far][0], { paper: l[far][0], read: {}, unread: 0 }).get(l[far][0]);
    if (l.kind) p.read[l.kind] = (p.read[l.kind] || 0) + 1; else p.unread++;
  }
  const strength = (p) => (p.read.requires || 0) * 100 + Object.entries(p.read).reduce((n, [k, v]) => n + (k === "cites" ? v : 10 * v), 0) + p.unread / 100;
  return [...papers.values()].sort((a, b) => strength(b) - strength(a) || a.paper.localeCompare(b.paper));
}

export const recordAddress = (r) => "https://atlas.xeroth.ai/records/" + encodeURIComponent(r.id) + "/revisions/" + r.revision;
const address = (paper, key) => "https://atlas.xeroth.ai/papers/" + encodeURIComponent(paper) + (key ? "?record=" + encodeURIComponent(key) : "");
// The answer to “what rests on this result?” and “what does this rest on?”, for an assistant and for the data address.
export async function dependencies(env, { paper, result, direction }) {
  insist(typeof paper === "string" && /^(?:arXiv:)?[\w./-]{4,80}$/i.test(paper), "Name the paper by its arXiv number, such as 2009.02824", 400);
  const slug = paper.replace(/^arXiv:/i, "").replace(/v\d+$/, "").replaceAll("/", "_");
  const d = await paperRows(env, slug);
  insist(d, "Atlas has not read " + paper + ". Search with search_collections.", 404);
  const map = await wholeMap(env), links = await paperLinks(env, d.group);
  const papers = (list) => list.map((p) => ({ ...p, title: map?.titles.get(p.paper)?.title, url: address(p.paper) }));
  const note = "Requires, definition, proves, contradicts, corrects and cites are what a reader said after comparing the passage. told_by says whether two reviewers confirmed it. A link without a kind was found by a program and nobody has read it. A link that no reviewer has judged does not change what Atlas says of a claim.";
  if (!result) return { paper: slug, version: d.group.paper_version, title: d.group.title, url: address(slug), uses: papers(linkedPapers(links, slug, "out")), used_by: papers(linkedPapers(links, slug, "in")), note };
  insist(typeof result === "string" && result.length <= 60, "Name the result as the paper does, such as Theorem 2, or by its record, such as c004", 400);
  const rows = resultRows(d.rows, result);
  insist(rows.length, "Atlas holds no record of " + result + " in " + slug + ". read_collection lists what it holds.", 404);
  const keys = rows.map((r) => r.key), starts = map ? keys.map((k) => map.at.get(slug + "/" + k)).filter((n) => n !== undefined) : [];
  const side = (dir) => {
    const direct = linksOf(links, map, slug, keys, dir).map(({ rests, passages, ...e }) => ({ ...e, rests_on_it: rests, passage: passages[0], shorthands: commandsIn(passages[0] || "", map?.titles.get(dir === "in" ? e.paper : slug)?.shorthands), paper_title: e.paper === slug ? undefined : map?.titles.get(e.paper)?.title,
      url: address(e.paper, e.key), told_by: e.own ? "Both reports came from the author’s own assistants." : STATES[e.state], record: e.record && recordAddress(e.record) }));
    const named = new Set(direct.map((e) => e.paper + "/" + (e.key || "")));
    const further = !map ? [] : reach(map, starts, dir).filter((f) => f.depth > 1).map((f) => ({ ...nodeOf(map, f.node), steps: f.depth, through: nodeOf(map, f.through) }))
      .filter((e) => !named.has(e.paper + "/" + e.key)).map((e) => ({ ...e, url: address(e.paper, e.key), through: (e.through.paper === slug ? "" : e.through.paper + " ") + (e.through.result || e.through.key) }));
    return { direct: direct.filter((e) => e.rests_on_it), further, other_links: direct.filter((e) => !e.rests_on_it) };
  };
  return JSON.parse(JSON.stringify({
    paper: slug, version: d.group.paper_version, title: d.group.title,
    result: rows.map((r) => ({ key: r.key, location: r.fields.location, statement: paperText(r.fields.statement), url: address(slug, r.key) })),
    ...(direction !== "out" ? { rests_on_this: side("in") } : {}),
    ...(direction !== "in" ? { this_rests_on: side("out") } : {}),
    ...(map ? { errors_in_what_it_rests_on: errorsBelow(map, starts).map((e) => ({ ...e, url: address(e.paper, e.key) })) } : {}),
    note,
  }));
}
