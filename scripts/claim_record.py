"""Give every claim of a paper one record.

The reader's files keep each claim, each check and each quotation apart. This module joins them for publication: the
paper's own words, Atlas's comment beside the claim, the table a value belongs to, the errors reported in it and how
the record changed. What a claim rests on is joined by connections.py.
"""

from collections import defaultdict
import hashlib
from pathlib import Path
import re
import unicodedata

ABBREVIATION = re.compile(
    r"(?:\b(?:[Ee]qs?|[Ee]qn|Sec|Secs|[Ff]igs?|Thm|Thms|Prop|Cor|Lem|Def|Tab|Alg|App|[Rr]efs?|No|Nos|Ch|cf|vs|al|resp|ca|"
    r"approx|p|pp|St|Dr|Prof|i\.e|e\.g|etc|w\.r\.t|i\.i\.d|a\.s|s\.t)|\b[A-Z])\.$"
)
# A capital letter ends a sentence when one of these words follows: "the statistics of S. The values ...", but not "K. Ball".
SYMBOL_ENDS = re.compile(r"\b[A-Z]\.$")
STARTS = re.compile(
    r"(?:The|This|These|Those|It|In|For|If|On|At|With|When|Where|Here|Both|Each|All|Its|Their|They|We|Only|No|None|Values?|Curves?|Figures?|Fig|Tables?|Averages?|"
    r"Under|Since|Because|Thus|Hence|So|But|As|By|Stated|Recorded|Notes?)\b(?! ?[&,])"
)


def open_brackets(text):
    """How many brackets a text leaves open. An interval such as (0, 1] closes with the other kind."""
    return sum((c in "([") - (c in ")]") for c in text)


def sentences(text):
    """The sentences of a short text, without breaking at an abbreviation or an initial."""
    out, start = [], 0
    for m in re.finditer(r"(?<=[.!?])[\"”’)\]]*\s+(?=[A-Z(\[“\"'‘0-9])", text):
        head = text[start : m.start()].rstrip("\"”’)] ")
        if ABBREVIATION.search(head) and not (SYMBOL_ENDS.search(head) and STARTS.match(text, m.end())) or open_brackets(text[start : m.end()]) > 0:
            continue
        out.append(text[start : m.end()].strip())
        start = m.end()
    rest = text[start:].strip()
    return out + [rest] if rest else out


# The older readers wrote their remarks into the statement. A remark speaks about the printed text or its support.
REMARKS = re.compile(
    r"^[(\[]?(?:(?:Reader|Referee|Atlas|Recorder)(?:['’]s)? (?:note|reading|comment|remark)s?\b|Notes?(?: for the reader)?\s*[:(]|"
    r"Interpretation(?: note)?s?\s*[:(]|Notes for the |Caveats?:|Gaps?:|Test reading:|Not stated:|Ambiguity:|Discrepancy:|Observation:|Comment:)",
    re.I,
)
REMARK = re.compile(
    r"^[(\[]?(?:Recorded as printed|As printed\b|As written, (?:the|this)|So the printed|Against the printed|From the printed|"
    r"The printed (?!claims? )(?:\w+ ){0,4}(?:is|are|has|have|omits?|lacks?|does|do|fails?|cannot|differs?|reads?|contains?|misses|equals?|"
    r"repeats?|leaves?|uses?|says?)\b|The (?:paper|text|proof|caption|authors?|statement|theorem|source) (?:prints?|misprints?|"
    r"(?:does|do|did) not|gives? no|states? no|states? neither|reports? no|offers? no|provides? no|cites? no|nowhere|never|omits?|"
    r"leaves? (?:open|unstated|undefined))\b|(?:They|It) (?:specif(?:y|ies)|gives?|states?|reports?|prints?|offers?) no\b|Neither the (?:paper|text)|No (?:proof|derivation|uncertaint(?:y|ies)|error bars?|"
    r"numbers?|significance test|value|values|citation|source|argument|justification|quantitative|formal|statistical|confidence|"
    r"definition|explicit|independent|raw) (?:\w+ ){0,6}(?:is|are|was|were)\b|Values? (?:only|read|exist)|(?:Equations?|Formulas?) read from|"
    r"(?:It|This) is (?:not|nowhere) (?:stated|proved|defined|derived|specified|said)|\(?Proof only in|The arithmetic (?:does|is)|"
    r"Arithmetic consequences|(?:Re)?(?:c|C)(?:heckable|omputable) (?:only )?(?:by|from)|No check of|That is why the (?:result|claim) is|"
    r"The (?:comparison|values?|numbers?) can be (?:checked|recomputed)|This is an unproved|This is asserted|Asserted without|Stated without|Stated in (?:prose|passing|(?:an? |the )?\w+ with(?:out| no))\b|It (?:only )?states it\b)",
    re.I,
)


# A first sentence that only says how the claim is recorded, and one that says what the paper prints: there the reader's judgement follows.
BARE = re.compile(r"^(?:Asserted|Stated|Recorded|As) [\w ]{3,40}\.$")
PRINTED = re.compile(r"^(?:The (?:paper|proof|text|authors?) prints?|The printed|As printed)\b(?!.*\bas follows\.$)", re.S)

# After the first sentence: what the reader worked out, and what the reader missed in the paper.
OWN_WORK = re.compile(r"^[(\[]?(?:(?:A |The |This )?(?:reader|recorder|referee and reader|reviewer recomputation)(?:['’]s)?\b|(?:Calculation|Internal consistency) check\b|Recomput(?:ation|ed)\b|Check(?:able|ed|ing)?\b(?=[ :(])|Points a checker|Proof as printed|AMBIGU|Measurement gap)", re.I)
MISSED = re.compile(r"^[(\[]?(?:No (?:uncertaint|error bar|significance|seed|spread|run|repetition|confidence|variance|standard)|Single (?:\w+ )?(?:values?|runs?|reali[sz]ations?)\b|Not (?:stated|printed|given)\b|Whether\b.*\bnot\b)", re.I)
UNSAID = re.compile(
    r"\b(?:is|are|was|were) not (?:(?:separately|directly|otherwise|formally) )?(?:stated|given|printed|reported|specified|shown|quantified|defined further|further defined|tested|proved|derived|"
    r"justified|explained(?! by)|described|named)\b|\bnot stated\b|\brecorded as (?:printed|stated)\b|\b(?:is|are|reads?) (?:\w+ )?ambiguous\b|\(typo\b|\binconsistent as printed\b|\bno uncertainty\b|"
    r"\b(?:paper|text|caption|table) does not (?:say|state)\b|\bonly described as\b|\b(?:is|are|exists?|appears?|given|shown|printed|plotted|values|evidence) only (?:in|as) (?:a |an |the )?(?:figures?|figs?\.|plots?|curves?)",
    re.I,
)
# A label of the reader before a colon: "Arithmetic check:", "Defects in the printed proof:", "Points for the checker:".
LABEL = re.compile(
    r"^[(\[]?(?!Claim|Authors|The (?:paper|authors?|caption|text|abstract)['’]|Qualification stated|(?:The )?Max(?:imum)? error|Caveats? (?:reported|stated|given|named)\b|"
    r"[^:]{0,60}\b(?:paper|authors?|text|caption)['’]s? own (?:text|words|caveats?|remarks?|notes?|statement))(?=[^:]{0,80}?\b(?:check(?:s|ers?|able|ed)?(?! marks?)|arithmetic|calculation|inconsisten\w+|discrepanc(?:y|ies)(?=:)|"
    r"oddit(?:y|ies)|defects?|caveats?|caution|notes?|(?:recorded|scope) gaps?|gaps? for|remarks?|readings?|qualitative only|recount|recomputed|by the reader|ambiguit(?:y|ies) (?:for|as)|"
    r"counterexample|correct(?:ed|ion)|mismatch(?:es)?|unstated|unresolved|"
    r"ambiguous|rival|qualification|(?:sign error|errors?) in the printed|WRONG|issues?|conflict|interpretive|referee['’]s|problems with|points? to)\b[^:]*:\s)"
    r"[A-Z][\w'’/., -]*(?: ?\([^()]*\))?[\w'’/., -]*:\s",
    re.I,
)
# After a remark, words with which the reader reports the paper again.
RESUMES = re.compile(r"^(?:Corollary stated|(?:Numerical|Experimental) set-?up|Also (?:asserted|claimed|stated)|The (?:authors|paper) attributes?|The authors report)\b")
# A clause in which the reader tells what the paper says, or how its numbers were averaged.
REPORTS = re.compile(
    r"^(?:From this |Here )?the (?:paper|authors?|text|abstract) (?:also |then |further )?(?:adds?|attributes?|argues?|calls?|cites?|claims?|concludes?|describes?|explains?|interprets?|"
    r"notes?|offers? this as|reports?|says?|states?|suggests?)\b(?! ?['\"‘“])|^[^;:]{0,80}\b(?:is|are) (?:said to|(?:those )?reported (?:by|in)(?! the Re(?:feree|ader)))\b|^(?:Averages?|Means?|Medians?) (?:over|of|across) \d",
    re.I,
)
# Where such a report ends and the reader goes on: "The paper says the maps are rotations, while the others are not shown".
TURNS = re.compile(r",? (?=(?:while|whereas|but|although|though|yet|so|which)\b)")
# A judgement of the reader behind a dash: "It is 'not competitive' - a conclusion beyond the exclusion times".
BEYOND = re.compile(r" [-–—] an? (?:conclusion|inference|claim|statement) (?:beyond|that goes beyond|that is not)\b")
CONDITIONAL = re.compile(r"^[(\[]?(?:Under|For|If|Let|Suppose|Assume|With|When|In|On|At|Given|Then|Moreover|Hence|Thus)\b(?!-)")


NOTED = re.compile(r"(?:Reader|Recorder)(?:['’]s)? (?:note|check|reading|observation)s?\b")
# Words with which the reader names itself.
MINE = re.compile(r"\b(?:my|mine)\b|\b(?:[Rr]eader|[Rr]eferee)['’]s\b|\b[Tt]he (?:Reader|Referee)\b|\bI (?:read|reran|cannot|can't|have not|did not)\b")
BRACKET = re.compile(r" ?\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)")
PART = re.compile(r"^\(?([b-h]|ii|iii|iv|v|vi|[2-9])\)\s")
BEFORE = dict(zip([*"bcdefgh", "ii", "iii", "iv", "v", "vi", *"23456789"], [*"abcdefg", "i", "ii", "iii", "iv", "v", *"12345678"]))
# Words in which the reader judges, even where it tells what the paper says.
OURS = (r"garbled|as printed|is meant|settle|can't say|odd|reads? (?:as|literally)|without (?:\w+ )?(?:proof|derivation|printing|restricting|saying|stating|giving|showing)|checker|on (?:this|that) reading|contrary to|checkable|arithmetic\w*|despite|not mentioned|the text names|"
        r"mis(?:print|label|quot|cit|stat|spel|align)\w*|inconsisten\w+")
JUDGES = re.compile(
    r"\b(?:" + OURS + r"|violat\w+|fail(?:s|ed)?|breaks?|contradict\w*|not (?:tested|shown|obviously)|agrees?|harmless|correct(?:ed)?|"
    r"mis\w+|trivial|rests on|does not (?:hold|follow|agree|match|present|depend)|holds?|still follows|passes|differs? from|for example|bold|biconditional|without stated|not an?|while the (?:text|paper|caption|table|figure)|"
    r"not affected|no (?:printed|number))\b|\d, not \d|^The (?:proof|text|caption|paper|parenthetical)\b.*\bbut\b|"
    r"^(?:So|Also|Thus|Hence|Note|Remarks?|Provenance|On those|That is|With it)\b|= ?[\d.,]+ ?[x*+/] ?\d", re.I)


def clauses(text):
    """A text divided at its semicolons, and at a full stop with a small letter after it, but not inside brackets."""
    out, depth, start = [], 0, 0
    for i, c in enumerate(text):
        depth += (c in "([{") - (c in ")]}")
        stop = c == "." and re.match(r" [a-z]", text[i + 1 :]) and not ABBREVIATION.search(text[start : i + 1])
        if (c == ";" or stop) and depth <= 0 and text[i + 1 : i + 2] in ("", " "):
            out.append(text[start : i + 1].strip())
            start = i + 1
    return [t for t in [*out, text[start:].strip()] if t]


def noted_apart(sentence):
    """A sentence, divided where the reader begins to speak: "It depends on K. Reader's note: ..."."""
    at = [m.start() for m in re.finditer(r"(?<=[.;] )" + NOTED.pattern, sentence) if open_brackets(sentence[: m.start()]) <= 0]
    return [sentence[a:b].strip() for a, b in zip([0, *at], [*at, None])]


def cleared(sentence, first=False):
    """A sentence without the remarks that stand in its brackets, and those remarks. Of the first sentence only what the reader notes in its own name goes."""
    said = []

    def rest(m):
        inner = m[0].strip()[1:-1]
        note = NOTED.search(inner)
        parts = clauses(inner[: note.start()] if note else inner)
        unsaid = [p for p in parts if not first and (MISSED.match(p) or UNSAID.search(p) or MINE.search(p))]
        if note or unsaid:
            said.extend(p.rstrip(";") for p in unsaid)
            said.extend([inner[note.start() :]] if note else [])
            left = " ".join(p for p in parts if p not in unsaid).strip(" ;,.")
            return m[0][: m[0].index("(")] + f"({left})" if left else ""
        return m[0]

    return BRACKET.sub(rest, sentence), ["(" + s.strip(" ;") + ")" for s in said]


def judged(sentence):
    """Whether a sentence judges what the paper prints, or says what the paper leaves out."""
    return bool(REMARK.match(sentence) or MISSED.match(sentence) or UNSAID.search(sentence) or JUDGES.search(BRACKET.sub("", sentence)) or re.search(r"\.tex\b|\bL\d{2,}\b|\bPDF p", sentence))


def spoken(sentence, passages):
    """Whether a sentence says what the quoted passages say: it judges nothing, and most of its numbers and longer words stand in them."""
    if judged(sentence):
        return False
    words = set(re.findall(r"[a-z]{4,}|\d+(?:\.\d+)?", sentence.lower()))
    return len(words) > 3 and len(words & passages) >= 0.6 * len(words)


def alone(clause):
    """A clause of a longer sentence, written as a sentence of its own."""
    clause = re.sub(r"^which (is|are|was|were)\b", lambda m: ("It " if m[1] in ("is", "was") else "They ") + m[1], re.sub(r"^(?:while|whereas|but|although|though) ", "", clause))
    clause = re.sub(r"^(?:the|th(?:os|es)e|this|that|it|which|whether|how|what|why|when|where|an?|no|by|its|values?|only|each|all|both|for|in|at|with|under|neither)\b", lambda m: m[0].capitalize(), clause)
    return clause[:-1] + "." if clause.endswith(";") else clause


def labelled(sentence):
    """Whether a sentence stands under a label of the reader's. "The paper gives a counterexample: ..." has none."""
    return bool(LABEL.match(sentence)) and (not REPORTS.match(sentence) or judged(sentence.split(":")[0]))


def reported(clause):
    """What a clause says that the paper says, and what the reader adds to it. A verdict that the paper gives is the paper's."""
    if not REPORTS.match(clause):
        return "", clause
    head, tail = clause, ""
    for turn in reversed(list(TURNS.finditer(clause))):
        rest = clause[turn.end() :]
        if UNSAID.search(rest) and "typo" not in rest and not (rest.startswith("which") and "," in BRACKET.sub("", rest)):
            head, tail = clause[: turn.start()] + ".", rest
            break
    own = REMARK.match(head) or MISSED.match(head) or UNSAID.search(head) or re.search(rf"\b(?:{OURS})\b|^The (?:text|paper)\b.*\bbut\b", BRACKET.sub("", head), re.I)
    return ("", clause) if own or any(judged(head[t.end() :]) for t in TURNS.finditer(head)) else (head, tail)


def divided(sentence, passages):
    """The clauses of a sentence that say what the paper says, and the reader's: a clause is the paper's if it reports the paper, or if the quoted passages bear it out."""
    parts = [(p, "") if spoken(p, passages) else reported(p) for p in clauses(sentence)]
    return [told for told, _ in parts if told], [alone(added) for _, added in parts if added]


def split_comment(statement, record=""):
    """What the paper claims, and what Atlas's reader remarked about it. The claim is never left empty: the first sentence belongs to it.

    A remark ends where the paper is reported again: at the next numbered part, or at a sentence that the passages quoted in the record bear out."""
    passages = set(re.findall(r"[a-z]{4,}|\d+(?:\.\d+)?", re.sub(r"\\[A-Za-z]+", " ", " ".join(q for _, q in QUOTE.findall(record))).lower()))
    kept, remarks, noting = [], [], False
    for whole in [part for s in sentences(statement) for part in noted_apart(s)]:
        s, said = whole, []
        if not REMARKS.match(s) and not BRACKET.fullmatch(s.rstrip(".")):
            s, said = cleared(s, not kept)
            if not s.strip(" ."):
                remarks.append(whole)
                continue
        if noting and (part := PART.match(s)):
            before = BEFORE[part[1]] + ")"
            noting = any(before in r for r in remarks) or not any(before in k for k in kept)
        elif noting and RESUMES.match(s):
            noting = False
        elif noting and not (OWN_WORK.match(s) or labelled(s) or REMARKS.match(s)):
            # The paper can be reported again inside a remark. Words in quotation marks are what the reader remarks on.
            first = clauses(s)[0]
            again = REPORTS.match(first) and not re.search(r"(?:^|[\s(])['\"‘“][\w(]", first)
            told, added = ([s], []) if spoken(s, passages) else divided(s, passages) if again else ([], [])
            if told:
                kept.append(alone(" ".join(told)))
                remarks += added + said
                continue
        aside = bool(kept) and bool(OWN_WORK.match(s) or labelled(s))
        noting = noting or bool(REMARKS.match(s)) or aside and not (s[0] in "([" and s.rstrip(".")[-1] in ")]")
        # "It exceeds the mean in every row (my arithmetic)" is the reader's sentence, unless the passages bear it out.
        own = bool(kept) and any(MINE.search(t) and not NOTED.search(t) for t in (s, *said)) and not spoken(s, passages)
        if noting or aside or own or REMARK.match(s) and (kept or BARE.match(s)) or kept and MISSED.match(s):
            remarks.append(whole)
            continue
        noting = not kept and bool(REMARK.match(s) and PRINTED.match(s))
        if beyond := BEYOND.search(s):
            s, said = s[: beyond.start()] + ".", [alone(s[beyond.start() :].lstrip(" -–—")), *said]
        claimed = [s]
        if kept and len(s) < 600:
            # Where a sentence says what the paper leaves out, it is the reader who speaks.
            if any(NOTED.match(p) or MISSED.match(p) or UNSAID.search(p) and not CONDITIONAL.match(p) for p in clauses(s)):
                claimed, added = divided(s, passages)
                said = added + said
        if claimed:
            kept.append(alone(" ".join(claimed)))
        remarks += said
    return (" ".join(kept), " ".join(remarks)) if kept else (statement, "")


# Licences that let Atlas print a whole theorem or passage. For any other paper Atlas prints one sentence.
REUSE = {
    "creativecommons.org/licenses/by/4.0": "CC BY 4.0",
    "creativecommons.org/licenses/by/3.0": "CC BY 3.0",
    "creativecommons.org/licenses/by-sa/4.0": "CC BY-SA 4.0",
    "creativecommons.org/publicdomain/zero/1.0": "CC0 1.0",
}


def reuse(url):
    return REUSE.get(re.sub(r"^https?://|/$", "", url or ""))


MATHS = "equation|align|alignat|gather|multline|eqnarray|flalign|displaymath|math|dmath|IEEEeqnarray"
QUOTE = re.compile(r"^--- quote (\S+)[ \t]*\n(.*?)\n--- end quote[ \t]*$", re.S | re.M)


def readable(tex):
    """A passage of LaTeX as text with $maths$, close enough to print. The words are never changed."""
    t = re.sub(r"(?<!\\)%.*", "", tex)
    t = re.sub(r"\\(?:label|vspace\*?|hspace\*?|index|footnotemark|tag\*?|thispagestyle|setlength)\s*(?:\[[^\]]*\])?\{[^{}]*\}", "", t)
    t = re.sub(r"\\(?:noindent|centering|nonumber|notag|hfill|smallskip|medskip|bigskip|newline|par|qedhere|maketitle|displaystyle|allowdisplaybreaks)\b", " ", t)

    def display(m):
        body = m[3].strip()
        if m[1] in ("alignat", "IEEEeqnarray"):
            body = re.sub(r"^\{[^{}]*\}", "", body)
        if m[1] in ("eqnarray", "IEEEeqnarray"):
            body = re.sub(r"&\s*(=|\\leq?|\\geq?|<|>|\\approx|\\sim)\s*&", r"&\1", body)
        body = re.sub(r"\s*\n\s*(?:\n\s*)*", "\n", body)
        return "\n$$" + ("\\begin{aligned}" + body + "\\end{aligned}" if "&" in body or "\\\\" in body else body) + "$$\n"

    t = re.sub(r"\\begin\{(" + MATHS + r")(\*?)\}(?:\[[^\]]*\])?(.*?)\\end\{\1\2\}", display, t, flags=re.S)
    for _ in range(3):
        t = re.sub(r"\{\\(?:bf|it|em|sl|sc|tt|rm|sf|bfseries|itshape)\b\s*((?:[^{}]|\{[^{}]*\})*)\}", r"\1", t)
    t = re.sub(r"\\\[(.*?)\\\]", lambda m: "\n$$" + m[1].strip() + "$$\n", t, flags=re.S)
    t = re.sub(r"\\\((.*?)\\\)", r"$\1$", t, flags=re.S)
    out = []
    for part in re.split(r"(\$\$.*?\$\$|(?<!\\)\$[^$]+(?<!\\)\$)", t, flags=re.S):
        if part.startswith("$"):
            out.append(part if part.startswith("$$") else re.sub(r"\s*\n\s*", " ", part))
            continue
        part = re.sub(r"\\begin\{(\w+)\*?\}(?:\[([^\]]*)\])?(?:\{[^{}]*\})?", lambda m: "\n" + (m[2] + ". " if m[2] and m[1] not in ("itemize", "enumerate", "figure", "table", "tabular") else ""), part)
        part = re.sub(r"\\end\{\w+\*?\}", "\n", part)
        part = re.sub(r"\\item\s*(?:\[([^\]]*)\])?", lambda m: "\n" + (m[1] or "•") + " ", part)
        part = re.sub(r"\\(?:cite\w*|citep|citet)\*?(?:\[[^\]]*\])*\{[^{}]*\}", "[reference]", part)
        part = re.sub(r"\\(?:eqref|[cC]?refs?|autoref|cref|Cref|thref|hyperref)\*?(?:\[[^\]]*\])?\{([^{}]*)\}", "(ref.)", part)
        for _ in range(3):
            part = re.sub(r"\\(?:textit|textbf|emph|textrm|textsc|texttt|textsf|text|mbox|underline|textnormal|caption|paragraph|subsection|section|subsubsection|footnote|uline|textcolor\{\w+\}|color\{\w+\})\*?\{([^{}]*)\}", r"\1", part)
        part = re.sub(r"\\(?:bf|it|em|sl|sc|tt|rm|sf|bfseries|itshape|xspace|small|footnotesize)\b\s*", "", part)
        part = part.replace("~", " ").replace("``", "“").replace("''", "”").replace("---", "–").replace("--", "–")
        part = re.sub(r"\\([%&_#{}$ ,])", r"\1", part).replace("\\\\", "\n")
        out.append(part)
    t = re.sub(r"[ \t]+", " ", "".join(out))
    return re.sub(r"\s*\n\s*(?:\n\s*)*", "\n", t).strip(" \n{}")


def plain_source(text):
    """LaTeX without comments, with every run of spaces the same."""
    return re.sub(r"\s+", " ", re.sub(r"(?<!\\)%.*", "", text)).strip()


def source_text(data, limit=60_000_000):
    """All LaTeX files of an arXiv source download as one text. None when the authors sent only a PDF."""
    import gzip
    import io
    import tarfile

    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:*") as archive:
            files = [m for m in archive if m.isfile() and m.name.lower().endswith((".tex", ".ltx")) and m.size < limit]
            return plain_source("\n".join(archive.extractfile(m).read().decode(errors="replace") for m in files)) or None
    except tarfile.TarError:
        pass
    try:
        text = gzip.decompress(data)[:limit].decode(errors="replace")
    except OSError:
        return None
    return plain_source(text) if "\\begin" in text else None


def unchanged_passages(claims, text):
    """The claims whose first quoted passage stands word for word in another version of the paper."""
    kept = []
    for c in claims:
        quotes = QUOTE.findall(Path(c["file"]).read_text(encoding="utf-8", errors="replace"))
        if quotes and plain_source(quotes[0][1]) in text:
            kept.append(c["id"])
    return kept


def likeness(a, b):
    a, b = (set(re.findall(r"[a-z]{3,}|\d+(?:\.\d+)?", s.lower())) for s in (a, b))
    return len(a & b) / (len(a) ** 0.5 + 1) if a else 0


def quoted(source):
    """Every quotation of a record as its length and SHA-256, after each run of white space is made one space. Whoever has the
    paper's source can find each quotation in it, also where the licence lets Atlas print one sentence only."""
    even = [(name, " ".join(text.split()).encode()) for name, text in QUOTE.findall(source)]
    return [dict(file=name, bytes=len(t), sha256=hashlib.sha256(t).hexdigest()) for name, t in even if t]


def own_words(source, statement, licence, table_row=False):
    """The paper's own words for a claim: the whole passage where its licence allows, one sentence where it does not."""
    passages = [(name, readable(text)) for name, text in QUOTE.findall(source)]
    passages = [(n, t) for n, t in passages if t and (t.count("&") - 2 * t.count("aligned")) < 3]
    if table_row or not passages:
        passages = [(n, t) for n, t in passages if "&" not in t] if table_row else passages
    if not passages:
        return None
    if licence and not table_row:
        # The passage that states the claim comes first in most records, and later ones support it. Where a later one is much nearer
        # to the claim, it states it, and a short passage before it holds the condition.
        near = [likeness(t, statement) for _, t in passages]
        best = near.index(max(near))
        if near[best] <= 1.5 * near[0] + 0.05:
            best = 0
        name, text = passages[best]
        if best and near[0] >= 0.3 and len(passages[0][1]) <= 300:
            text = passages[0][1].strip() + "\n" + text
        return dict(text=text[:6000], source=name, whole=len(text) <= 6000, licence=licence)
    best = None
    for name, text in passages:
        for s in sentences(re.sub(r"\s*\n\s*", " ", text)):
            score = likeness(s, statement) * (1 if len(s) <= 420 else 0.6)
            if len(s) > 12 and (best is None or score > best[0]):
                best = (score, name, s)
    if not best:
        return None
    s = best[2]
    if len(s) > 420:
        s = s[:420].rsplit(" ", 1)[0]
        # A cut inside a formula would print as raw LaTeX.
        if s.replace("$$", "").count("$") % 2 or s.count("$$") % 2:
            s = s[: s.rfind("$")].rstrip("$ ")
        s += " …"
    return dict(text=s, source=best[1], whole=False, licence=licence) if len(s) > 12 else None


TABLE = re.compile(r"\bTab(?:le|\.)\s*([A-Z]?\.?\d+(?:\.\d+)?|[IVX]+)\b", re.I)
ARGUED = re.compile(r"\b(?:authors?|argu\w+|suggest\w*|attribut\w+|explain\w*|conclud\w+|interpret\w*|because)\b", re.I)


def is_cell(c):
    """A claim that records one printed value of a results table."""
    s = c.get("statement", "")
    return bool(TABLE.search(c.get("location", "")) and c.get("quantity") and re.search(r"\d", s) and len(s) <= 300 and not ARGUED.search(s))


def table_name(label):
    return "claims/table-" + re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")


def natural(key):
    return [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", key)]


def tables(claims):
    """The results tables with three or more recorded values: {label: [claims in reading order]}."""
    found = defaultdict(list)
    for c in claims:
        if is_cell(c):
            found[TABLE.search(c["location"])[1].upper()].append(c)
    return {k: sorted(v, key=lambda c: natural(c["id"])) for k, v in found.items() if len(v) > 2}


def caption(sources, label):
    """A table's own caption, where a quotation holds it."""
    for text in sources:
        for m in re.finditer(r"\\caption(?:\[[^\]]*\])?\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}", text):
            words = re.sub(r"\s+", " ", readable(m[1])).strip()
            if len(words) > 12:
                first = sentences(words)[0]
                return first if len(first) <= 420 else first[:420].rsplit(" ", 1)[0] + " …"
    return None


def same_claim(a, b):
    """Whether a replacement says exactly what the replaced claim said."""
    plain = lambda r: [" ".join(r.get(k, "").split()) for k in ("statement", "premises", "regime", "definition", "quantity", "units")]
    return bool(a.get("statement")) and plain(a) == plain(b)


class Record:
    """One paper collection's claims and checks, with their links resolved."""

    def __init__(self, index):
        self.nodes = {f"{p}/{kind}/{r['id']}": r for p, rows in index.items() for kind, found in rows.items() for r in found}
        self.successor = {}
        for key, r in self.nodes.items():
            m = re.match(r"superseded by (\S+)$", r.get("withdrawal", ""))
            if m:
                self.successor[key] = m[1]

    def resolve(self, name, paper):
        """A recorded link as a key of this index. An older reader wrote the word paper for its own paper."""
        m = re.fullmatch(r"(?:arXiv:)?(.+?)(?:v\d+)?/(claims|results)/([a-z]\d+)", name)
        if not m:
            return None
        slug = paper if m[1] == "paper" else m[1].replace("/", "_")
        return f"{slug}/{m[2]}/{m[3]}"

    def current(self, key):
        """The record that replaced this one, or itself."""
        seen = set()
        while key in self.successor and key not in seen:
            seen.add(key)
            key = self.successor[key]
        return key if key in self.nodes else None

    def links(self, key):
        r, paper = self.nodes[key], key.split("/")[0]
        names = r.get("depends_on", "").split()
        found = [self.resolve(n, paper) for n in names]
        if key.split("/")[1] == "results" and not r["id"].startswith("g"):
            found += [f"{paper}/claims/{c}" for c in re.split(r"[,\s]+", r.get("claim", "")) if c.startswith("c")]
        return [k for k in dict.fromkeys(found) if k]

    def restore(self):
        """Keep a claim that a paper makes when only the record of something it rests on was replaced.

        The claim is still what the paper says. A check made under a replaced premise stays withdrawn unless the
        replacement says exactly the same."""
        changed, memo = [], {}

        def why(key, trail=()):
            if key in memo:
                return memo[key]
            r = self.nodes.get(key)
            if r is None:
                return "missing prerequisite"
            own = r.get("withdrawal", "")
            if not own.startswith("requires "):
                return own
            if key in trail:
                return own
            claim = key.split("/")[1] == "claims"
            reason = ""
            for parent in self.links(key):
                state = why(parent, (*trail, key))
                if not state:
                    continue
                target = self.current(parent)
                if target and target != parent and same_claim(self.nodes[parent], self.nodes[target]) and not why(target, (*trail, key)):
                    continue
                if not claim:
                    reason = f"requires {parent} ({state})"
                    break
            memo[key] = reason
            return reason

        for key, r in self.nodes.items():
            if r.get("withdrawal", "").startswith("requires ") and why(key) != r["withdrawal"]:
                changed.append(key)
        for key in changed:
            if memo[key]:
                self.nodes[key]["withdrawal"] = memo[key]
            else:
                del self.nodes[key]["withdrawal"]
        return changed

    def earlier(self, key):
        """The records this one replaced, oldest last."""
        slug, kind, _ = key.split("/")
        out, queue = [], self.nodes[key].get("supersedes", "").split()
        while queue:
            name = f"{slug}/{kind}/{queue.pop(0)}"
            if name in self.nodes and name not in out:
                out.append(name)
                queue += self.nodes[name].get("supersedes", "").split()
        return out


NUMBERED = dict(
    theorem="theorem", theorems="theorem", thm="theorem", thms="theorem", th="theorem", lemma="lemma", lemmas="lemma", lem="lemma",
    proposition="proposition", propositions="proposition", prop="proposition", props="proposition", corollary="corollary",
    corollaries="corollary", cor="corollary", equation="equation", equations="equation", eq="equation", eqs="equation", eqn="equation",
    eqns="equation", table="table", tables="table", tab="table", figure="figure", figures="figure", fig="figure", figs="figure",
    definition="definition", definitions="definition", remark="remark", remarks="remark", assumption="assumption",
    assumptions="assumption", algorithm="algorithm", algorithms="algorithm", conjecture="conjecture", claim="claim", example="example", examples="example",
)


def numbered(text):
    """The numbered results a text names, such as (theorem, 4.1). A range such as (3)-(5) names each of its members."""
    text = re.sub("[\u2013\u2212]", "-", text)
    out = set()
    for m in re.finditer(r"\b([A-Za-z]+)\.?\s*((?:\(?[A-Z]?\.?\d+(?:\.\d+)*[a-z]?\)?(?:\s*(?:,|and|&|-|to)\s*)?)+)", text):
        kind = NUMBERED.get(m[1].lower())
        if not kind:
            continue
        out |= {(kind, n.strip(".")) for n in re.findall(r"[A-Z]?\.?\d+(?:\.\d+)*[a-z]?", m[2])}
        for a, b in re.findall(r"\(?(\d+)[a-z]?\)?\s*-\s*\(?(\d+)[a-z]?\)?", m[2]):
            if 0 < int(b) - int(a) < 12:
                out |= {(kind, str(i)) for i in range(int(a), int(b) + 1)}
        for a, i, b, j in re.findall(r"\(?([A-Z]?\.?\d*)\.(\d+)[a-z]?\)?\s*-\s*\(?([A-Z]?\.?\d*)\.(\d+)[a-z]?\)?", m[2]):
            if a == b and 0 < int(j) - int(i) < 12:
                out |= {(kind, f"{a}.{n}") for n in range(int(i), int(j) + 1)}
    out |= {("table", n) for n in re.findall(r"\bTab(?:le|\.)\s*([IVX]+)\b", text)}
    return out


def placements(path):
    """Which claims a reader found each reported error to concern: {error id: [claim ids]}. A dash records none."""
    out = {}
    if path.is_file():
        for line in path.read_text().splitlines()[1:]:
            error, _, claims = line.split("\t")[:3]
            out[error] = [] if claims == "-" else claims.split()
    return out


DETAIL = ("fails_at", "corrected_by", "corrected_statement", "correction_check", "correction_quality", "relied_on")


def details(folder):
    """The worked parts of a reported error: where the proof fails, the corrected statement and what survives."""
    out = {}
    for path in sorted(folder.glob("M-*.txt")) if folder.is_dir() else []:
        fields = dict(re.findall(r"^([a-z_]+):[ \t]*(.*)$", path.read_text(), re.M))
        unknown = set(fields) - {"id", *DETAIL}
        if fields.get("id") != path.stem or unknown:
            raise ValueError(f"{path.name}: {unknown or 'the id differs from the file name'}")
        out[path.stem] = {k: v.strip() for k, v in fields.items() if k != "id" and v.strip()}
    return out


# The public fields of a reported error, in the order the site prints them.
ERROR = ("result", "severity", "headline", "paper_says", "truth", "how_shown", "consequences", "known", "told", "authors_reply", "admitted", "checks", "paper_title", "review", "withdrawal",
         "outcome", "note", "published", "later", "newer", "corrections")


def paper_slug(paper):
    return re.sub(r"v\d+$", "", paper or "").replace("/", "_")


def named_claims(e, slug, record):
    """The current claims that a report's own evidence names, directly or through a check of theirs."""
    out = []
    for name in e.get("records", []):
        node = record.nodes.get(f"{slug}/{name}")
        for c in [name] if name.startswith("claims/") else ["claims/" + c for c in re.split(r"[,\s]+", (node or {}).get("claim", "")) if c]:
            now = record.current(f"{slug}/{c}")
            if now and now not in out:
                out.append(now)
    return [k.split("/")[2] for k in out]


def error_rows(errors, slug, claims, read, worked, record, reviewed=()):
    """One row for each error reported in this paper, tied to the claims it concerns and to how that was decided.

    reviewed holds the claims of each error that two reviewers judged."""
    rows, by_number = [], defaultdict(list)
    current = {c["id"] for c in claims}
    for c in claims:
        for name in numbered(c.get("location", "")) if c["id"].startswith("c") else ():
            by_number[name].append(c["id"])

    def now(name):
        """The current record of a claim that a reader named, which may since have been replaced."""
        key = record.current(f"{slug}/claims/{name}")
        return key.split("/")[2] if key else None

    for e in errors:
        if e.get("kind") != "error" or paper_slug(e.get("paper")) != slug:
            continue
        named = [c for c in named_claims(e, slug, record) if c in current]
        if e["id"] in reviewed:
            basis, found = "reviewed", [c for c in dict.fromkeys(map(now, reviewed[e["id"]])) if c in current]
        elif e["id"] in read:
            basis, found = "read", [c for c in dict.fromkeys(map(now, read[e["id"]])) if c in current]
        elif named:
            basis, found = "named", named
        else:
            basis = "number"
            want = {n for n in numbered(e.get("result", "")) if n[0] not in ("figure",)}
            found = sorted({c for n in want for c in by_number.get(n, [])}, key=natural)
        rows.append(
            dict(
                key="errors/" + e["id"],
                kind="error",
                title=(e.get("headline") or e.get("result") or e["id"])[:230],
                fields={k: e[k] for k in ERROR if e.get(k)},
                claims=[dict(key="claims/" + c, basis=basis) for c in found],
                **({"detail": worked[e["id"]]} if e["id"] in worked else {}),
                **{k: e[k] for k in ("record", "day") if e.get(k)},
            )
        )
    return sorted(rows, key=lambda r: r["key"])


def dated(root, commit, folder):
    """The day each file under a folder was first committed. Empty for a shallow copy, which does not hold the history."""
    import subprocess

    git = ["git", "-C", str(root)]
    if subprocess.check_output([*git, "rev-parse", "--is-shallow-repository"], text=True).strip() == "true":
        return {}
    log = subprocess.check_output([*git, "log", "--format=%x00%cs", "--name-only", "--diff-filter=A", "--no-renames", commit, "--", folder], text=True)
    out = {}
    for entry in log.split("\0")[1:]:
        day, *paths = entry.split("\n")
        for path in filter(None, paths):
            # The log runs from the newest commit back, so the last value kept is the oldest.
            out[path] = day
    return out


def in_order(events):
    """Events by their day. One without a day stands before the event that was noted after it."""
    days, following = [], "9999"
    for e in reversed(events):
        following = e.get("date", following)
        days.append(following)
    return [e for _, _, e in sorted((day, n, e) for n, (day, e) in enumerate(zip(reversed(days), events)))]


def describe(rows, record, slug, *, licence, errors, dates, path_of, hidden):
    """Join the parts of each claim's record inside one paper's rows, and add its tables and reported errors."""
    prefix = slug + "/"
    claims = {k[len(prefix):]: r for k, r in record.nodes.items() if k.startswith(prefix + "claims/c")}
    texts = {}
    tests = defaultdict(list)
    for key, r in record.nodes.items():
        if key.startswith(prefix + "results/"):
            for c in re.split(r"[,\s]+", r.get("claim", "")):
                if c.startswith("c") and "claims/" + c in claims:
                    tests["claims/" + c].append(key[len(prefix):])
    events = defaultdict(list)

    def event(on, day, what, **more):
        events[on].append({**({"date": day} if day else {}), "event": what, **more})

    # A question that the authors leave open keeps their words, and is no claim.
    for key, source in ((k[len(prefix):], r) for k, r in record.nodes.items() if k.startswith(prefix + "claims/q")):
        if key in rows and "availability" not in rows[key]["fields"]:
            words = own_words(Path(source["file"]).read_text(encoding="utf-8", errors="replace"), source.get("statement", ""), licence)
            if words and not hidden(words["text"]):
                rows[key]["words"] = words

    for key, source in claims.items():
        row = rows[key]
        if "availability" in row["fields"]:
            continue
        text = texts[key] = Path(source["file"]).read_text(encoding="utf-8", errors="replace")
        statement, comment = source.get("statement", ""), source.get("comment", "")
        if statement and not comment:
            statement, comment = split_comment(statement, text)
        if statement:
            row["fields"]["statement"] = statement
            row["title"] = statement[:230]
        if comment:
            row["fields"]["comment"] = comment
        words = own_words(text, statement, licence, table_row=is_cell(source))
        if words and not hidden(words["text"]):
            row["words"] = words
        if quoted(text):
            row["quoted"] = quoted(text)
        event(key, dates.get(path_of(source["file"])), "recorded")
        for old in record.earlier(prefix + key):
            event(key, dates.get(path_of(record.nodes[old]["file"])), "recorded first as", key=old[len(prefix):])
        if source.get("withdrawal", "").startswith("superseded by "):
            now = source["withdrawal"].split()[-1]
            event(key, dates.get(path_of(record.nodes[now]["file"])) if now in record.nodes else None, "replaced by", key="/".join(now.split("/")[1:]))
        for t in sorted(tests[key], key=natural):
            check = record.nodes[prefix + t]
            if not check.get("withdrawal"):
                event(key, dates.get(path_of(check["file"])), "checked", key=t)
        for old in record.links(prefix + key):
            now = record.current(old)
            if now and now != old:
                event(key, dates.get(path_of(record.nodes[now]["file"])), "a claim it rests on was replaced", key=old.split("/", 1)[1], by=now.split("/", 1)[1])

    current = [c for k, c in claims.items() if not c.get("withdrawal")]
    for label, cells in tables(current).items():
        key = table_name(label)
        keys = ["claims/" + c["id"] for c in cells if "availability" not in rows["claims/" + c["id"]]["fields"]]
        if len(keys) < 3:
            continue
        words = caption([texts[k] for k in keys], label)
        quantities = list(dict.fromkeys(c.get("quantity", "") for c in cells))
        fields = dict(
            paper=cells[0].get("paper", ""),
            location="Table " + label,
            applies=" ".join(dict.fromkeys(w for c in cells for w in c.get("applies", "").split())),
            statement=f"Table {label} reports {len(keys)} values"
            + (" of " + ", ".join(q[:80] for q in quantities[:6]) + (f" and {len(quantities) - 6} other quantities" if len(quantities) > 6 else "") if quantities else "")
            + ".",
        )
        rows[key] = dict(key=key, kind="claim", title=fields["statement"][:230], fields=fields, cells=keys)
        if words and not hidden(words):
            rows[key]["words"] = dict(text=words, source="table caption", whole=False, licence=licence)
        for k in keys:
            rows[k]["part_of"] = key

    for row in errors:
        refuted = row["fields"].get("withdrawal")
        for link in row["claims"]:
            claim = rows[link["key"]]
            if not refuted:
                claim.setdefault("errors", []).append(dict(key=row["key"], basis=link["basis"]))
            event(link["key"], row["fields"].get("admitted"), "error reported", key=row["key"])
            if refuted:
                event(link["key"], row.get("day") or max((c["date"] for c in row["fields"].get("corrections", [])), default=None), "report refuted" if row["fields"].get("review") == "refuted" else "report withdrawn", key=row["key"])
            elif row.get("detail", {}).get("corrected_in"):
                event(link["key"], row["detail"]["corrected_on"], "corrected statement accepted", record=row["detail"]["corrected_in"])
        for part in ("corrected_by", "relied_on"):
            for name in re.findall(r"\bclaims/c\d+\b", row.get("detail", {}).get(part, "")):
                if name not in rows:
                    raise ValueError(f"{row['key']}: {part} names {name}, which this paper does not hold")
        for name in re.findall(r"\bclaims/c\d+\b", row.get("detail", {}).get("corrected_by", "")):
            for link in row["claims"]:
                event(link["key"], dates.get(path_of(claims[name]["file"])), "corrected statement recorded", key=name)
        rows[row["key"]] = row
    for key, found in events.items():
        # Records from one day keep the order in which they happened: recorded, checked, disputed, corrected.
        rows[key]["history"] = in_order(found)


SEARCHED = {"error": 0, "claim": 1, "open question": 1, "proof": 2, "local_proof": 2, "operator": 2, "measurement": 2, "research_run": 2, "instrument": 2, "result": 2, "gap": 3}


# Letters that have no plain form of their own, spelled as site/search.mjs spells them.
PLAIN = str.maketrans(dict(æ="ae", œ="oe", ø="o", ß="ss", ł="l", đ="d", ð="d", þ="th", ı="i"))


def terms(text):
    """The words of a text for the search, with numbers such as 4.1 or A.2 kept whole."""
    text = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).lower().translate(PLAIN)
    return set(re.findall(r"[a-z0-9]{2,40}", text)) | set(re.findall(r"(?<![\w.])(?:[a-z]\.)?\d+(?:\.\d+)+|(?<![\w.])[a-z]\.\d+", text))


def search_index(groups, rows_by_slug, store):
    """Every claim, reported error and check by the words it uses. A shorter number is a more useful kind of record."""
    entries = []
    for i, g in enumerate(groups):
        for key, r in rows_by_slug[g["slug"]].items():
            kind = "gap" if re.match(r"results/g", key) else r["kind"]
            f = r["fields"]
            if kind not in SEARCHED or f.get("withdrawal") or "availability" in f:
                continue
            rank = 4 if r.get("part_of") else SEARCHED[kind]
            entries.append((rank, i, natural(key), key, kind, r))
    entries.sort(key=lambda e: e[:3])
    shards = defaultdict(lambda: defaultdict(list))
    blocks = []
    for n, (rank, i, _, key, kind, r) in enumerate(entries):
        f = r["fields"]
        text = " ".join(str(f[k]) for k in ("statement", "headline", "result", "location", "quantity", "regime", "comment", "title", "reason", "finding", "theorem", "paper_says", "truth") if f.get(k))
        for w in terms(text + " " + (r.get("words") or {}).get("text", "") + " " + key.split("/")[1] + " " + groups[i]["slug"]):
            shards[hashlib.sha256(w.encode()).hexdigest()[:2]][w].append(n)
        if n % 400 == 0:
            blocks.append([])
        blocks[-1].append([i, key, kind, (f.get("location") or f.get("result") or "")[:80], (f.get("statement") or f.get("headline") or r["title"])[:240]])
    for shard in shards.values():
        for w, found in shard.items():
            shard[w] = [found[0], *(b - a for a, b in zip(found, found[1:]))]
    return store(dict(count=len(entries), size=400, blocks=[store(b) for b in blocks], shards={k: store(v) for k, v in sorted(shards.items())}))
