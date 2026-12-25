// The formulas in a text, drawn as MathML. A paper's own words keep the commands that the paper defines for itself,
// such as \E for \mathbb{E}, so a page names the paper whose words it prints.
import katex from "katex";

const NAMES = /\\(?:[A-Za-z@]+|[^A-Za-z@\s])/g;
const written = (tokens) => tokens.slice().reverse().map((t) => t.text + (/^\\[A-Za-z@]+$/.test(t.text) ? " " : "")).join("");
// What the braces at this place hold, and where they end.
function braced(text, at) {
  while (/\s/.test(text[at] || "")) at++;
  for (let i = at, depth = 0; text[at] === "{" && i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "{") depth++;
    else if (text[i] === "}" && !--depth) return [text.slice(at + 1, i), i + 1];
  }
  return ["", at];
}
// Some commands look at their argument, as \ifthenelse{\equal{#1}{}}{...}{...} and \IfEqCase{#1}{{a}{...}{b}{...}} do.
function settled(body) {
  for (let at, tries = 0; tries < 20 && (at = body.search(/\\(?:ifthenelse|IfEqCase)(?![A-Za-z])/)) >= 0; tries++) {
    const either = body.startsWith("\\ifthenelse", at), [asked, then] = braced(body, at + (either ? 11 : 9)), [first, after] = braced(body, then);
    let answer = "", end = after;
    if (either) {
      const [a, next] = braced(asked, asked.indexOf("{")), [b] = braced(asked, next), [second, last] = braced(body, after);
      answer = a.trim() === b.trim() ? first : second;
      end = last;
    } else {
      for (let i = 0; i < first.length;) { const [name, mid] = braced(first, i), [value, next] = braced(first, mid); if (next <= i) break; if (name.trim() === asked.trim()) answer = value; i = next; }
      end += /^\s*\[(?:[^\]{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\]/.exec(body.slice(after))?.[0].length || 0;
    }
    body = body.slice(0, at) + answer + body.slice(end);
  }
  return body;
}
// A command as [number of arguments, body], when the body leaves one out, or as [number, body, first argument when it is left out].
const command = ([count, body, first]) => (context) => {
  const given = [];
  if (first !== undefined) {
    const inside = [];
    context.consumeSpaces();
    if (context.future().text !== "[") given.push(first);
    else {
      context.popToken();
      for (let depth = 0, t = context.popToken(); t.text !== "EOF" && (depth || t.text !== "]"); t = context.popToken()) { depth += (t.text === "{") - (t.text === "}"); inside.unshift(t); }
      given.push(written(inside));
    }
  }
  if (count > given.length) given.push(...context.consumeArgs(count - given.length).map(written));
  return settled(body.replace(/(\\[A-Za-z@]+)?#(\d)/g, (m, name, n) => (name ? name + " " : "") + (given[n - 1] ?? "")));
};
// Commands of LaTeX packages that KaTeX does not know, in its own terms.
const bold = "\\boldsymbol{#1}", board = "\\mathbb{#1}", reference = [1, "\\text{(ref.)}"], unit = (t) => "\\mathrm{" + t + "}";
const PACKAGES = {
  "\\mbox": "\\text{#1}", "\\textnormal": "\\text{#1}", "\\textsc": "\\text{#1}", "\\textsl": "\\text{#1}", "\\em": "", "\\ensuremath": "{#1}", "\\xspace": "", "\\protect": "",
  "\\label": [1, ""], "\\nonumber": "", "\\notag": "", "\\ref": reference, "\\eqref": reference, "\\cref": reference, "\\Cref": reference, "\\cite": reference, "\\citep": reference, "\\footnote": [1, ""],
  "\\widebar": "\\overline{#1}", "\\Bar": "\\bar{#1}", "\\Tilde": "\\tilde{#1}", "\\Hat": "\\hat{#1}", "\\Ddot": "\\ddot{#1}", "\\bmath": bold, "\\bolds": bold, "\\mathbold": bold, "\\boldmath": "",
  "\\mathds": board, "\\mathbbm": board, "\\mathbbmss": board, "\\mathbbmsl": board, "\\mathbbl": board, "\\varmathbb": board, "\\EuScript": "\\mathcal{#1}", "\\mathpzc": "\\mathcal{#1}",
  "\\nicefrac": "{#1}/{#2}", "\\sfrac": "{#1}/{#2}", "\\fint": "⨍", "\\shortminus": "-", "\\bigast": "\\ast", "\\hdots": "\\cdots", "\\uppi": "\\pi", "\\uptheta": "\\theta", "\\upmu": "\\mu", "\\buildrel": "", "\\bigtimes": "\\times",
  "\\func": "\\operatorname{#1}", "\\displaylimits": "", "\\dvtx": ":", "\\break": "", "\\mspace": "\\mskip#1", "\\eqno": "\\qquad ", "\\fontfamily": [1, ""], "\\selectfont": "", "\\llparenthesis": "(\\!|", "\\rrparenthesis": "|\\!)",
  "\\scalebox": [2, "\\text{#2}"], "\\resizebox": [3, "\\text{#3}"], "\\rotatebox": [2, "\\text{#2}"], "\\scaleobj": [2, "#2"], "\\mathcolor": [2, "#2"], "\\textsuperscript": "^{\\text{#1}}", "\\added": "#1", "\\underaccent": "\\underset{#1}{#2}", "\\prescript": "{}^{#1}_{#2}{#3}",
  "\\SI": "#1\\,#2", "\\qty": "#1\\,#2", "\\unit": "#1", "\\si": "#1", "\\num": "#1", "\\ang": "#1^\\circ", "\\arcsec": "''",
  ...Object.fromEntries(Object.entries({ metre: "m", meter: "m", second: "s", gram: "g", kelvin: "K", hertz: "Hz", watt: "W", joule: "J", volt: "V", ampere: "A", pascal: "Pa", newton: "N", radian: "rad", decibel: "dB", hour: "h",
    pico: "p", nano: "n", milli: "m", centi: "c", kilo: "k", mega: "M", giga: "G", tera: "T" }).map(([name, sign]) => ["\\" + name, unit(sign)])), "\\micro": "\\mu ", "\\per": "/", "\\squared": "^2", "\\cubed": "^3", "\\percent": "\\%",
};
// KaTeX stretches no double brackets.
const plainer = (t) => t.replace(/\\left\s*\\llbracket(?![A-Za-z])/g, "\\left.\\llbracket ").replace(/\\right\s*\\rrbracket(?![A-Za-z])/g, "\\rrbracket\\right.");
const ready = (own) => Object.fromEntries(Object.entries(own).map(([name, body]) => [name, typeof body === "string" ? plainer(body) : command([body[0], plainer(body[1]), body[2]])]));
const known = ready(PACKAGES);

// The paper whose words are being written out. A page is written in one uninterrupted step, so it never meets another page's paper.
let now = known, named = {};
export function inWordsOf(own, write) {
  const before = [now, named];
  [now, named] = own ? [{ ...known, ...ready(own) }, own] : [known, {}];
  try { return write(); } finally { [now, named] = before; }
}
// The commands of its own that a paper uses in these words, and those that they are made of.
export function commandsIn(words, own) {
  const found = {}, open = [String(words)];
  if (own) while (open.length) for (const name of open.pop().match(NAMES) || []) for (const n of [name, name + "*"])
    if (Object.hasOwn(own, n) && !Object.hasOwn(found, n)) { found[n] = own[n]; open.push([own[n]].flat().join(" ")); }
  return Object.keys(found).length ? found : undefined;
}
// The commands that this LaTeX defines, in the same form. The last definition of a command holds.
const NAME = "\\\\(?:[A-Za-z@]+|[^A-Za-z@\\s])", DEFINES = /\\((?:re)?newcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|DeclarePairedDelimiter|DeclareBoldMathCommand|[gex]?def|let)(?![A-Za-z@])\s*(\*)?\s*/g;
const FIXED = /^\\(?:left|right|middle|begin|end|text|math(?:rm|bf|bb|cal|scr|sf|it|tt)|boldsymbol|bm|operatorname|frac|sqrt|label|ref|eqref|cite|[^A-Za-z0-9*|<>])$/;
export function commandsDefined(tex) {
  const found = {}, keep = (name, count, body, first) => {
    const most = Math.max(0, ...[...body.matchAll(/#(\d)/g)].map((m) => Number(m[1])));
    if (!FIXED.test(name) && !/\\[A-Za-z]*@/.test(name + body)) found[name] = first !== undefined ? [count, body, first] : count === most ? body : [count, body];
  };
  for (const { 0: whole, 1: how, 2: star, index } of tex.matchAll(DEFINES)) {
    const rest = tex.slice(index + whole.length), named = new RegExp("^(?:\\{\\s*(" + NAME + ")\\s*\\}|(" + NAME + "))").exec(rest), name = named?.[1] || named?.[2];
    if (!name) continue;
    let at = named[0].length;
    if (how === "let") {
      const other = new RegExp("^\\s*=?\\s*(" + NAME + "|[^\\s{}#$&~])").exec(rest.slice(at))?.[1];
      if (other && other !== name) keep(name, 0, typeof found[other] === "string" ? found[other] : other);
    } else if (how.endsWith("def")) {
      const taken = /^(?:#\d)*\s*(?=\{)/.exec(rest.slice(at));
      if (taken) keep(name, taken[0].trim().length / 2, braced(rest, at + taken[0].length)[0]);
    } else if (how === "DeclarePairedDelimiter") {
      const [left, then] = braced(rest, at), [right] = braced(rest, then);
      if (left && right) keep(name, 1, "\\left" + left.trim() + "#1\\right" + right.trim()), keep(name + "*", 1, "\\left" + left.trim() + "#1\\right" + right.trim());
    } else if (how === "DeclareMathOperator" || how === "DeclareBoldMathCommand") {
      const [body] = braced(rest, at);
      if (body) keep(name, 0, (how === "DeclareMathOperator" ? "\\operatorname" + (star || "") : "\\boldsymbol") + "{" + body + "}");
    } else {
      const count = /^\s*\[(\d)\]/.exec(rest.slice(at)), first = count && /^\s*\[([^[\]]*)\]/.exec(rest.slice(at + count[0].length));
      at += (count?.[0].length || 0) + (first?.[0].length || 0);
      while (/\s/.test(rest[at] || "")) at++;
      if (rest[at] === "{") keep(name, Number(count?.[1] || 0), braced(rest, at)[0], first?.[1]);
    }
  }
  return found;
}

// Where a formula ends. A dollar sign inside braces belongs to words within the formula.
function closing(text, at, mark) {
  for (let i = at, depth = 0; i < text.length && i < at + 8000; i++) {
    const c = text[i];
    if (c === "\\") i++;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === "\n" && mark === "$") break;
    else if (c === "$" && depth <= 0 && text.startsWith(mark, i)) return i;
  }
  const next = text.indexOf(mark, at);
  return next > 0 && next < at + 8000 && !(mark === "$" && text.slice(at, next).includes("\n")) ? next : -1;
}
// A text as pieces: [words], or [formula, the dollar signs around it].
export function pieces(text) {
  const out = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") { i++; continue; }
    if (text[i] !== "$") continue;
    const mark = text[i + 1] === "$" ? "$$" : "$", start = i + mark.length, end = closing(text, start, mark);
    if (end <= start) { i = start - 1; continue; }
    out.push([text.slice(from, i)], [text.slice(start, end), mark]);
    from = end + mark.length;
    i = from - 1;
  }
  out.push([text.slice(from)]);
  return out;
}
// A formula as MathML, or null when it cannot be drawn.
export function drawn(formula, display) {
  const own = plainer(formula).replace(/(\\[A-Za-z]+)\*/g, (m, name) => Object.hasOwn(named, name + "*") ? name : m);
  const held = () => Object.fromEntries(Object.entries(now).map(([name, body]) => [name, typeof body === "string" && !body.includes("#") ? "{" + body + "}" : body]));
  // As it stands; as one line of a set of equations; and with each short name kept together, as in p_\theta.
  for (const [text, macros] of [[own, () => ({ ...now })], ...(/&|\\\\/.test(own) ? [["\\begin{aligned}" + own + "\\end{aligned}", () => ({ ...now })]] : []), [own, held]])
    try {
      return katex.renderToString(text, { output: "mathml", displayMode: display, trust: false, throwOnError: true, strict: "ignore", maxExpand: 1000, maxSize: 20, macros: macros() });
    } catch {}
  return null;
}
