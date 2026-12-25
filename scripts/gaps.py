"""Say in one of five accepted reasons why a claim could not be checked, and gather what a paper leaves out.

Atlas's reader wrote each reason in its own words. The rules below sort those words. A reason that fits none of the five
is not an accepted one, and the claim is open again. A reader who writes `why: missing_material` in the file of a gap
decides it, and so does an accepted answer.
"""

from collections import defaultdict
import re

from claim_record import natural
from connections import label

ACCEPTED = ("ambiguous_source", "missing_premise", "missing_library", "missing_material", "resource_limit")
# nothing_printed: the method has nothing to test here. figure_only: the value stands only in a figure. wrong: the claim is
# false as printed, which is a finding. open: nobody has tried, or the reason is none of the five.
OTHERS = ("nothing_printed", "figure_only", "wrong", "open")

_ = lambda pattern: re.compile(pattern, re.I)
UNTRIED = _(r"^\s*$|mission for this paper was written before|not (?:yet )?(?:been )?attempted|was not (?:selected|chosen)")
WRONG = _(r"^(?:not stated[.:]? )?(?:it is )?false (?:as|in)\b|\bfalse as (?:printed|stated)\b")
LIBRARY = _(r"\bmathlib\b[^.]{0,80}(?:lack|no\b|not\b|neither)|(?:lacks?|not|no|none|neither|cannot be)[^.]{0,80}\b(?:in )?mathlib\b|lean(?:’s|'s)? library")
AMBIGUOUS = _(r"\bambiguous\b|two (?:different )?(?:readings|interpretations)|can be read (?:as|in|either|two)")
FIGURE = _(
    r"(?:only|just|solely) (?:in|as|on|by|from) (?:a |the |an )?(?:\w+ ){0,3}(?:fig|image|plot|graph|curve|panel|legend|heat ?map|marker)|figure[- ]only|(?:supported|shown|given|printed|appears?|exists?) only (?:in|as|by|on) (?:a |the )?(?:\w+ ){0,2}(?:fig|image|plot|graph|curve|panel|bar)|"
    r"\bcurves? (?:(?:in|of) (?:the )?fig|only)|not read from (?:a |the )?fig|bar labels")
# The paper prints the value, and only what lies behind it stands in a figure.
GIVEN = _(r"(?<!not )\bprinted (?:with(?:out| only| no)\b|as rough)|\bha(?:s|ve) no printed uncertaint|\bprints [^.;]{0,80}\bvalues? [^.;]{0,20}with no uncertaint")
UNREAD = _(r"\bprints no (?:number|value)|\bonly as (?:an image|plotted)")
NOTHING = _(
    r"(?:claim|statement|passage|result|this|eq\.? ?\(?\w+\)?) (?:is|states|gives|concerns|expresses|asserts)[^.]{0,60}(?:theorem|identity|asymptotic|almost[- ]sure|definition|convention|proof|design choice|"
    r"modelling choice|symbolic|algebraic|general formula|closed[- ]form|qualitative|ordinal)\b|"
    r"(?:claim|passage|quote|statement|sentence|paragraph|text|paper) (?:itself )?(?:prints|contains|states|gives|has|reports|carries) no (?:specific |single |printed |claimed |numerical |numeric |physical |measured |such )*(?:(?:number|numeric|value|quantity|result|measurement)s?\b|numerical (?!(?:run-level )?(?:uncertaint|dispersion|spread|interval|error|tolerance))\w)|"
    r"no (?:specific |printed |single |numerical |numeric )*(?:number|value|numeric result|numerical result|quantity) (?:is |are )?(?:printed|given|stated|asserted|to (?:compare|test|check|reproduce|recompute))|"
    r"(?:with|without|and|but|are formulas with) (?:a |any )?no printed (?:number|numeric|value)|\bwith no printed\b|no (?:number|numeric value) to compute|symbolic (?:results?|sum|expressions?|inequality)|(?:rule|identity|statement|bound|inequality) is symbolic|big-o|complexity statement|formatting claim|"
    r"nothing to (?:measure|compute|compare|test|check|reproduce)|normali[sz]ation convention|theorem bounds|purely (?:theoretical|mathematical|formal)|there is no printed (?:value|number)|^no printed (?:number|numerical result)")
MATERIAL = _(
    r"uncertaint|dispersion|missing (?:\w+ )?(?:inputs?|data|values|details|scores)|standard (?:error|deviation)|\binterval\b|error bars?|\bspread\b|\bseeds?\b|per-(?:run|seed|image|trial|replicate|split|example|sample|draw|item|task|episode|group|pixel|scene|dataset|fold)|run-level|"
    r"(?:raw|original|underlying|individual|held-out|realized|paired|archived|training|evaluation|experimental|run) (?:data|scores?|outputs?|labels?|predictions?|samples?|draws?|losses|outcomes?|files?|images?|logs?)|"
    r"(?:data|dataset|code|weights|checkpoints?|samples?|draws?|inputs?|scripts?|archive|outputs?|scores|details) (?:\w+ ){0,4}(?:is|are|were|was) (?:not|missing|unavailable|absent)|"
    r"\b(?:un|not )(?:available|published|released|supplied|retriev\w+|archived|provided|reported|printed)|unavailable|unpublished|(?:trained|fitted) (?:models?|networks?|weights|parameters|encoders?)|"
    r"(?:does|do|did) not (?:supply|provide|publish|report|release|print|tabulate)|(?:suppl|provid|print|giv|report|publish)\w* no\b|no (?:paired|reported|matched|measured|independent|tabulated|numerical|stated) |"
    r"monte[- ]carlo|own (?:simulat|experiment|measure|run|print)\w*|(?:only|just) (?:in|as|on|by|from) (?:a |the |an )?(?:\w+ ){0,3}(?:fig|image|plot|graph|curve|panel|legend|heat ?map)|figure[- ]only|\bcurves?\b|"
    r"cannot be (?:re-?comput|re-?run|re-?calculat|reproduc)\w*|(?:requires|needs) (?:the|individual|access)")
PREMISE = _(
    r"undefined|(?:un|not |never )(?:specified|defined|stated|quantified|derived|given)|none of these is defined|no (?:precise|explicit|exact|faithful|sharp) |no (?:definition|proof|derivation|criterion|scalar criterion)|"
    r"(?:does|do|did) not (?:define|specify|state|say|derive|write)|heuristic|informal|qualitative|interpretive|order[- ]of[- ]magnitude|postulat|modelling assumption|without (?:a )?(?:stated|derivation|proof)|asserted|"
    r"physical argument|missing|omits?\b")


def reason(text, method="", why="", tabled=False):
    """One of the five accepted reasons, or what else the text says. tabled: the paper prints the value in a table."""
    if why in ACCEPTED or why in OTHERS:
        return why
    text = " ".join(text.split())
    if UNTRIED.search(text):
        return "open"
    if WRONG.search(text):
        return "wrong"
    if LIBRARY.search(text):
        return "missing_library"
    if method == "proof":
        order = [("ambiguous_source", AMBIGUOUS), ("missing_premise", PREMISE), ("missing_material", MATERIAL)]
    else:
        given = GIVEN.search(text) and not UNREAD.search(text)
        order = [*([] if tabled or given else [("figure_only", FIGURE)]), *([] if given else [("nothing_printed", NOTHING)]), ("missing_material", MATERIAL), ("ambiguous_source", AMBIGUOUS), ("missing_premise", PREMISE)]
    return next((name for name, pattern in order if pattern.search(text)), "open")


def place(rows, gap):
    """The result a gap is about, as the paper names it."""
    claims = [rows[c] for c in ("claims/" + c for c in re.split(r"[,\s]+", gap["fields"].get("claim", ""))) if c in rows and not rows[c]["fields"].get("withdrawal")]
    return next(filter(None, (label(c["fields"].get("location", "")) for c in claims)), "") or "The paper"


def settle(rows, searches=()):
    """Give each current gap of one paper its reason. A gap whose claims were all replaced belongs to the past.

    searches holds the accepted answers that said where the missing things are. What was found opens its claims again."""
    for key, r in rows.items():
        if not re.match(r"results/g", key) or r["fields"].get("withdrawal") or "availability" in r["fields"]:
            continue
        f = r["fields"]
        claims = ["claims/" + c for c in re.split(r"[,\s]+", f.get("claim", "")) if c.startswith("c")]
        if claims and not any(c in rows and not rows[c]["fields"].get("withdrawal") for c in claims):
            f["withdrawal"] = "every claim it was about has been replaced"
            continue
        r["why"] = reason(f.get("reason", ""), f.get("type", ""), f.pop("why", ""), place(rows, r).startswith("Table"))
    for a in searches:
        items = {i["n"]: (i["place"], i["why"]) for i in a["job"]["inputs"]["items"]}
        for e in a["job"]["answer"]["entries"]:
            meant = {items[n] for n in e["items"]}
            for r in [r for r in rows.values() if r.get("why") and (place(rows, r), r["why"]) in meant]:
                r["record"] = dict(id=a["id"], revision=a["revision"])
                if e["verdict"] == "found":
                    r.update(why="open", found=dict(address=e["address"], holds=e["holds"]))
                else:
                    r["searched"] = e["verdict"]


PRINTED = re.compile(r"^([\w.() -]+): NOT[ _]REPRODUCED\b.*?computed (\S+) printed (\S+) .*?tolerance (\S+)", re.M)


def misses(rows):
    """The printed numbers that Atlas's own program does not reach, on the claim that holds them.

    The tolerance is half a unit of the last printed digit. A value within one whole unit differs by rounding, unless only one digit is
    printed or both are whole numbers. A count is not rounded."""
    for key, r in rows.items():
        if not key.startswith("results/") or r["fields"].get("withdrawal"):
            continue
        outputs = [r.get("check_output", "")] + [rows[e["key"]].get("check_output", "") for e in r.get("evidence", []) if e["key"] in rows and e["key"] != key]
        for name, computed, printed, tolerance in PRINTED.findall("\n".join(outputs)):
            digits = re.sub(r"e.*$|\D", "", printed.replace(",", ""), flags=re.I).lstrip("0")
            try:
                pair = [float(x.replace(",", "")) for x in (computed, printed)]
                gap, allowed = abs(pair[0] - pair[1]), (2 if len(digits) > 1 and not all(x.is_integer() for x in pair) else 1) * float(tolerance)
            except ValueError:
                continue
            if gap <= allowed * (1 + 1e-6):
                continue
            for c in {"claims/" + c for c in re.split(r"[,\s]+", r["fields"].get("claim", ""))} & set(rows):
                found = rows[c].setdefault("misses", [])
                if not rows[c]["fields"].get("withdrawal") and not any(m["name"] == name and m["program"] == key for m in found):
                    found.append(dict(name=name, computed=computed, printed=printed, program=key))


def left_out(rows, limit=24):
    """What a paper leaves out: one item for each place and reason, the most used first, with the gaps it stands for."""
    found = defaultdict(list)
    for key, r in rows.items():
        if r.get("why") in ("missing_material", "figure_only", "missing_premise", "ambiguous_source") and not r.get("searched") and key.startswith("results/"):
            found[place(rows, r), r["why"]].append(key)
    items = []
    for (where, why), keys in sorted(found.items(), key=lambda e: (-len(e[1]), natural(e[0][0]), e[0][1])):
        # The shortest full account speaks for the group. The rest differ by the row or the panel they name.
        texts = sorted((rows[k]["fields"].get("reason", "") for k in keys), key=lambda t: (len(t) < 60, len(t), t))
        items.append(dict(place=where, why=why, results=len(keys), says=texts[0][:600], gaps=sorted(keys, key=natural)))
    return items[:limit]
