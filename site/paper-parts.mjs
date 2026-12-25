// Split a paper's own source into parts that one session can read whole, and list what each part has to account for.
// The same source always gives the same parts, so a part has one address.
import { openPaper } from "./admit-paper.mjs";
import { headingsIn, pdfName, printedItems, titleOf, withoutReferences } from "./pdf-text.mjs";
import { insist } from "./record.mjs";

const SIZE = 24000, LEAST = 6000, MACROS = 6000;
const uncommented = (t) => t.replace(/(?<!\\)((?:\\\\)*)%[^\n]*\n?/g, (m, slashes) => slashes + (m.endsWith("\n") && slashes ? "\n" : ""));
const name = (f) => f.trim().replace(/^\.\//, "").replace(/(?<!\.tex)$/, (m, at, all) => all.endsWith(".tex") ? "" : ".tex");

// One text in reading order, with every \input and \include in its place.
function joined(files, file, folder = "", depth = 0) {
  const found = [folder + name(file), name(file)].find((f) => files.has(f));
  if (!found || depth > 8) return "";
  return uncommented(files.get(found)).replace(/\\(?:input|include|subfile)\s*\{([^{}]+)\}|\\(?:sub)?import\*?\s*\{([^{}]*)\}\s*\{([^{}]+)\}|\\input\s+([\w./-]+)/g, (m, braced, dir, inside, bare) => {
    const next = braced || inside || bare;
    if (/\.(?:bbl|bib|sty|cls|tikz|pgf)$/.test(next)) return "";
    return joined(files, next, inside ? dir.replace(/^\.\//, "").replace(/([^/])$/, "$1/") : folder, depth + 1);
  });
}
export function readingOrder(members) {
  const files = new Map([...members].map(([f, d]) => [f, typeof d === "string" ? d : new TextDecoder("utf-8").decode(d)]));
  const whole = [...files.keys()].filter((f) => /\\begin\s*\{document\}|^\s*\\document(?:class|style)/m.test(uncommented(files.get(f))))
    .map((f) => joined(files, f)).sort((a, b) => b.length - a.length)[0] ?? [...files.keys()].map((f) => joined(files, f)).sort((a, b) => b.length - a.length)[0];
  const [head, ...rest] = whole.split(/\\begin\s*\{document\}/);
  const body = rest.length ? rest.join("") : head;
  return { head: rest.length ? head : "", body: body.split(/\\end\s*\{document\}/)[0]
    .replace(/\\begin\s*\{(tikzpicture|pgfpicture|tikzcd|filecontents\*?|psfrags|picture)\}[^]*?\\end\s*\{\1\}/g, "[drawing left out]")
    .replace(/\\begin\s*\{thebibliography\}[^]*?\\end\s*\{thebibliography\}/g, "").replace(/\\bibliography(?:style)?\s*\{[^{}]*\}/g, "") };
}

const RESULT = /theorem|lemma|proposition|corollar|conjecture|claim|fact|result|observation/i;
const KNOWN = { theorem: "Theorem", thm: "Theorem", lemma: "Lemma", lem: "Lemma", proposition: "Proposition", prop: "Proposition", corollary: "Corollary", cor: "Corollary", coro: "Corollary", conjecture: "Conjecture", conj: "Conjecture" };
// The environments in which this paper prints its results, with the name it prints for each.
function resultNames(head, body) {
  const names = new Map(Object.entries(KNOWN));
  for (const m of (head + body).matchAll(/\\(?:sp)?newtheorem\*?\s*\{([^{}]+)\}\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) names.set(m[1], m[2].replace(/\\[a-z]+\s*|[{}]/gi, "").trim() || m[1]);
  for (const m of (head + body).matchAll(/\\declaretheorem\s*(?:\[([^\]]*)\])?\s*\{([^{}]+)\}/g)) names.set(m[2], /name\s*=\s*\{?([^,{}\]]+)/.exec(m[1] || "")?.[1].trim() || m[2]);
  return new Map([...names].filter(([env, printed]) => RESULT.test(printed) || KNOWN[env]));
}
const EQUATION = new Set(["equation", "align", "gather", "multline", "eqnarray", "flalign", "alignat", "dmath", "subequations"]);
const TABLE = new Set(["table", "table*", "longtable", "sidewaystable", "wraptable"]);
const ALGORITHM = new Set(["algorithm", "algorithm*", "algorithm2e", "algo"]);
const plain = (t) => t.replace(/\\(?:label|cite[a-z]*|footnote)\s*(?:\[[^\]]*\])*\{[^{}]*\}/g, " ").replace(/\s+/g, " ").trim();
// Many authors write \be for \begin{equation}.
function shorthands(head, body) {
  const short = new Map();
  for (const m of (head + body).matchAll(/\\(?:(?:re)?newcommand\*?\s*\{?|def\s*)\\([a-zA-Z]+)\}?\s*\{\s*\\(begin|end)\s*\{([a-z]+\*?)\}\s*\}/g)) short.set(m[1], [m[2], m[3]]);
  return short;
}
// Every \begin and \end, with the numbered equations of plain TeX.
function* environments(text, short) {
  const marks = new RegExp("\\\\(begin|end)\\s*\\{([^{}]+)\\}|\\\\l?eqno\\b" + (short.size ? "|\\\\(" + [...short.keys()].join("|") + ")(?![a-zA-Z])" : ""), "g");
  for (const m of text.matchAll(marks)) {
    const [edge, env] = m[3] ? short.get(m[3]) : m[1] ? [m[1], m[2].trim()] : ["eqno", "equation"];
    yield { edge, env, at: m.index, after: m.index + m[0].length };
  }
}
// Everything the reader has to account for: each printed result, numbered equation, table and algorithm. A numbered
// equation inside a proof is a step of that proof, so it is only counted.
function itemsIn(text, results, short) {
  const items = [], count = {}, open = [];
  let steps = 0;
  const all = [...environments(text, short)];
  for (const [i, { edge, env, at, after }] of all.entries()) {
    if (edge === "end") { const k = open.lastIndexOf(env); if (k >= 0) open.splice(k); continue; }
    const kind = edge === "eqno" || EQUATION.has(env) ? "E" : TABLE.has(env) ? "T" : ALGORITHM.has(env) ? "A" : results.has(env) || env === "restatable" ? "R" : null;
    const nested = open.some((e) => EQUATION.has(e) || ALGORITHM.has(e)), proof = open.some((e) => /proof/i.test(e));
    if (edge === "begin") open.push(env);
    if (!kind || nested) continue;
    if (kind === "E" && proof) { steps++; continue; }
    const end = edge === "eqno" ? after : all.slice(i + 1).find((e) => e.edge === "end" && e.env === env)?.at ?? Math.min(text.length, after + 3000);
    const from = edge === "eqno" ? Math.max(0, text.lastIndexOf("$$", at)) : at, inside = edge === "eqno" ? text.slice(from + 2, at) : text.slice(after, end);
    if (kind === "E" && /\\(?:nonumber|notag)\b/.test(inside) && !/\\\\/.test(inside)) continue;
    count[kind] = (count[kind] || 0) + 1;
    const label = /\\label\s*\{([^{}]+)\}/.exec(inside)?.[1], printed = env === "restatable" ? results.get(/^\s*(?:\[[^\]]*\])?\s*\{([^{}]+)\}/.exec(inside)?.[1]) || "Theorem" : results.get(env);
    const caption = /\\caption\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)/.exec(inside)?.[1];
    items.push({ id: kind + count[kind], what: kind === "R" ? printed : { E: "Equation", T: "Table", A: "Algorithm" }[kind], ...(label ? { label } : {}), starts: plain(kind === "T" || kind === "A" ? caption || inside : inside).slice(0, 120), at: from });
  }
  return { items, steps };
}

const DEFINED = /\\(?:(?:re)?newcommand|providecommand|def|let|Declare(?:MathOperator|PairedDelimiter)[A-Za-z]*)\*?\s*\{?\s*(\\(?:[a-zA-Z]+|[^a-zA-Z\s]))|\\(?:(?:sp)?newtheorem\*?|declaretheorem\s*(?:\[[^\]]*\])?)\s*(\{[^{}]+\})/g;
const commands = (t) => t.match(/\\(?:[a-zA-Z]+|[^a-zA-Z\s])/g) || [];
// The shorthands that a part uses, and those that they are made of. Many papers carry hundreds that they never use.
export function shorthandsFor(head, text) {
  const lines = head.split("\n").map((line) => ({ line: line.trim(), names: [...line.matchAll(DEFINED)].map((m) => m[1] || m[2]) }));
  const used = new Set([...commands(text), ...[...text.matchAll(/\\begin\s*(\{[^{}]+\})/g)].map((m) => m[1])]), kept = new Set();
  for (let before = -1; kept.size > before;) {
    before = kept.size;
    for (const l of lines) if (!kept.has(l) && l.names.some((n) => used.has(n))) { kept.add(l); for (const c of commands(l.line)) used.add(c); }
  }
  return lines.filter((l) => kept.has(l)).map((l) => l.line).join("\n").slice(0, MACROS);
}

// The places where a text may be cut: never inside an environment.
function cuts(text, at) {
  const found = [];
  let depth = 0;
  for (const m of text.matchAll(/\\(begin|end)\s*\{[^{}]+\}|\n\s*\n/g)) {
    if (m[1] === "begin") depth++; else if (m[1] === "end") depth = Math.max(0, depth - 1); else if (!depth) found.push(at + m.index + m[0].length);
  }
  return found;
}
// A text cut into parts of one session, at the places given: sections first, then the places inside a long one.
function pieced(body, heads, inner, any) {
  const starts = [0, ...heads.filter((i) => i > 0)];
  const pieces = starts.flatMap((from, i) => {
    const to = starts[i + 1] ?? body.length;
    if (to - from <= SIZE) return [[from, to]];
    // A long section is cut at a subsection or a paragraph, whichever comes last before the limit.
    const sub = inner(from, to), places = any(from, to), out = [];
    for (let start = from; start < to;) {
      if (to - start <= SIZE) { out.push([start, to]); break; }
      const fits = (l, least) => l.filter((c) => c > start + least && c <= start + SIZE).at(-1);
      const end = fits(sub, SIZE / 3) || fits(places, SIZE / 3) || places.find((c) => c > start) || to;
      out.push([start, end]);
      start = end;
    }
    return out;
  });
  const parts = [];
  for (const [from, to] of pieces) {
    const last = parts.at(-1);
    if (last && (to - last[0] <= SIZE) || last && to - from < LEAST / 4) last[1] = to; else parts.push([from, to]);
  }
  return parts;
}
// A paper that exists only as a PDF: its printed headings, results, equation numbers and tables take the place of the TeX.
function pdfParts(text) {
  const body = withoutReferences(text), heads = headingsIn(body), items = printedItems(body);
  const lines = (from, to) => [...body.slice(from, to).matchAll(/[.:]\s*\n/g)].map((m) => from + m.index + m[0].length);
  return { head: "", pdf: true, parts: pieced(body, heads, () => [], lines).map(([from, to], i) => ({
    n: i + 1, title: titleOf(body.slice(from, to)) || (i ? "" : "Opening"), page: body.slice(0, from).split("\f").length, steps: 0, text: body.slice(from, to),
    items: items.filter((x) => x.at >= from && x.at < to).map((x) => ({ ...x, at: x.at - from })) })) };
}
export function partsOf(members) {
  if (members.has(pdfName)) return pdfParts(new TextDecoder().decode(members.get(pdfName)));
  const { head, body } = readingOrder(members);
  insist(body.trim().length > 400, "Atlas could not find the text of this paper in its source", 422);
  const places = (pattern, from = 0, to = body.length) => [...body.slice(from, to).matchAll(pattern)].map((m) => from + m.index);
  const parts = pieced(body, places(/\\(?:part|chapter|section)\*?\s*(?:\[[^\]]*\])?\s*\{/g),
    (from, to) => places(/\\(?:sub)+section\*?\s*(?:\[[^\]]*\])?\s*\{/g, from, to), (from, to) => cuts(body.slice(from, to), from));
  const results = resultNames(head, body), short = shorthands(head, body);
  return { head, parts: parts.map(([from, to], i) => {
    const text = body.slice(from, to), title = /\\(?:part|chapter|section)\*?\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(text)?.[1];
    return { n: i + 1, title: title ? plain(title.replace(/\\label\s*\{[^{}]*\}/g, "")).slice(0, 140) : i ? "" : "Opening", ...itemsIn(text, results, short), text };
  }) };
}
// The part as the reader sees it. Each item carries its name in front, so that an answer can refer to it.
export function marked(part) {
  let out = "", from = 0;
  for (const i of part.items) { out += part.text.slice(from, i.at) + "⟦" + i.id + "⟧"; from = i.at; }
  out += part.text.slice(from);
  let page = part.page;
  out = out.replace(/\f/g, () => "⟦P" + ++page + "⟧\n");
  return out.length > 1.5 * SIZE ? out.slice(0, 1.5 * SIZE) + "\n[This part goes on. Read the rest with read_paper.]" : out;
}
export const unmarked = (t) => t.replace(/⟦[A-Z]\d+⟧/g, "");

export async function paperParts(paper, fetcher = fetch) {
  const { members, archive } = await openPaper(paper, fetcher);
  return { paper, archive_sha256: archive, members, ...partsOf(members) };
}
