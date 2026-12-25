"""A passage of LaTeX as text with $maths$, close enough to print. The words are the paper's own.

A paper defines commands for itself, such as \\E for \\mathbb{E} or \\be for \\begin{equation}. `own` holds them as
aether/shorthands.py of the research repository reads them: {command: body}, or [number of arguments, body], or
[number of arguments, body, first argument when it is left out]. Inside a formula they stay, and the page draws them."""

import re
import unicodedata

MATHS = "equation|align|alignat|gather|multline|eqnarray|flalign|displaymath|math|dmath|IEEEeqnarray"
COMMAND = re.compile(r"\\(?:[A-Za-z@]+|[^A-Za-z@\s])\*?")
# What starts or ends a formula or a list.
FRAME = re.compile(r"\\(?:begin|end)\s*\{|\$\$|\\\[|\\\]")
# Commands that set their words in another letter, or in a place of their own.
STYLE = re.compile(
    r"\\(?:textit|textbf|emph|textrm|textsc|texttt|textsf|textsl|textup|textmd|textsuperscript|textsubscript|text|smash|fbox|raisebox\s*\{[^{}]*\}|scalebox\s*\{[^{}]*\}|"
    r"rotatebox\s*(?:\[[^\[\]]*\])?\s*\{[^{}]*\}|resizebox\s*\{[^{}]*\}\s*\{[^{}]*\}|mbox|hbox|underline|textnormal|caption|subcaption|paragraph|subparagraph|"
    r"section|subsection|subsubsection|footnote|footnotetext|uline|uppercase|MakeUppercase|centerline|textcolor\s*(?:\[\w+\])?\s*\{[^{}]*\}|"
    r"colorbox\s*\{[^{}]*\}|multicolumn\s*\{[^{}]*\}\s*\{(?:[^{}]|\{[^{}]*\})*\}|multirow\s*\{[^{}]*\}\s*\{[^{}]*\}|makecell|href\s*\{[^{}]*\}|url|title)\*?\s*(?:\[[^\[\]]*\])?\s*(?=\{)")
SHORT = {"ie": "i.e.", "eg": "e.g.", "etc": "etc.", "cf": "cf.", "etal": "et al.", "wrt": "w.r.t.", "iid": "i.i.d.", "vs": "vs.", "textless": "<", "textgreater": ">", "textasciitilde": "~",
         "textbackslash": "", "textregistered": "®", "texttrademark": "™", "checkmark": "✓", "cmark": "✓", "xmark": "✗", "S": "§", "ldots": "…", "dots": "…", "copyright": "©", "dag": "†", "ddag": "‡",
         "onedot": ".", "enspace": " ", "hfil": "", "break": "", "hfill": "", "relax": "", "quad": " ", "qquad": " ", "protect": "", "LaTeX": "LaTeX", "TeX": "TeX", "ss": "ß", "o": "ø", "O": "Ø", "ae": "æ", "aa": "å", "l": "ł", "i": "ı"}
LETTER = r"bf|it|em|sl|sc|tt|rm|sf|bfseries|itshape|scshape|ttfamily|sffamily|rmfamily|normalfont|upshape|mdseries|small|footnotesize|scriptsize|tiny|normalsize|large|Large"
UNITS = {"metre": "m", "meter": "m", "second": "s", "gram": "g", "kelvin": "K", "hertz": "Hz", "watt": "W", "joule": "J", "volt": "V", "ampere": "A", "pascal": "Pa",
         "newton": "N", "radian": "rad", "decibel": "dB", "hour": "h", "minute": "min", "bit": "bit", "byte": "B", "degree": "°", "percent": "%", "celsius": "°C",
         "degreeCelsius": "°C", "angstrom": "Å", "electronvolt": "eV", "tesla": "T", "pico": "p", "nano": "n", "micro": "µ", "milli": "m", "centi": "c", "kilo": "k",
         "mega": "M", "giga": "G", "tera": "T", "per": "/", "squared": "²", "square": "", "cubed": "³"}
STEPS = (
    (r"\\(?:State|STATE|Statex)\b\s*", "\n"), (r"\\(?:Require|REQUIRE|KwIn|KwData|Input)\b:?\s*", "\nRequire: "), (r"\\(?:Ensure|ENSURE|KwOut|KwResult|Output)\b:?\s*", "\nEnsure: "),
    (r"\\(?:ElsIf|ELSIF)\s*(?=\{)", "\nelse if "), (r"\\(?:If|IF)\s*(?=\{)", "\nif "), (r"\\(?:While|WHILE)\s*(?=\{)", "\nwhile "), (r"\\(?:ForAll|FORALL)\s*(?=\{)", "\nfor all "),
    (r"\\(?:For|FOR)\s*(?=\{)", "\nfor "), (r"\\(?:Else|ELSE)\b\s*", "\nelse "), (r"\\(?:EndIf|ENDIF|EndFor|ENDFOR|EndWhile|ENDWHILE)\b\s*", "\n"), (r"\\(?:Return|RETURN)\b\s*", "return "),
)
FORMULA = re.compile(r"\x01(\d+)\x02")
ACCENTS = dict(zip("\"'`^~=.cvuHk", "\u0308\u0301\u0300\u0302\u0303\u0304\u0307\u0327\u030c\u0306\u030b\u0328"))


def braces(text, at):
    """What the braces at this place hold and where they end, or the next sign when there are none."""
    while text[at : at + 1].isspace():
        at += 1
    if text[at : at + 1] != "{":
        m = COMMAND.match(text, at)
        return (m[0], m.end()) if m else (text[at : at + 1], at + 1)
    depth, i = 0, at
    while i < len(text):
        if text[i] == "\\":
            i += 2
            continue
        depth += (text[i] == "{") - (text[i] == "}")
        if not depth:
            return text[at + 1 : i], i + 1
        i += 1
    return None, at


def spelled(text, own, wanted=None):
    """A text in which the paper's own commands are written out as what they stand for."""
    for _ in range(5):
        out, at, changed = [], 0, False
        while m := COMMAND.search(text, at):
            name = m[0] if m[0] in own else m[0].rstrip("*")
            body, count, first = own.get(name), 0, None
            if isinstance(body, list):
                count, body, first = body[0], body[1], body[2] if len(body) > 2 else None
            elif body is not None:
                count = max(map(int, re.findall(r"#(\d)", body)), default=0)
            if body is None or wanted and not wanted.search(body):
                out.append(text[at : m.end()])
                at = m.end()
                continue
            end, given = m.start() + len(name), []
            if first is not None:
                left_out = re.compile(r"\s*\[([^\[\]]*)\]").match(text, end)
                given.append(left_out[1] if left_out else first)
                end = left_out.end() if left_out else end
            while len(given) < count:
                inside, end = braces(text, end)
                given.append(inside or "")
            if not count and text[end : end + 2] == "{}":
                end += 2
            out.append(text[at : m.start()] + re.sub(r"(\\[A-Za-z@]+)?#(\d)", lambda n: (n[1] + " " if n[1] else "") + (given[int(n[2]) - 1] if int(n[2]) <= len(given) else ""), body))
            at, changed = end, True
        text = "".join(out) + text[at:]
        if not changed:
            break
    return text


def pieces(text):
    """[(words or formula, whether it is a formula)]. A dollar sign inside braces belongs to words within the formula."""
    out, start, i = [], 0, 0
    while i < len(text):
        if text[i] == "\\":
            i += 2
            continue
        if text[i] != "$":
            i += 1
            continue
        mark = "$$" if text.startswith("$$", i) else "$"
        depth, k, end = 0, i + len(mark), None
        while k < len(text):
            if text[k] == "\\":
                k += 2
                continue
            if text[k] == "$" and depth <= 0 and text.startswith(mark, k):
                end = k
                break
            depth += (text[k] == "{") - (text[k] == "}")
            k += 1
        if end is None:
            end = text.find(mark, i + len(mark))
        if end <= i + len(mark):
            i += len(mark)
            continue
        out += [(text[start:i], False), (text[i : end + len(mark)], True)]
        start = i = end + len(mark)
    return [*out, (text[start:], False)]


def balanced(formula):
    """Whether a piece of a formula can stand alone."""
    depth = 0
    for sign in re.findall(r"\\[{}\\]|[{}]", formula):
        depth += (sign == "{") - (sign == "}")
        if depth < 0:
            return False
    return not depth and all(len(re.findall(rf"\\{a}(?![A-Za-z])", formula)) == len(re.findall(rf"\\{b}(?![A-Za-z])", formula)) for a, b in (("left", "right"), ("begin", "end")))


def said_in(formula):
    """How many ordinary words stand in a formula. Many of them mean that it is no formula."""
    return len(re.findall(r"(?<![\\A-Za-z{])[A-Za-z]{4,}(?![A-Za-z}])", re.sub(r"\\(?:text\w*|mbox|operatorname\*?|label|ref|begin|end)\s*\{[^{}]*\}", "", formula)))


def cells(t):
    """Whether a piece of LaTeX is rows of a table: two or more column marks on each line, and no line that states a relation."""
    lines = [line for line in t.split("\\\\") if line.strip()]
    return bool(lines) and all(line.count("&") > 1 and not re.search(r"[=<>]|\\(?:leq?|geq?|sim|approx|equiv|propto|to|in|neq?|ll|gg)(?![A-Za-z])", line) for line in lines)


def with_whole_ends(t):
    """A quotation that starts or ends inside a formula. The part of the formula is closed, or left out if it cannot stand alone."""
    marks = list(re.finditer(rf"\\(begin|end)\s*\{{({MATHS})(\*?)\}}|\\([\[\]])", t))
    if marks and (marks[0][1] == "end" or marks[0][4] == "]"):
        inside, rest = t[: marks[0].start()], t[marks[0].end() :]
        t = (f"\\[{inside}\\]" if balanced(inside) and said_in(inside) < 3 else "… ") + rest
        marks = list(re.finditer(rf"\\(begin|end)\s*\{{({MATHS})(\*?)\}}|\\([\[\]])", t))
    if marks and (marks[-1][1] == "begin" or marks[-1][4] == "["):
        inside = t[marks[-1].end() :]
        t = t[: marks[-1].start()] + (marks[-1][0] + inside + (f"\\end{{{marks[-1][2]}{marks[-1][3]}}}" if marks[-1][1] else "\\]") if balanced(inside) and said_in(inside) < 3 else " …")
    if len(re.findall(r"(?<!\\)\$\$", t)) % 2:
        first, last = t.find("$$"), t.rfind("$$")
        if said_in(t[last + 2 :]) < 3:
            t = t + "$$" if balanced(t[last + 2 :]) and t[last + 2 :].strip() else t[:last].rstrip() + " …"
        else:
            t = "$$" + t if balanced(t[:first]) and said_in(t[:first]) < 3 else "… " + t[first + 2 :].lstrip()
    elif len(re.findall(r"(?<!\\)\$", t)) % 2:
        opened = "$" + t
        if sum(said_in(p) for p, formula in pieces(opened) if formula) < sum(said_in(p) for p, formula in pieces(t) if formula):
            first = re.search(r"(?<!\\)\$", t)
            t = opened if balanced(t[: first.start()]) and t[: first.start()].strip() else "… " + t[first.end() :].lstrip()
        else:
            last = max(m.start() for m in re.finditer(r"(?<!\\)\$", t))
            t = t + "$" if balanced(t[last + 1 :]) and said_in(t[last + 1 :]) < 3 and t[last + 1 :].strip() else t[:last].rstrip("$ ") + " …"
    return t


def chosen(text):
    """A text in which each \\ifthenelse{\\equal{a}{b}}{...}{...} is decided."""
    while (at := text.find("\\ifthenelse")) >= 0:
        asked, end = braces(text, at + len("\\ifthenelse"))
        yes, end = braces(text, end)
        no, end = braces(text, end)
        a, then = braces(asked or "", (asked or "").find("{") if "{" in (asked or "") else 0)
        text = text[:at] + ((yes if (a or "").strip() == (braces(asked or "", then)[0] or "").strip() else no) or "") + text[max(end, at + 1) :]
    return text


def readable(tex, own=None):
    """A passage of LaTeX as text with $maths$."""
    own, t = own or {}, re.sub(r"(?<!\\)%.*", "", tex)
    t = re.sub(r"\\begin\s*\{empheq\}\s*(?:\[[^\]]*\])?\{(\w+\*?)\}(.*?)\\end\s*\{empheq\}", lambda m: f"\\begin{{{m[1]}}}{m[2]}\\end{{{m[1]}}}", spelled(t, own, FRAME), flags=re.S)
    t = with_whole_ends(t)
    unprinted = lambda t: re.sub(r"\\(?:label|vspace\*?|hspace\*?|index|footnotemark|tag\*?|thispagestyle|setlength|bibliographystyle|stepcounter|refstepcounter|phantom|color|pagestyle)\s*(?:\[[^\]]*\])?\{[^{}]*\}", "", t)
    t = re.sub(r"\\(?:noindent|centering|nonumber|notag|hfill|smallskip|medskip|bigskip|newline|par|qedhere|maketitle|displaystyle|allowdisplaybreaks)\b", " ", unprinted(t))

    def display(m):
        body = m[3].strip()
        if m[1] in ("alignat", "IEEEeqnarray"):
            body = re.sub(r"^\{[^{}]*\}", "", body)
        if m[1] in ("eqnarray", "IEEEeqnarray"):
            body = re.sub(r"&\s*(=|\\leq?|\\geq?|<|>|\\approx|\\sim)\s*&", r"&\1", body)
        body = re.sub(r"\s*\n\s*(?:\n\s*)*", "\n", body)
        lines = ("&" in body or "\\\\" in body) and not re.fullmatch(r"\\begin\{(\w+)\}.*\\end\{\1\}[.,;\s]*", body, re.S)
        return "\n$$" + ("\\begin{aligned}" + body + "\\end{aligned}" if lines else body) + "$$\n"

    t = re.sub(r"\\begin\s*\{(" + MATHS + r")(\*?)\}(?:\[[^\]]*\])?(.*?)\\end\s*\{\1\2\}", display, t, flags=re.S)
    t = re.sub(r"\\\[(.*?)\\\]", lambda m: "\n$$" + m[1].strip() + "$$\n", t, flags=re.S)
    t = re.sub(r"\\\((.*?)\\\)", r"$\1$", t, flags=re.S)
    held = []

    def hold(text):
        """The text with a mark in place of each formula, so that nothing below touches one."""
        out = []
        for part, formula in pieces(text):
            if formula:
                held.append(part if part.startswith("$$") else re.sub(r"\s*\n\s*", " ", part))
                part = f"\x01{len(held) - 1}\x02"
            out.append(part)
        return "".join(out)

    # Outside a formula the paper's own commands are words, or short names for a formula.
    t = unprinted(chosen(spelled(hold(t), own)))
    while (at := t.find("\\ensuremath")) >= 0:
        inside, end = braces(t, at + len("\\ensuremath"))
        t = t[:at] + "$" + FORMULA.sub(lambda m: held[int(m[1])].strip("$"), inside or "") + "$" + t[max(end, at + len("\\ensuremath")) :]
    t = hold(t)
    if not held and re.search(r"\\[A-Za-z]", t) and re.search(r"[=<>^_]|\\(?:leq?|geq?|sim|approx|to|in|frac|sum)(?![A-Za-z])", t) and not cells(t) and not said_in(t) and balanced(t):
        # A quotation of nothing but a part of a formula.
        held.append("$$" + ("\\begin{aligned}" + t.strip() + "\\end{aligned}" if "&" in t or "\\\\" in t else t.strip()) + "$$")
        t = "\x010\x02"
    for _ in range(3):
        t = re.sub(r"\{\s*\\(?:" + LETTER + r")\b\s*((?:[^{}]|\{[^{}]*\})*)\}", r"\1", t)
    t = re.sub(r"\\begin\{(\w+)\*?\}(?:\[([^\]]*)\])?(?:\{[^{}]*\})?", lambda m: "\n" + (m[2] + ". " if m[2] and m[1] not in ("itemize", "enumerate", "figure", "table", "tabular", "algorithm", "algorithmic") else ""), t)
    t = re.sub(r"\\end\{\w+\*?\}", "\n", t)
    t = re.sub(r"\\item\s*(?:\[([^\]]*)\])?", lambda m: "\n" + (m[1] or "•") + " ", t)
    t = re.sub(r"\\(?:[Cc]ite\w*|[a-z]*cite[a-z]*)\*?\s*(?:\[[^\]]*\]\s*)*\{[^{}]*\}", "[reference]", t)
    t = re.sub(r"\\hyperref\s*(?:\[[^\]]*\])?\{([^{}]*)\}", "(ref.)", t)
    t = re.sub(r"\\(?!href)[A-Za-z]*(?:[rR]ef|refs|cref)\*?\s*(?:\[[^\]]*\]\s*)*\{[^{}]*\}", "(ref.)", t)
    t = re.sub(r"\\includegraphics\s*(?:\[[^\]]*\])?\{[^{}]*\}|\\(?:hline|toprule|midrule|bottomrule|vfill|clearpage|newpage|null|linebreak|leavevmode|indent)\b|\\(?:cline|cmidrule)(?:\([^()]*\))?\{[^{}]*\}", " ", t)
    unit = lambda u: re.sub(r"\\([A-Za-z]+)\s*", lambda m: UNITS.get(m[1], m[1]), u).strip()
    nested = r"\{((?:[^{}]|\{[^{}]*\})*)\}"
    t = re.sub(r"\\(?:SI|qty)\s*(?:\[[^\]]*\])?" + nested + r"\s*" + nested, lambda m: m[1] + " " + unit(re.sub(r"[{}]", "", m[2])), t)
    t = re.sub(r"\\(?:si|unit)\s*(?:\[[^\]]*\])?" + nested, lambda m: unit(re.sub(r"[{}]", "", m[1])), t)
    t = re.sub(r"\\SIrange\s*(?:\[[^\]]*\])?" + nested + r"\s*" + nested + r"\s*" + nested, lambda m: f"{m[1]} to {m[2]} " + unit(re.sub(r"[{}]", "", m[3])), t)
    t = re.sub(r"\\enquote\s*" + nested, r"“\1”", t)
    t = re.sub(r"\\captionsetup\s*(?:\[[^\]]*\])?" + nested, "", t)
    t = re.sub(r"\\(?:subfigure|subfloat)\s*\[([^\]]*)\]\s*" + nested, r"\1 ", t)
    t = re.sub(r"\\ding\s*\{(\d+)\}", lambda m: "✓" if m[1] in ("51", "52") else "✗" if m[1] in ("55", "56") else "•", t)
    t = re.sub(r"\\looseness\s*=?\s*-?\d*|\\(?:strut|vphantom\s*\{[^{}]*\})", "", t)
    t = re.sub(r"\\(?:[aA]c|gls|Gls|acr)(?:short|pl|p|s|l|f|sp|lp|fp)?\*?\s*\{([^{}]*)\}", lambda m: m[1].upper() if len(m[1]) < 7 else m[1], t)
    t = re.sub(r"\\num\s*(?:\[[^\]]*\])?\{([^{}]*)\}", r"\1", t)
    for pattern, said in STEPS:
        while m := re.search(pattern, t):
            inside, end = braces(t, m.end()) if said.endswith((" ",)) and t[m.end() : m.end() + 1] == "{" else (None, m.end())
            t = t[: m.start()] + said + (inside or "") + t[end:]
    at = 0
    while m := STYLE.search(t, at):
        inside, end = braces(t, m.end())
        if inside is None:
            t, at = t[: m.start()] + t[m.end() + 1 :], m.start()
        else:
            t, at = t[: m.start()] + inside + t[end:], m.start()
    t = re.sub(r"\\(?:" + LETTER + r"|xspace|color\{\w+\})(?![A-Za-z])\s*", "", t)
    t = re.sub(r"\\(?:([\"'`^~=.])\s*|([cvuHk])(?![A-Za-z])\s*(?=\{))(\{\s*)?(?:\\([ij])(?![A-Za-z])\s*|([A-Za-z]))(?(3)\s*\})", lambda m: unicodedata.normalize("NFC", (m[4] or m[5]) + ACCENTS[m[1] or m[2]]), t)
    t = re.sub(r"\\([A-Za-z]+)(?:\{\})?", lambda m: SHORT.get(m[1], m[0]), t)
    t = t.replace("~", " ").replace("``", "“").replace("''", "”").replace("---", "–").replace("--", "–")
    t = re.sub(r"\\([%&_#{}$ ,])", r"\1", t).replace("\\\\", "\n").replace("\\@", "").replace("\\/", "")
    while FORMULA.search(t):
        t = FORMULA.sub(lambda m: held[int(m[1])], t)
    t = re.sub(r"[ \t]+", " ", t.replace("$$$$", " "))
    return re.sub(r"\s*\n\s*(?:\n\s*)*", "\n", t).strip(" \n{}")


def cut(text, size):
    """The beginning of a text with $maths$, ending after a word and outside a formula."""
    if len(text) <= size:
        return text
    out = ""
    for part, formula in pieces(text):
        if len(out) + len(part) > size:
            out += "" if formula else part[: size - len(out) + 1].rsplit(" ", 1)[0]
            break
        out += part
    return (out if out.strip() else text[:size].rsplit(" ", 1)[0]).rstrip(" ,;:") + " …"


def printed(text):
    """About how many signs a text with $maths$ takes in print."""
    text = re.sub(r"\\[A-Za-z]+\s*", "x", re.sub(r"\\(?:begin|end)\{\w+\}", "", text))
    return len(re.sub(r"[{}$&]|\\\\", "", text))


def with_whole_formulas(text, divide):
    """What divide makes of a text, without cutting a formula. A full stop at the end of a formula ends a sentence."""
    held = []

    def hold(part):
        held.append(part)
        stop = part.rstrip("$ \n\\,;")[-1:]
        return f"\x01{len(held) - 1}\x02" + ("\x03" + stop if stop in tuple(".?!") else "")

    masked = "".join(hold(part) if formula else part for part, formula in pieces(text))
    return [FORMULA.sub(lambda m: held[int(m[1])], re.sub(r"\x03[.?!]", "", s)) for s in divide(masked)]
